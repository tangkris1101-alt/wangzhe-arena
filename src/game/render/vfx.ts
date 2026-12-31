import * as THREE from 'three';
import type {
  AreaEffect,
  AreaShape,
  Faction,
  MatchSimulationApi,
  Projectile,
  ProjectileShape,
  SimEvent,
  Team,
  Vec2,
  VfxShape,
} from '../sim/types';
import { QUALITY_PRESETS, type QualityLevel } from '../data/constants';
import {
  createCanvasTexture,
  createGlowTexture,
  createRingTexture,
  createSparkTexture,
  TEAM_PALETTE,
} from './models/materials';

const TAU = Math.PI * 2;

function v3(pos: Vec2, y = 0): THREE.Vector3 {
  return new THREE.Vector3(pos.x, y, pos.z);
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function teamColor(team: Faction): string {
  if (team === 'blue') return TEAM_PALETTE.blue.glow;
  if (team === 'red') return TEAM_PALETTE.red.glow;
  return '#ffcf6b';
}

function damageColor(type: string): string {
  if (type === 'magic') return '#c9a0ff';
  if (type === 'true') return '#ffffff';
  return '#ffd08a';
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  drag: number;
  alphaStart: number;
  alphaEnd: number;
  r: number;
  g: number;
  b: number;
}

class ParticlePool {
  readonly points: THREE.Points;
  private particles: Particle[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;
  private cursor = 0;

  constructor(scene: THREE.Scene, max: number, additive: boolean, pixelRatio: number) {
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    for (let i = 0; i < max; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        gravity: 0,
        drag: 0,
        alphaStart: 1,
        alphaEnd: 0,
        r: 1,
        g: 1,
        b: 1,
      });
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.geometry.setDrawRange(0, max);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: pixelRatio } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uPixelRatio;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (280.0 / max(1.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d);
          a = pow(a, 1.7);
          gl_FragColor = vec4(vColor * (1.0 + a * 0.9), a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 15;
    scene.add(this.points);
  }

  setPixelRatio(ratio: number): void {
    this.material.uniforms.uPixelRatio.value = ratio;
  }

  emit(opts: {
    x: number;
    y: number;
    z: number;
    vx?: number;
    vy?: number;
    vz?: number;
    life: number;
    size: number;
    color: string;
    gravity?: number;
    drag?: number;
    alphaStart?: number;
    alphaEnd?: number;
  }): void {
    const max = this.particles.length;
    let index = -1;
    for (let i = 0; i < max; i++) {
      const idx = (this.cursor + i) % max;
      if (!this.particles[idx].active) {
        index = idx;
        break;
      }
    }
    if (index < 0) index = this.cursor % max;
    this.cursor = (index + 1) % max;
    const p = this.particles[index];
    const c = new THREE.Color(opts.color);
    p.active = true;
    p.x = opts.x;
    p.y = opts.y;
    p.z = opts.z;
    p.vx = opts.vx ?? 0;
    p.vy = opts.vy ?? 0;
    p.vz = opts.vz ?? 0;
    p.life = opts.life;
    p.maxLife = opts.life;
    p.size = opts.size;
    p.gravity = opts.gravity ?? 0;
    p.drag = opts.drag ?? 0;
    p.alphaStart = opts.alphaStart ?? 1;
    p.alphaEnd = opts.alphaEnd ?? 0;
    p.r = c.r;
    p.g = c.g;
    p.b = c.b;
  }

  update(dt: number): void {
    const n = this.particles.length;
    for (let i = 0; i < n; i++) {
      const p = this.particles[i];
      if (!p.active) {
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      const dragFactor = Math.max(0, 1 - p.drag * dt);
      p.vx *= dragFactor;
      p.vz *= dragFactor;
      p.vy = p.vy * dragFactor - p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.04) {
        p.y = 0.04;
        p.vy *= -0.25;
      }
      const t = 1 - p.life / p.maxLife;
      const alpha = p.alphaStart + (p.alphaEnd - p.alphaStart) * t;
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.r;
      this.colors[i * 3 + 1] = p.g;
      this.colors[i * 3 + 2] = p.b;
      this.sizes[i] = p.size * (1 - t * 0.35);
      this.alphas[i] = alpha;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

interface RingEffect {
  active: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  startRadius: number;
  endRadius: number;
  startOpacity: number;
  endOpacity: number;
  spin: number;
  y: number;
}

interface BeamEffect {
  active: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  width: number;
  startOpacity: number;
}

interface SlashEffect {
  active: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
  spin: number;
}

interface ProjectileView {
  group: THREE.Group;
  core: THREE.Sprite;
  glow: THREE.Sprite;
  coreMat: THREE.SpriteMaterial;
  glowMat: THREE.SpriteMaterial;
  trailTimer: number;
  lastPos: Vec2;
}

interface AreaView {
  group: THREE.Group;
  disc: THREE.Mesh;
  ring: THREE.Mesh;
  discMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  age: number;
  lastElapsed: number;
  delay: number;
  radius: number;
  color: string;
  shape: AreaShape;
  spin: number;
}

const SHAPE_TEXTURES = new Map<ProjectileShape, THREE.Texture>();
const AREA_TEXTURES = new Map<AreaShape, THREE.Texture>();

function createShapeTexture(shape: ProjectileShape): THREE.Texture {
  const cached = SHAPE_TEXTURES.get(shape);
  if (cached) return cached;
  const texture = createCanvasTexture(
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.translate(s / 2, s / 2);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const u = s / 64;
      switch (shape) {
        case 'arrow':
          ctx.beginPath();
          ctx.moveTo(26 * u, 0);
          ctx.lineTo(-22 * u, -10 * u);
          ctx.lineTo(-14 * u, 0);
          ctx.lineTo(-22 * u, 10 * u);
          ctx.closePath();
          ctx.fill();
          ctx.lineWidth = 4 * u;
          ctx.beginPath();
          ctx.moveTo(-26 * u, 0);
          ctx.lineTo(8 * u, 0);
          ctx.stroke();
          break;
        case 'spear':
          ctx.beginPath();
          ctx.moveTo(28 * u, 0);
          ctx.lineTo(4 * u, -7 * u);
          ctx.lineTo(-26 * u, -2 * u);
          ctx.lineTo(-26 * u, 2 * u);
          ctx.lineTo(4 * u, 7 * u);
          ctx.closePath();
          ctx.fill();
          break;
        case 'rocket':
          ctx.beginPath();
          ctx.moveTo(26 * u, 0);
          ctx.lineTo(6 * u, -10 * u);
          ctx.lineTo(-16 * u, -7 * u);
          ctx.lineTo(-24 * u, 0);
          ctx.lineTo(-16 * u, 7 * u);
          ctx.lineTo(6 * u, 10 * u);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.arc(2 * u, 0, 5 * u, 0, TAU);
          ctx.fill();
          break;
        case 'heart':
          ctx.beginPath();
          ctx.moveTo(0, 22 * u);
          ctx.bezierCurveTo(-34 * u, -2 * u, -22 * u, -28 * u, 0, -10 * u);
          ctx.bezierCurveTo(22 * u, -28 * u, 34 * u, -2 * u, 0, 22 * u);
          ctx.fill();
          break;
        case 'note':
          ctx.lineWidth = 7 * u;
          ctx.beginPath();
          ctx.moveTo(10 * u, -24 * u);
          ctx.lineTo(10 * u, 12 * u);
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(0, 16 * u, 12 * u, 8 * u, -0.35, 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(10 * u, -24 * u);
          ctx.quadraticCurveTo(28 * u, -18 * u, 24 * u, -2 * u);
          ctx.stroke();
          break;
        case 'petal':
          ctx.beginPath();
          ctx.moveTo(0, -26 * u);
          ctx.bezierCurveTo(22 * u, -16 * u, 22 * u, 12 * u, 0, 26 * u);
          ctx.bezierCurveTo(-22 * u, 12 * u, -22 * u, -16 * u, 0, -26 * u);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.beginPath();
          ctx.ellipse(0, 0, 4 * u, 15 * u, 0, 0, TAU);
          ctx.fill();
          break;
        case 'bomb':
          ctx.beginPath();
          ctx.arc(0, 4 * u, 18 * u, 0, TAU);
          ctx.fill();
          ctx.lineWidth = 5 * u;
          ctx.beginPath();
          ctx.moveTo(8 * u, -12 * u);
          ctx.quadraticCurveTo(18 * u, -26 * u, 26 * u, -20 * u);
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(27 * u, -21 * u, 5 * u, 0, TAU);
          ctx.fill();
          break;
        case 'wave':
          ctx.lineWidth = 7 * u;
          ctx.beginPath();
          ctx.arc(-8 * u, 0, 22 * u, -1.1, 1.1);
          ctx.stroke();
          ctx.lineWidth = 4 * u;
          ctx.beginPath();
          ctx.arc(-18 * u, 0, 22 * u, -0.9, 0.9);
          ctx.stroke();
          break;
        case 'flame':
          ctx.beginPath();
          ctx.moveTo(0, -28 * u);
          ctx.bezierCurveTo(20 * u, -10 * u, 22 * u, 12 * u, 0, 26 * u);
          ctx.bezierCurveTo(-22 * u, 12 * u, -20 * u, -10 * u, 0, -28 * u);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.moveTo(0, -8 * u);
          ctx.bezierCurveTo(10 * u, 4 * u, 10 * u, 14 * u, 0, 20 * u);
          ctx.bezierCurveTo(-10 * u, 14 * u, -10 * u, 4 * u, 0, -8 * u);
          ctx.fill();
          break;
        case 'bullet':
          ctx.beginPath();
          ctx.ellipse(0, 0, 24 * u, 5 * u, 0, 0, TAU);
          ctx.fill();
          break;
        case 'beam':
          ctx.fillRect(-28 * u, -4 * u, 56 * u, 8 * u);
          break;
        case 'orb':
        default:
          ctx.beginPath();
          ctx.arc(0, 0, 20 * u, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.arc(-5 * u, -6 * u, 8 * u, 0, TAU);
          ctx.fill();
          break;
      }
    },
    128,
    { srgb: false },
  );
  SHAPE_TEXTURES.set(shape, texture);
  return texture;
}

function createAreaTexture(shape: AreaShape): THREE.Texture {
  const cached = AREA_TEXTURES.get(shape);
  if (cached) return cached;
  const texture = createCanvasTexture(
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.translate(s / 2, s / 2);
      const r = s * 0.46;
      const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.16)');
      grad.addColorStop(0.62, 'rgba(255,255,255,0.08)');
      grad.addColorStop(0.86, 'rgba(255,255,255,0.5)');
      grad.addColorStop(0.94, 'rgba(255,255,255,0.95)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = s * 0.012;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = s * 0.006;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, TAU);
      ctx.stroke();
      // Rune ticks
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        const inner = r * (i % 3 === 0 ? 0.72 : 0.8);
        const outer = r * 0.86;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.stroke();
      }
      if (shape === 'petal') {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.save();
          ctx.rotate(a);
          ctx.beginPath();
          ctx.ellipse(r * 0.42, 0, r * 0.28, r * 0.12, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }
      if (shape === 'storm' || shape === 'airstrike') {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
          ctx.lineTo(Math.cos(a + 0.5) * r * 0.7, Math.sin(a + 0.5) * r * 0.7);
          ctx.stroke();
        }
      }
      if (shape === 'heal' || shape === 'gold') {
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = s * 0.02;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.28);
        ctx.lineTo(0, r * 0.28);
        ctx.moveTo(-r * 0.28, 0);
        ctx.lineTo(r * 0.28, 0);
        ctx.stroke();
      }
    },
    512,
    { srgb: false },
  );
  AREA_TEXTURES.set(shape, texture);
  return texture;
}

/**
 * VFXManager owns every transient visual effect: particles, rings, beams,
 * slashes, projectiles and ground telegraphs. It consumes SimEvents and syncs
 * projectile/area state from the simulation each frame.
 */
export class VFXManager {
  readonly group = new THREE.Group();
  shake = 0;
  private scene: THREE.Scene;
  private quality: QualityLevel;
  private particleScale: number;
  private glowPool: ParticlePool;
  private dustPool: ParticlePool;
  private ringTexture: THREE.Texture;
  private glowTexture: THREE.Texture;
  private sparkTexture: THREE.Texture;
  private rings: RingEffect[] = [];
  private beams: BeamEffect[] = [];
  private slashes: SlashEffect[] = [];
  private ringCursor = 0;
  private beamCursor = 0;
  private slashCursor = 0;
  private projectileViews = new Map<number, ProjectileView>();
  private areaViews = new Map<number, AreaView>();
  private ringGeo: THREE.PlaneGeometry;
  private beamGeo: THREE.CylinderGeometry;
  private slashGeo: THREE.RingGeometry;
  private time = 0;

  constructor(scene: THREE.Scene, quality: QualityLevel, pixelRatio = 1) {
    this.scene = scene;
    this.quality = quality;
    const preset = QUALITY_PRESETS[quality];
    this.particleScale = preset.particles;
    this.group.name = 'vfx';
    scene.add(this.group);
    this.glowTexture = createGlowTexture('#ffffff');
    this.sparkTexture = createSparkTexture();
    this.ringTexture = createRingTexture();
    const maxGlow = Math.round(1500 * Math.max(0.45, preset.particles));
    const maxDust = Math.round(360 * Math.max(0.4, preset.particles));
    this.glowPool = new ParticlePool(scene, maxGlow, true, pixelRatio);
    this.dustPool = new ParticlePool(scene, maxDust, false, pixelRatio);
    this.ringGeo = new THREE.PlaneGeometry(2, 2);
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    this.slashGeo = new THREE.RingGeometry(0.62, 1, 32, 1, 0, Math.PI * 0.95);
    for (let i = 0; i < 44; i++) {
      const material = new THREE.MeshBasicMaterial({
        map: this.ringTexture,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 12;
      this.group.add(mesh);
      this.rings.push({
        active: false,
        mesh,
        material,
        age: 0,
        life: 1,
        startRadius: 1,
        endRadius: 2,
        startOpacity: 1,
        endOpacity: 0,
        spin: 0,
        y: 0.1,
      });
    }
    for (let i = 0; i < 28; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.beamGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 14;
      this.group.add(mesh);
      this.beams.push({ active: false, mesh, material, age: 0, life: 0.2, width: 0.2, startOpacity: 1 });
    }
    for (let i = 0; i < 28; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.slashGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 13;
      this.group.add(mesh);
      this.slashes.push({
        active: false,
        mesh,
        material,
        age: 0,
        life: 0.25,
        startScale: 1,
        endScale: 2,
        startOpacity: 1,
        spin: 0,
      });
    }
  }

  setPixelRatio(ratio: number): void {
    this.glowPool.setPixelRatio(ratio);
    this.dustPool.setPixelRatio(ratio);
  }

  reset(): void {
    for (const view of this.projectileViews.values()) {
      view.group.removeFromParent();
      view.coreMat.dispose();
      view.glowMat.dispose();
    }
    this.projectileViews.clear();
    for (const view of this.areaViews.values()) {
      view.group.removeFromParent();
      view.discMat.dispose();
      view.ringMat.dispose();
    }
    this.areaViews.clear();
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const b of this.beams) {
      b.active = false;
      b.mesh.visible = false;
    }
    for (const s of this.slashes) {
      s.active = false;
      s.mesh.visible = false;
    }
    this.shake = 0;
  }

  // ---------------------------------------------------------------------------
  // Primitive spawners
  // ---------------------------------------------------------------------------

  burst(
    pos: Vec2,
    color: string,
    count = 12,
    opts: { y?: number; speed?: number; size?: number; life?: number; gravity?: number; spread?: number; up?: number } = {},
  ): void {
    const n = Math.max(1, Math.round(count * this.particleScale));
    const y = opts.y ?? 1.0;
    const speed = opts.speed ?? 4.5;
    const size = opts.size ?? 0.55;
    const life = opts.life ?? 0.55;
    const gravity = opts.gravity ?? 3.5;
    const spread = opts.spread ?? 1;
    const up = opts.up ?? 0.6;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const s = speed * (0.35 + Math.random() * 0.9);
      this.glowPool.emit({
        x: pos.x + (Math.random() - 0.5) * 0.5 * spread,
        y: y + (Math.random() - 0.5) * 0.4,
        z: pos.z + (Math.random() - 0.5) * 0.5 * spread,
        vx: Math.cos(a) * s,
        vy: (Math.random() * 0.8 + up) * s * 0.65,
        vz: Math.sin(a) * s,
        life: life * (0.55 + Math.random() * 0.8),
        size: size * (0.55 + Math.random() * 0.9),
        color,
        gravity,
        drag: 1.8,
      });
    }
  }

  dust(pos: Vec2, color = '#b8a88f', count = 8, radius = 1.2): void {
    const n = Math.max(1, Math.round(count * this.particleScale));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const r = Math.random() * radius;
      this.dustPool.emit({
        x: pos.x + Math.cos(a) * r,
        y: 0.2 + Math.random() * 0.4,
        z: pos.z + Math.sin(a) * r,
        vx: Math.cos(a) * (0.4 + Math.random() * 1.2),
        vy: 0.5 + Math.random() * 0.8,
        vz: Math.sin(a) * (0.4 + Math.random() * 1.2),
        life: 0.8 + Math.random() * 0.7,
        size: 1.2 + Math.random() * 1.4,
        color,
        gravity: -0.2,
        drag: 1.4,
        alphaStart: 0.35,
        alphaEnd: 0,
      });
    }
  }

  ring(
    pos: Vec2,
    color: string,
    startRadius = 0.6,
    endRadius = 4,
    life = 0.45,
    opts: { y?: number; startOpacity?: number; endOpacity?: number; spin?: number } = {},
  ): void {
    const effect = this.rings[this.ringCursor % this.rings.length];
    this.ringCursor++;
    effect.active = true;
    effect.age = 0;
    effect.life = life;
    effect.startRadius = startRadius;
    effect.endRadius = endRadius;
    effect.startOpacity = opts.startOpacity ?? 0.95;
    effect.endOpacity = opts.endOpacity ?? 0;
    effect.spin = opts.spin ?? 0;
    effect.y = opts.y ?? 0.12;
    effect.material.color.set(color);
    effect.material.opacity = effect.startOpacity;
    effect.mesh.position.set(pos.x, effect.y, pos.z);
    effect.mesh.scale.setScalar(startRadius);
    effect.mesh.rotation.z = Math.random() * TAU;
    effect.mesh.visible = true;
  }

  beam(from: Vec2, to: Vec2, color: string, width = 0.22, life = 0.18, y = 1.2): void {
    const effect = this.beams[this.beamCursor % this.beams.length];
    this.beamCursor++;
    const start = new THREE.Vector3(from.x, y, from.z);
    const end = new THREE.Vector3(to.x, y, to.z);
    const dir = end.clone().sub(start);
    const len = dir.length();
    if (len < 0.01) return;
    effect.active = true;
    effect.age = 0;
    effect.life = life;
    effect.width = width;
    effect.startOpacity = 0.95;
    effect.material.color.set(color);
    effect.material.opacity = 0.95;
    effect.mesh.position.copy(start).add(end).multiplyScalar(0.5);
    effect.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    effect.mesh.scale.set(width, len, width);
    effect.mesh.visible = true;
  }

  slash(
    pos: Vec2,
    angle: number,
    color: string,
    radius = 2.2,
    life = 0.24,
    opts: { arc?: number; y?: number; spin?: number; startScale?: number; endScale?: number } = {},
  ): void {
    const effect = this.slashes[this.slashCursor % this.slashes.length];
    this.slashCursor++;
    effect.active = true;
    effect.age = 0;
    effect.life = life;
    effect.startScale = opts.startScale ?? radius * 0.55;
    effect.endScale = opts.endScale ?? radius * 1.15;
    effect.startOpacity = 0.95;
    effect.spin = opts.spin ?? 0;
    effect.material.color.set(color);
    effect.material.opacity = 0.95;
    effect.mesh.position.set(pos.x, opts.y ?? 0.9, pos.z);
    effect.mesh.rotation.set(-Math.PI / 2, 0, -angle);
    effect.mesh.scale.setScalar(effect.startScale);
    effect.mesh.visible = true;
  }

  pillar(pos: Vec2, color: string, radius = 1.2, height = 7, life = 0.7): void {
    this.beam(pos, { x: pos.x, z: pos.z }, color, radius, life, height * 0.5);
    this.ring(pos, color, radius * 0.6, radius * 2.4, life, { y: 0.12 });
    this.burst(pos, color, 18, { y: 0.4, speed: 3.2, size: 0.6, life: 0.8, gravity: -1.2, up: 1.2 });
  }

  // ---------------------------------------------------------------------------
  // Event-driven effects
  // ---------------------------------------------------------------------------

  handleEvents(events: SimEvent[], sim: MatchSimulationApi): void {
    for (const event of events) {
      switch (event.type) {
        case 'damage': {
          const color = damageColor(event.damageType);
          const count = event.crit ? 16 : event.isSkill ? 10 : 6;
          this.burst(event.pos, color, count, {
            y: 1.1,
            speed: event.crit ? 6 : 4,
            size: event.crit ? 0.75 : 0.5,
            life: event.crit ? 0.65 : 0.42,
          });
          if (event.crit) {
            this.ring(event.pos, color, 0.4, 2.2, 0.3, { y: 0.25 });
            this.shake = Math.max(this.shake, 0.18);
          }
          if (event.amount > 500) this.shake = Math.max(this.shake, 0.12);
          break;
        }
        case 'heal': {
          this.ring(event.pos, '#8ff0b8', 0.4, 2.2, 0.55, { y: 0.15 });
          this.burst(event.pos, '#a8ffd0', 10, { y: 0.5, speed: 2.2, size: 0.45, life: 0.8, gravity: -1.8, up: 1.4 });
          break;
        }
        case 'shield': {
          this.ring(event.pos, '#ffe7a8', 0.5, 2.4, 0.5, { y: 0.2 });
          this.burst(event.pos, '#ffe7a8', 8, { y: 1.0, speed: 2.6, size: 0.4, life: 0.6, gravity: -0.5 });
          break;
        }
        case 'status': {
          if (event.kind === 'stun' || event.kind === 'charm' || event.kind === 'knockup') {
            this.ring(event.pos, '#ffe066', 0.5, 2.0, 0.4, { y: 0.2 });
            this.burst(event.pos, '#ffe066', 8, { y: 2.0, speed: 2.2, size: 0.35, life: 0.6, gravity: 1.2 });
          } else if (event.kind === 'slow' || event.kind === 'root') {
            this.ring(event.pos, '#8fd8ff', 0.4, 1.8, 0.4, { y: 0.15 });
          }
          break;
        }
        case 'basicAttack': {
          const color = event.heroId ? '#ffe7a8' : teamColor(event.team);
          if (event.tower) {
            this.beam(event.from, event.to, teamColor(event.team), 0.28, 0.22, 2.4);
            this.burst(event.to, color, 8, { y: 1.2, speed: 3.5, size: 0.5, life: 0.4 });
          } else if (event.ranged) {
            this.beam(event.from, event.to, color, event.heroId ? 0.12 : 0.07, 0.14, 1.3);
            this.burst(event.to, color, 4, { y: 1.1, speed: 2.2, size: 0.32, life: 0.28 });
          } else {
            const angle = Math.atan2(event.to.z - event.from.z, event.to.x - event.from.x);
            this.slash(event.to, angle, color, event.heroId ? 2.2 : 1.4, 0.2, { y: 1.0 });
            this.burst(event.to, color, 4, { y: 1.0, speed: 2.6, size: 0.32, life: 0.28 });
          }
          break;
        }
        case 'skillCast': {
          this.spawnSkillCast(event, sim);
          break;
        }
        case 'projectileSpawn': {
          this.burst(event.projectile.pos, event.projectile.color, 5, {
            y: 1.2,
            speed: 2.4,
            size: 0.4,
            life: 0.3,
            gravity: 0,
          });
          break;
        }
        case 'projectileHit': {
          this.burst(event.pos, event.color, 10, { y: 1.2, speed: 4.2, size: 0.5, life: 0.45 });
          this.ring(event.pos, event.color, 0.35, 1.8, 0.32, { y: 0.2 });
          break;
        }
        case 'aoe': {
          this.burst(event.pos, event.color, Math.min(34, 10 + event.radius * 3), {
            y: 0.6,
            speed: 5 + event.radius * 0.4,
            size: 0.65,
            life: 0.65,
            spread: 1.4,
          });
          this.ring(event.pos, event.color, 0.4, event.radius, 0.5, { y: 0.14, startOpacity: 0.9 });
          this.ring(event.pos, '#ffffff', 0.2, event.radius * 0.65, 0.28, { y: 0.16, startOpacity: 0.55 });
          if (event.radius >= 5) {
            this.dust(event.pos, '#c8b89a', 10, event.radius * 0.6);
            this.shake = Math.max(this.shake, 0.22);
          }
          break;
        }
        case 'dash': {
          const dx = event.to.x - event.from.x;
          const dz = event.to.z - event.from.z;
          const steps = Math.max(4, Math.round(Math.hypot(dx, dz) * 1.4));
          for (let i = 0; i < steps; i++) {
            const t = i / steps;
            this.glowPool.emit({
              x: event.from.x + dx * t + (Math.random() - 0.5) * 0.4,
              y: 0.5 + Math.random() * 1.2,
              z: event.from.z + dz * t + (Math.random() - 0.5) * 0.4,
              vx: (Math.random() - 0.5) * 0.8,
              vy: 0.4 + Math.random() * 0.8,
              vz: (Math.random() - 0.5) * 0.8,
              life: 0.35 + Math.random() * 0.3,
              size: 0.55 + Math.random() * 0.4,
              color: event.color,
              gravity: 0,
              drag: 2.2,
            });
          }
          this.ring(event.from, event.color, 0.5, 1.8, 0.3, { y: 0.15 });
          break;
        }
        case 'death': {
          const isBig = event.kind === 'tower' || event.kind === 'crystal' || event.monsterType === 'tyrant' || event.monsterType === 'overlord';
          const color = event.kind === 'hero' ? '#ffd08a' : event.kind === 'tower' || event.kind === 'crystal' ? '#ffcf6b' : '#d8c7a8';
          this.burst(event.pos, color, isBig ? 36 : 14, {
            y: 1.0,
            speed: isBig ? 8 : 4.5,
            size: isBig ? 0.9 : 0.55,
            life: isBig ? 0.9 : 0.55,
            spread: 1.6,
          });
          this.ring(event.pos, color, 0.5, isBig ? 7 : 2.6, isBig ? 0.7 : 0.4, { y: 0.15 });
          this.dust(event.pos, '#b8a88f', isBig ? 18 : 6, isBig ? 2.6 : 1.2);
          if (isBig) this.shake = Math.max(this.shake, 0.45);
          break;
        }
        case 'towerShot': {
          this.beam(event.from, event.to, teamColor(event.team), 0.3, 0.22, 2.6);
          this.burst(event.to, teamColor(event.team), 10, { y: 1.2, speed: 4.2, size: 0.55, life: 0.45 });
          this.ring(event.to, teamColor(event.team), 0.3, 1.8, 0.3, { y: 0.2 });
          break;
        }
        case 'towerDestroyed': {
          this.burst(event.pos, '#ffcf6b', 46, { y: 1.5, speed: 9, size: 1.0, life: 1.1, spread: 2 });
          this.ring(event.pos, '#ffcf6b', 0.8, 8, 0.8, { y: 0.15 });
          this.ring(event.pos, '#ffffff', 0.4, 5, 0.45, { y: 0.2 });
          this.dust(event.pos, '#c8b89a', 26, 3.2);
          this.shake = Math.max(this.shake, 0.7);
          break;
        }
        case 'crystalDestroyed': {
          this.burst(event.pos, '#ffe7a8', 80, { y: 2.0, speed: 12, size: 1.3, life: 1.5, spread: 2.4 });
          this.burst(event.pos, teamColor(event.team), 50, { y: 1.5, speed: 9, size: 1.0, life: 1.2, spread: 2 });
          this.ring(event.pos, '#ffffff', 1, 14, 1.1, { y: 0.2 });
          this.ring(event.pos, '#ffe7a8', 0.6, 10, 0.8, { y: 0.25 });
          this.dust(event.pos, '#c8b89a', 40, 4.5);
          this.shake = Math.max(this.shake, 1.2);
          break;
        }
        case 'kill': {
          this.ring(event.pos, event.team === 'blue' ? '#61d8ff' : '#ff7a59', 0.6, 4.2, 0.65, { y: 0.16 });
          if (event.firstBlood) {
            this.burst(event.pos, '#ffe7a8', 36, { y: 1.2, speed: 8, size: 0.8, life: 1.0 });
            this.shake = Math.max(this.shake, 0.5);
          }
          break;
        }
        case 'levelUp': {
          this.pillar(event.pos, '#ffe7a8', 1.0, 6, 0.8);
          break;
        }
        case 'recallStart': {
          this.ring(event.pos, '#8fe8ff', 0.5, 2.6, 0.6, { y: 0.15 });
          break;
        }
        case 'recallComplete': {
          this.pillar(event.pos, '#8fe8ff', 1.0, 7, 0.7);
          break;
        }
        case 'respawn': {
          this.pillar(event.pos, '#ffe7a8', 1.2, 7, 0.8);
          break;
        }
        case 'buff': {
          this.ring(event.pos, '#ffcf6b', 0.5, 2.8, 0.6, { y: 0.15 });
          this.burst(event.pos, '#ffcf6b', 14, { y: 0.6, speed: 3, size: 0.5, life: 0.8, gravity: -1.4, up: 1.2 });
          break;
        }
        case 'monsterSpawn': {
          this.ring(event.pos, event.monsterType === 'tyrant' || event.monsterType === 'overlord' ? '#ffcf6b' : '#8fe8ff', 0.5, event.monsterType === 'tyrant' || event.monsterType === 'overlord' ? 6 : 2.4, 0.7, { y: 0.15 });
          if (event.monsterType === 'tyrant' || event.monsterType === 'overlord') {
            this.burst(event.pos, '#ffcf6b', 24, { y: 0.8, speed: 5, size: 0.7, life: 0.9 });
          }
          break;
        }
        case 'monsterKilled': {
          this.burst(event.pos, '#ffcf6b', 22, { y: 1.0, speed: 5.5, size: 0.7, life: 0.8 });
          this.ring(event.pos, '#ffcf6b', 0.6, 4.5, 0.6, { y: 0.15 });
          break;
        }
        case 'ping': {
          const color =
            event.kind === 'attack' ? '#ff8a5c' : event.kind === 'retreat' ? '#7fe7ff' : event.kind === 'help' ? '#9be8a8' : '#ffd77a';
          this.ring(event.pos, color, 0.45, 3.6, 1.05, { y: 0.16, startOpacity: 0.9 });
          this.ring(event.pos, '#ffffff', 0.2, 1.8, 0.55, { y: 0.18, startOpacity: 0.55 });
          this.burst(event.pos, color, 8, { y: 0.8, speed: 2.2, size: 0.32, life: 0.55, gravity: -0.6 });
          break;
        }
        case 'matchEnd': {
          this.shake = Math.max(this.shake, 0.6);
          break;
        }
        default:
          break;
      }
    }
  }

  private spawnSkillCast(event: Extract<SimEvent, { type: 'skillCast' }>, sim: MatchSimulationApi): void {
    const caster = sim.getEntity(event.casterId);
    const color = event.color;
    const shape = event.shape;
    const aim = event.aim;
    const pos = event.pos;
    const isUlt = event.slot === 3;
    const angle = Math.atan2(aim.z - pos.z, aim.x - pos.x);
    const dist = Math.hypot(aim.x - pos.x, aim.z - pos.z);
    const target = dist > 0.2 ? aim : { x: pos.x + Math.cos(caster?.facing ?? 0) * 3, z: pos.z + Math.sin(caster?.facing ?? 0) * 3 };
    if (isUlt) this.shake = Math.max(this.shake, 0.18);
    switch (shape) {
      case 'shield':
        this.ring(pos, color, 0.6, 2.8, 0.55, { y: 0.2 });
        this.burst(pos, color, 14, { y: 1.2, speed: 2.8, size: 0.5, life: 0.7, gravity: -0.8 });
        break;
      case 'heal':
        this.ring(pos, color, 0.8, 6.5, 0.7, { y: 0.15 });
        this.burst(pos, color, 24, { y: 0.6, speed: 2.6, size: 0.55, life: 1.0, gravity: -2.2, up: 1.6 });
        break;
      case 'spin':
        this.slash(pos, angle, color, 4.6, 0.32, { y: 1.0 });
        this.slash(pos, angle + Math.PI, color, 4.6, 0.32, { y: 1.0 });
        this.ring(pos, color, 0.6, 4.6, 0.35, { y: 0.15 });
        break;
      case 'slash':
        this.slash(pos, angle, color, 3.4, 0.28, { y: 1.1 });
        break;
      case 'leap':
      case 'meteor':
      case 'quake':
      case 'cloud':
      case 'dragon':
      case 'phoenix':
      case 'sun':
      case 'moon':
      case 'staff':
      case 'ink':
      case 'swordStorm':
      case 'storm':
      case 'airstrike':
      case 'barrage':
      case 'flowerField':
      case 'noteField':
      case 'field':
      case 'lava':
      case 'bomb':
      case 'foxfire': {
        const radius = shape === 'moon' ? 6 : shape === 'dragon' ? 5 : shape === 'phoenix' ? 6 : shape === 'field' ? 7 : shape === 'quake' ? 6 : shape === 'airstrike' ? 7 : shape === 'flowerField' || shape === 'noteField' ? 5 : shape === 'storm' ? 5 : shape === 'foxfire' ? 4 : 4.5;
        this.ring(target, color, 0.4, radius, 0.55, { y: 0.14 });
        this.burst(target, color, isUlt ? 26 : 14, { y: 0.8, speed: isUlt ? 6.5 : 4.5, size: 0.6, life: 0.7, spread: 1.4 });
        if (shape === 'leap' || shape === 'meteor' || shape === 'quake' || shape === 'dragon' || shape === 'phoenix' || shape === 'airstrike') {
          this.dust(target, '#c8b89a', 12, radius * 0.6);
          this.shake = Math.max(this.shake, 0.28);
        }
        if (shape === 'swordStorm' || shape === 'storm') {
          for (let i = 0; i < 5; i++) {
            const a = Math.random() * TAU;
            const r = Math.random() * radius * 0.7;
            this.slash({ x: target.x + Math.cos(a) * r, z: target.z + Math.sin(a) * r }, Math.random() * TAU, color, 2.2, 0.3, { y: 1.0 + Math.random() * 1.2 });
          }
        }
        if (shape === 'flowerField' || shape === 'noteField') {
          this.burst(target, color, 20, { y: 0.4, speed: 2.2, size: 0.45, life: 1.2, gravity: -1.2, up: 1.2, spread: 2 });
        }
        break;
      }
      case 'dash':
        this.slash(pos, angle, color, 2.6, 0.22, { y: 1.0 });
        this.burst(pos, color, 10, { y: 1.0, speed: 3.5, size: 0.45, life: 0.4 });
        break;
      case 'arrow':
      case 'rocket':
      case 'orb':
      case 'heart':
      case 'notes':
      case 'petal':
      case 'spear': {
        this.burst(pos, color, 8, { y: 1.2, speed: 3, size: 0.45, life: 0.35 });
        this.ring(pos, color, 0.3, 1.6, 0.28, { y: 0.2 });
        break;
      }
      case 'buff':
        this.ring(pos, color, 0.5, 2.4, 0.5, { y: 0.15 });
        this.burst(pos, color, 14, { y: 0.5, speed: 2.4, size: 0.45, life: 0.8, gravity: -1.8, up: 1.4 });
        break;
      default:
        this.ring(pos, color, 0.4, 2.2, 0.4, { y: 0.15 });
        this.burst(pos, color, 10, { y: 1.0, speed: 3.5, size: 0.45, life: 0.45 });
        break;
    }
    void caster;
  }

  // ---------------------------------------------------------------------------
  // Per-frame sync
  // ---------------------------------------------------------------------------

  update(dt: number, sim: MatchSimulationApi): void {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.glowPool.update(dt);
    this.dustPool.update(dt);
    this.updateRings(dt);
    this.updateBeams(dt);
    this.updateSlashes(dt);
    this.syncProjectiles(dt, sim);
    this.syncAreas(dt, sim);
  }

  private updateRings(dt: number): void {
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      const t = Math.min(1, r.age / r.life);
      const eased = 1 - Math.pow(1 - t, 3);
      const radius = r.startRadius + (r.endRadius - r.startRadius) * eased;
      r.mesh.scale.setScalar(radius);
      r.material.opacity = r.startOpacity + (r.endOpacity - r.startOpacity) * t;
      if (r.spin) r.mesh.rotation.z += r.spin * dt;
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
      }
    }
  }

  private updateBeams(dt: number): void {
    for (const b of this.beams) {
      if (!b.active) continue;
      b.age += dt;
      const t = Math.min(1, b.age / b.life);
      b.material.opacity = b.startOpacity * (1 - t * t);
      const w = b.width * (1 - t * 0.45);
      b.mesh.scale.x = w;
      b.mesh.scale.z = w;
      if (t >= 1) {
        b.active = false;
        b.mesh.visible = false;
      }
    }
  }

  private updateSlashes(dt: number): void {
    for (const s of this.slashes) {
      if (!s.active) continue;
      s.age += dt;
      const t = Math.min(1, s.age / s.life);
      const eased = 1 - Math.pow(1 - t, 2);
      const scale = s.startScale + (s.endScale - s.startScale) * eased;
      s.mesh.scale.setScalar(scale);
      s.material.opacity = s.startOpacity * (1 - t * t);
      if (s.spin) s.mesh.rotation.z += s.spin * dt;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      }
    }
  }

  private syncProjectiles(dt: number, sim: MatchSimulationApi): void {
    const seen = new Set<number>();
    for (const p of sim.state.projectiles) {
      if (!p.alive) continue;
      seen.add(p.id);
      let view = this.projectileViews.get(p.id);
      if (!view) {
        view = this.createProjectileView(p);
        this.projectileViews.set(p.id, view);
      }
      const y = projectileHeight(p.shape);
      view.group.position.set(p.pos.x, y, p.pos.z);
      const angle = Math.atan2(p.dir.z, p.dir.x);
      view.coreMat.rotation = -angle;
      view.trailTimer -= dt;
      if (view.trailTimer <= 0) {
        view.trailTimer = 0.035;
        this.glowPool.emit({
          x: p.pos.x + (Math.random() - 0.5) * 0.25,
          y: y + (Math.random() - 0.5) * 0.25,
          z: p.pos.z + (Math.random() - 0.5) * 0.25,
          vx: (Math.random() - 0.5) * 0.6,
          vy: (Math.random() - 0.5) * 0.5,
          vz: (Math.random() - 0.5) * 0.6,
          life: 0.28 + Math.random() * 0.18,
          size: p.size * 0.75,
          color: p.color,
          gravity: 0,
          drag: 1.5,
        });
      }
      view.lastPos = { ...p.pos };
    }
    for (const [id, view] of this.projectileViews) {
      if (!seen.has(id)) {
        view.group.removeFromParent();
        view.coreMat.dispose();
        view.glowMat.dispose();
        this.projectileViews.delete(id);
      }
    }
  }

  private createProjectileView(p: Projectile): ProjectileView {
    const group = new THREE.Group();
    const glowMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: p.color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(p.size * 4.2);
    group.add(glow);
    const coreMat = new THREE.SpriteMaterial({
      map: createShapeTexture(p.shape),
      color: p.color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const core = new THREE.Sprite(coreMat);
    core.scale.setScalar(p.size * 2.6);
    group.add(core);
    this.group.add(group);
    return { group, core, glow, coreMat, glowMat, trailTimer: 0, lastPos: { ...p.pos } };
  }

  private syncAreas(dt: number, sim: MatchSimulationApi): void {
    const seen = new Set<number>();
    for (const area of sim.state.areaEffects) {
      if (!area.alive) continue;
      seen.add(area.id);
      let view = this.areaViews.get(area.id);
      if (!view) {
        view = this.createAreaView(area);
        this.areaViews.set(area.id, view);
      }
      view.age += dt;
      view.lastElapsed = area.elapsed;
      let pos = area.pos;
      if (area.followSource && area.sourceId != null) {
        const source = sim.getEntity(area.sourceId);
        if (source) pos = source.pos;
      }
      view.group.position.set(pos.x, 0.1, pos.z);
      const delay = Math.max(0.001, area.delay);
      const telegraph = area.elapsed < delay;
      const progress = telegraph ? Math.min(1, area.elapsed / delay) : 1;
      const pulse = 0.85 + Math.sin(this.time * 6 + area.id) * 0.15;
      if (telegraph) {
        view.discMat.opacity = 0.16 + progress * 0.2;
        view.ringMat.opacity = 0.55 + progress * 0.4;
        view.disc.scale.setScalar(area.radius * (0.35 + progress * 0.65));
        view.ring.scale.setScalar(area.radius * (0.35 + progress * 0.65));
        view.ring.rotation.z += dt * 0.8;
      } else {
        view.discMat.opacity = (area.shape === 'heal' || area.shape === 'gold' ? 0.32 : 0.26) * pulse;
        view.ringMat.opacity = 0.7 * pulse;
        view.disc.scale.setScalar(area.radius);
        view.ring.scale.setScalar(area.radius * (0.98 + Math.sin(this.time * 3 + area.id) * 0.02));
        view.ring.rotation.z += dt * view.spin;
        view.disc.rotation.z -= dt * view.spin * 0.35;
      }
      // Ambient particles for fields
      if (!telegraph && area.duration > 0.5) {
        if (Math.random() < dt * 14 * this.particleScale) {
          const a = Math.random() * TAU;
          const r = Math.random() * area.radius * 0.85;
          this.glowPool.emit({
            x: pos.x + Math.cos(a) * r,
            y: 0.2 + Math.random() * 0.5,
            z: pos.z + Math.sin(a) * r,
            vx: (Math.random() - 0.5) * 0.4,
            vy: 0.8 + Math.random() * 1.2,
            vz: (Math.random() - 0.5) * 0.4,
            life: 0.8 + Math.random() * 0.6,
            size: 0.35 + Math.random() * 0.35,
            color: area.color,
            gravity: -0.6,
            drag: 1.2,
          });
        }
      }
    }
    for (const [id, view] of this.areaViews) {
      if (!seen.has(id)) {
        view.group.removeFromParent();
        view.discMat.dispose();
        view.ringMat.dispose();
        this.areaViews.delete(id);
      }
    }
  }

  private createAreaView(area: AreaEffect): AreaView {
    const group = new THREE.Group();
    const discMat = new THREE.MeshBasicMaterial({
      map: createAreaTexture(area.shape),
      color: area.color,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const disc = new THREE.Mesh(this.ringGeo, discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.02;
    disc.renderOrder = 8;
    group.add(disc);
    const ringMat = new THREE.MeshBasicMaterial({
      map: this.ringTexture,
      color: area.color,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    ring.renderOrder = 9;
    group.add(ring);
    this.group.add(group);
    return {
      group,
      disc,
      ring,
      discMat,
      ringMat,
      age: 0,
      lastElapsed: area.elapsed,
      delay: area.delay,
      radius: area.radius,
      color: area.color,
      shape: area.shape,
      spin: area.shape === 'petal' ? 0.5 : 0.25,
    };
  }

  /**
   * Build a temporary, representative set of projectile and ground-area
   * materials. The renderer draws it during the warm-up render so the first
   * arrow / skill / telegraph does not stall on a cold shader program or
   * texture upload. The group stays hidden until the renderer is disposed so
   * Three.js keeps those programs cached; the textures remain shared with real
   * effects.
   */
  createPrewarmGroup(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'vfx-prewarm';

    const glowMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: '#ffffff',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(0, 1.3, 0);
    glow.scale.setScalar(0.35);
    group.add(glow);

    const shapes: ProjectileShape[] = ['arrow', 'orb', 'wave', 'rocket', 'heart', 'note', 'flame', 'spear', 'petal', 'bomb', 'bullet', 'beam'];
    shapes.forEach((shape, i) => {
      const mat = new THREE.SpriteMaterial({
        map: createShapeTexture(shape),
        color: '#ffffff',
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(-2.75 + (i % 6) * 1.1, 1.6 + Math.floor(i / 6) * 0.45, 0.4);
      sprite.scale.setScalar(0.32);
      group.add(sprite);
    });

    const areas: AreaShape[] = ['circle', 'ring', 'field', 'meteor', 'heal', 'burn', 'petal', 'gold', 'ice', 'void', 'storm', 'airstrike'];
    areas.forEach((shape, i) => {
      const mat = new THREE.MeshBasicMaterial({
        map: createAreaTexture(shape),
        color: '#ffffff',
        transparent: true,
        opacity: 0.25,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const disc = new THREE.Mesh(this.ringGeo, mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(-3.0 + (i % 6) * 1.15, 0.08, -1.2 - Math.floor(i / 6) * 1.1);
      disc.scale.setScalar(0.42);
      group.add(disc);
    });

    return group;
  }

  disposePrewarmGroup(group: THREE.Group): void {
    group.traverse((obj) => {
      const material = (obj as THREE.Mesh | THREE.Sprite).material as THREE.Material | undefined;
      if (material) material.dispose();
    });
    group.removeFromParent();
  }

  dispose(): void {
    this.reset();
    this.glowPool.dispose();
    this.dustPool.dispose();
    this.ringGeo.dispose();
    this.beamGeo.dispose();
    this.slashGeo.dispose();
    for (const r of this.rings) r.material.dispose();
    for (const b of this.beams) b.material.dispose();
    for (const s of this.slashes) s.material.dispose();
    this.ringTexture.dispose();
    this.glowTexture.dispose();
    this.sparkTexture.dispose();
    for (const t of SHAPE_TEXTURES.values()) t.dispose();
    for (const t of AREA_TEXTURES.values()) t.dispose();
    SHAPE_TEXTURES.clear();
    AREA_TEXTURES.clear();
    this.group.removeFromParent();
  }
}

function projectileHeight(shape: ProjectileShape): number {
  if (shape === 'wave') return 0.35;
  if (shape === 'bomb') return 1.0;
  if (shape === 'arrow' || shape === 'spear' || shape === 'rocket' || shape === 'bullet') return 1.45;
  return 1.2;
}

// Keep TypeScript aware that the VfxShape import is part of the public contract.
export type { VfxShape };
