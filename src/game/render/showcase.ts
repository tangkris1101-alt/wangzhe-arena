import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { HeroId, Team } from '../sim/types';
import { HEROES } from '../data/heroes';
import { QUALITY_PRESETS, type QualityLevel } from '../data/constants';
import { createHeroModel } from './models/heroes';
import type { AnimatedModel } from './models/types';
import {
  createCanvasTexture,
  createGlowMaterial,
  createGlowTexture,
  createPBRMaterial,
  createRingTexture,
  TEAM_PALETTE,
} from './models/materials';

function createEmblemTexture(): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.translate(s / 2, s / 2);
      const grad = ctx.createRadialGradient(0, 0, s * 0.05, 0, 0, s * 0.48);
      grad.addColorStop(0, 'rgba(255,231,168,0.16)');
      grad.addColorStop(0.55, 'rgba(111,230,255,0.08)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,196,119,0.55)';
      ctx.lineWidth = s * 0.008;
      for (const r of [0.42, 0.36, 0.28]) {
        ctx.beginPath();
        ctx.arc(0, 0, s * r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.save();
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = 'rgba(232,196,119,0.42)';
      ctx.lineWidth = s * 0.006;
      ctx.strokeRect(-s * 0.24, -s * 0.24, s * 0.48, s * 0.48);
      ctx.restore();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ctx.strokeStyle = 'rgba(232,196,119,0.35)';
        ctx.lineWidth = s * 0.004;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.36, Math.sin(a) * s * 0.36);
        ctx.lineTo(Math.cos(a) * s * 0.42, Math.sin(a) * s * 0.42);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,231,168,0.12)';
      ctx.font = `700 ${Math.round(s * 0.34)}px "STKaiti", "KaiTi", "Noto Serif SC", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('王', 0, s * 0.02);
    },
    1024,
    { srgb: false },
  );
}

/**
 * Lightweight hero showcase used behind the main menu and in hero select.
 * It renders a single high-detail hero on a rune pedestal with bloom, rim
 * lights, floating motes and a slowly rotating halo.
 */
export class ShowcaseRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private heroModel: AnimatedModel | null = null;
  private heroGroup = new THREE.Group();
  private heroId: HeroId | null = null;
  private team: Team = 'blue';
  private accent = '#61d8ff';
  private gold = '#ffe7a8';
  private time = 0;
  private raf = 0;
  private running = false;
  private lastTime = 0;
  private width = 1;
  private height = 1;
  private quality: QualityLevel;
  private mode: 'menu' | 'select' = 'menu';
  private halo!: THREE.Mesh;
  private ringA!: THREE.Mesh;
  private ringB!: THREE.Mesh;
  private emblem!: THREE.Mesh;
  private keyLight!: THREE.DirectionalLight;
  private accentLight!: THREE.PointLight;
  private rimLight!: THREE.PointLight;
  private motes!: THREE.Points;
  private motePositions!: Float32Array;
  private moteBase!: Float32Array;
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;
  private glowTex: THREE.Texture;
  private ringTex: THREE.Texture;
  private emblemTex: THREE.Texture;
  private pedestalMats: THREE.Material[] = [];
  private pedestalGeos: THREE.BufferGeometry[] = [];
  private haloMat!: THREE.MeshBasicMaterial;
  private ringMatA!: THREE.MeshBasicMaterial;
  private ringMatB!: THREE.MeshBasicMaterial;
  private emblemMat!: THREE.MeshBasicMaterial;
  private moteMat!: THREE.PointsMaterial;
  private spawnScale = 1;

  constructor(canvas: HTMLCanvasElement, quality: QualityLevel = 'high') {
    this.quality = quality;
    const preset = QUALITY_PRESETS[quality];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: preset.antialias,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor('#070c13', 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070c13');
    this.scene.fog = new THREE.FogExp2('#070c13', 0.028);
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 120);
    this.camera.position.set(0, 2.7, 8.2);
    this.camera.lookAt(0, 1.55, 0);
    this.glowTex = createGlowTexture('#ffffff');
    this.ringTex = createRingTexture();
    this.emblemTex = createEmblemTexture();
    this.setupLights();
    this.setupStage();
    this.setupMotes();
    this.setupPostprocessing();
    this.resize(window.innerWidth, window.innerHeight);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        const parent = canvas.parentElement;
        if (parent) this.resize(parent.clientWidth, parent.clientHeight);
      });
      if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);
    }
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight('#9fd8ff', '#1a120c', 1.15);
    this.scene.add(hemi);
    this.keyLight = new THREE.DirectionalLight('#ffe7c4', 2.0);
    this.keyLight.position.set(4.5, 8, 6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -5;
    this.keyLight.shadow.camera.right = 5;
    this.keyLight.shadow.camera.top = 6;
    this.keyLight.shadow.camera.bottom = -2;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 20;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);
    this.accentLight = new THREE.PointLight(this.accent, 20, 12, 2);
    this.accentLight.position.set(-3.2, 2.4, 2.2);
    this.scene.add(this.accentLight);
    this.rimLight = new THREE.PointLight('#ffcf6b', 16, 12, 2);
    this.rimLight.position.set(3.4, 2.0, -2.4);
    this.scene.add(this.rimLight);
  }

  private setupStage(): void {
    // Pedestal
    const stone = createPBRMaterial({ color: '#1b2634', roughness: 0.72, metalness: 0.25, rimColor: '#6fe6ff', rimIntensity: 0.25 });
    const darkStone = createPBRMaterial({ color: '#0d141d', roughness: 0.8, metalness: 0.2, rimColor: '#6fe6ff', rimIntensity: 0.18 });
    const goldMat = createPBRMaterial({ color: '#c99a4a', roughness: 0.32, metalness: 0.9, emissive: '#3a260c', emissiveIntensity: 0.4, rimColor: '#ffe7a8', rimIntensity: 0.6 });
    this.pedestalMats.push(stone, darkStone, goldMat);
    const baseGeo = new THREE.CylinderGeometry(2.55, 2.8, 0.34, 48);
    const base = new THREE.Mesh(baseGeo, darkStone);
    base.position.y = -0.17;
    base.receiveShadow = true;
    base.castShadow = true;
    this.scene.add(base);
    this.pedestalGeos.push(baseGeo);
    const stepGeo = new THREE.CylinderGeometry(2.15, 2.35, 0.26, 48);
    const step = new THREE.Mesh(stepGeo, stone);
    step.position.y = 0.13;
    step.receiveShadow = true;
    step.castShadow = true;
    this.scene.add(step);
    this.pedestalGeos.push(stepGeo);
    const topGeo = new THREE.CylinderGeometry(1.92, 2.02, 0.12, 48);
    const top = new THREE.Mesh(topGeo, darkStone);
    top.position.y = 0.32;
    top.receiveShadow = true;
    this.scene.add(top);
    this.pedestalGeos.push(topGeo);
    const trimGeo = new THREE.TorusGeometry(2.08, 0.045, 8, 64);
    const trim = new THREE.Mesh(trimGeo, goldMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.39;
    this.scene.add(trim);
    this.pedestalGeos.push(trimGeo);
    const trim2Geo = new THREE.TorusGeometry(2.62, 0.035, 8, 64);
    const trim2 = new THREE.Mesh(trim2Geo, goldMat);
    trim2.rotation.x = Math.PI / 2;
    trim2.position.y = 0.0;
    this.scene.add(trim2);
    this.pedestalGeos.push(trim2Geo);

    // Rune ring on the pedestal
    const runeGeo = new THREE.PlaneGeometry(4.2, 4.2);
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.ringTex,
      color: '#8fe8ff',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const rune = new THREE.Mesh(runeGeo, runeMat);
    rune.rotation.x = -Math.PI / 2;
    rune.position.y = 0.395;
    rune.renderOrder = 5;
    this.scene.add(rune);
    this.pedestalGeos.push(runeGeo);
    this.pedestalMats.push(runeMat);

    // Halo behind the hero
    const haloGeo = new THREE.TorusGeometry(2.35, 0.035, 8, 96);
    this.haloMat = new THREE.MeshBasicMaterial({
      color: '#ffe7a8',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.halo = new THREE.Mesh(haloGeo, this.haloMat);
    this.halo.position.set(0, 2.15, -2.2);
    this.scene.add(this.halo);
    this.pedestalGeos.push(haloGeo);
    this.pedestalMats.push(this.haloMat);

    // Orbiting rings
    const ringGeo = new THREE.TorusGeometry(2.9, 0.018, 6, 96);
    this.ringMatA = new THREE.MeshBasicMaterial({
      color: '#61d8ff',
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.ringA = new THREE.Mesh(ringGeo, this.ringMatA);
    this.ringA.rotation.x = Math.PI / 2.4;
    this.ringA.position.y = 1.5;
    this.scene.add(this.ringA);
    this.ringMatB = new THREE.MeshBasicMaterial({
      color: '#ffcf6b',
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.ringB = new THREE.Mesh(ringGeo, this.ringMatB);
    this.ringB.rotation.x = Math.PI / 2.9;
    this.ringB.rotation.z = 0.6;
    this.ringB.position.y = 1.8;
    this.scene.add(this.ringB);
    this.pedestalGeos.push(ringGeo);
    this.pedestalMats.push(this.ringMatA, this.ringMatB);

    // Emblem backdrop
    const emblemGeo = new THREE.PlaneGeometry(8.5, 8.5);
    this.emblemMat = new THREE.MeshBasicMaterial({
      map: this.emblemTex,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.emblem = new THREE.Mesh(emblemGeo, this.emblemMat);
    this.emblem.position.set(0, 2.3, -3.6);
    this.emblem.renderOrder = 1;
    this.scene.add(this.emblem);
    this.pedestalGeos.push(emblemGeo);
    this.pedestalMats.push(this.emblemMat);

    // Floating crystal shards
    const shardMat = createGlowMaterial('#8fe8ff', 1.2, { transparent: true, opacity: 0.85 });
    this.pedestalMats.push(shardMat);
    for (let i = 0; i < 10; i++) {
      const geo = new THREE.OctahedronGeometry(0.1 + Math.random() * 0.12, 0);
      const mesh = new THREE.Mesh(geo, shardMat);
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const r = 2.6 + Math.random() * 0.8;
      mesh.position.set(Math.cos(a) * r, 0.8 + Math.random() * 2.4, Math.sin(a) * r * 0.7 - 0.6);
      mesh.userData.baseY = mesh.position.y;
      mesh.userData.phase = Math.random() * Math.PI * 2;
      mesh.userData.spin = 0.4 + Math.random() * 0.8;
      this.scene.add(mesh);
      this.pedestalGeos.push(geo);
      this.shards.push(mesh);
    }
    this.heroGroup.position.y = 0.38;
    this.scene.add(this.heroGroup);
  }

  private shards: THREE.Mesh[] = [];

  private setupMotes(): void {
    const count = 160;
    this.motePositions = new Float32Array(count * 3);
    this.moteBase = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.2 + Math.random() * 5.2;
      const x = Math.cos(a) * r;
      const y = 0.2 + Math.random() * 5.2;
      const z = Math.sin(a) * r * 0.8 - 0.8;
      this.moteBase[i * 3] = x;
      this.moteBase[i * 3 + 1] = y;
      this.moteBase[i * 3 + 2] = z;
      this.motePositions[i * 3] = x;
      this.motePositions[i * 3 + 1] = y;
      this.motePositions[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    this.moteMat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: '#ffe7a8',
      size: 0.13,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.motes = new THREE.Points(geo, this.moteMat);
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);
    this.pedestalGeos.push(geo);
    this.pedestalMats.push(this.moteMat);
  }

  private setupPostprocessing(): void {
    if (!QUALITY_PRESETS[this.quality].bloom) return;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.72, 0.7, 0.72);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  setHero(heroId: HeroId, team: Team = 'blue'): void {
    if (this.heroId === heroId && this.team === team) return;
    this.heroId = heroId;
    this.team = team;
    if (this.heroModel) {
      this.heroModel.dispose();
      this.heroModel.group.removeFromParent();
      this.heroModel = null;
    }
    const def = HEROES[heroId];
    this.accent = def.color;
    this.gold = def.accent;
    const model = createHeroModel(heroId, team);
    this.heroModel = model;
    model.group.position.set(0, 0, 0);
    model.group.scale.setScalar(1.08);
    this.heroGroup.add(model.group);
    this.heroGroup.rotation.y = 0;
    this.spawnScale = 0.01;
    this.accentLight.color.set(this.accent);
    this.rimLight.color.set(this.gold);
    this.haloMat.color.set(this.gold);
    this.ringMatA.color.set(this.accent);
    this.ringMatB.color.set(this.gold);
    this.moteMat.color.set(this.gold);
    this.emblemMat.color.set('#ffffff');
    model.playAction('spawn', 0.6);
  }

  setMode(mode: 'menu' | 'select'): void {
    this.mode = mode;
  }

  setTeam(team: Team): void {
    this.team = team;
    if (this.heroId) {
      const id = this.heroId;
      this.heroId = null;
      this.setHero(id, team);
    }
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.width = w;
    this.height = h;
    const preset = QUALITY_PRESETS[this.quality];
    const ratio = Math.min(window.devicePixelRatio || 1, preset.pixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) this.bloomPass.resolution.set(w, h);
  }

  start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.lastTime = performance.now();
    const loop = (now: number): void => {
      if (!this.running || this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private update(dt: number): void {
    this.time += dt;
    const t = this.time;
    if (this.heroModel) {
      this.heroModel.update(dt, { action: 'idle', facing: 0, hpPct: 1, isPlayer: true });
    }
    this.spawnScale += (1 - this.spawnScale) * Math.min(1, dt * 6);
    this.heroGroup.scale.setScalar(this.spawnScale);
    this.heroGroup.rotation.y = Math.sin(t * 0.42) * 0.28;
    this.heroGroup.position.y = 0.38 + Math.sin(t * 1.2) * 0.035;
    this.halo.rotation.z = t * 0.12;
    this.ringA.rotation.z = t * 0.35;
    this.ringB.rotation.z = -t * 0.28;
    this.emblem.rotation.z = Math.sin(t * 0.1) * 0.05;
    this.accentLight.intensity = 18 + Math.sin(t * 2.2) * 4;
    this.rimLight.intensity = 14 + Math.sin(t * 1.7 + 1) * 3;
    for (const shard of this.shards) {
      shard.position.y = (shard.userData.baseY as number) + Math.sin(t * 0.9 + (shard.userData.phase as number)) * 0.22;
      shard.rotation.y += dt * (shard.userData.spin as number);
      shard.rotation.x += dt * 0.3;
    }
    const n = this.motePositions.length / 3;
    for (let i = 0; i < n; i++) {
      const bx = this.moteBase[i * 3];
      const by = this.moteBase[i * 3 + 1];
      const bz = this.moteBase[i * 3 + 2];
      this.motePositions[i * 3] = bx + Math.sin(t * 0.35 + i * 1.7) * 0.35;
      this.motePositions[i * 3 + 1] = by + Math.sin(t * 0.6 + i * 0.9) * 0.3;
      this.motePositions[i * 3 + 2] = bz + Math.cos(t * 0.3 + i * 1.3) * 0.35;
    }
    (this.motes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    const camX = (this.mode === 'menu' ? -1.55 : 0) + Math.sin(t * 0.16) * 0.45;
    const camY = 2.7 + Math.sin(t * 0.22) * 0.12;
    const camZ = this.mode === 'select' ? 7.4 : 8.9;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(camX, 1.55, 0);
  }

  private render(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.resizeObserver?.disconnect();
    this.heroModel?.dispose();
    this.heroModel?.group.removeFromParent();
    for (const geo of this.pedestalGeos) geo.dispose();
    for (const mat of this.pedestalMats) mat.dispose();
    this.glowTex.dispose();
    this.ringTex.dispose();
    this.emblemTex.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
