import * as THREE from 'three';
import type { Faction, Team } from '../../sim/types';

export const TEAM_PALETTE: Record<Team, { main: string; light: string; dark: string; glow: string; metal: string }> = {
  blue: { main: '#2f7df6', light: '#8fe8ff', dark: '#0c2a4a', glow: '#61d8ff', metal: '#c7d6e8' },
  red: { main: '#e84a4a', light: '#ffb36b', dark: '#4a1414', glow: '#ff7a59', metal: '#e8c9b0' },
};

export const NEUTRAL_PALETTE = {
  main: '#8a7a6a',
  light: '#d8c7a8',
  dark: '#2a211c',
  glow: '#ffb347',
  metal: '#b8a88f',
};

export function paletteFor(team: Faction): typeof TEAM_PALETTE.blue {
  if (team === 'blue') return TEAM_PALETTE.blue;
  if (team === 'red') return TEAM_PALETTE.red;
  return NEUTRAL_PALETTE;
}

export interface PBRMaterialOptions {
  color?: THREE.ColorRepresentation;
  metalness?: number;
  roughness?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  flatShading?: boolean;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  normalScale?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  rimColor?: THREE.ColorRepresentation;
  rimIntensity?: number;
  rimPower?: number;
  depthWrite?: boolean;
  blending?: THREE.Blending;
}

/**
 * PBR material factory with an optional fresnel rim light injected into the
 * standard shader. The rim makes stylised characters read clearly against the
 * dark jungle and gives metal/armor a premium edge highlight.
 */
export function createPBRMaterial(options: PBRMaterialOptions = {}): THREE.MeshStandardMaterial {
  const {
    color = '#ffffff',
    metalness = 0.35,
    roughness = 0.48,
    emissive = '#000000',
    emissiveIntensity = 0,
    transparent = false,
    opacity = 1,
    side = THREE.FrontSide,
    flatShading = false,
    map = null,
    normalMap = null,
    normalScale = 1,
    rimColor = '#9fd8ff',
    rimIntensity = 0.35,
    rimPower = 2.6,
    depthWrite = true,
    blending = THREE.NormalBlending,
  } = options;
  const material = new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    emissive,
    emissiveIntensity,
    transparent,
    opacity,
    side,
    flatShading,
    map,
    normalMap,
    depthWrite,
    blending,
  });
  if (normalMap) material.normalScale.set(normalScale, normalScale);
  if (rimIntensity > 0) addRimLight(material, rimColor, rimIntensity, rimPower);
  return material;
}

export function addRimLight(
  material: THREE.MeshStandardMaterial,
  color: THREE.ColorRepresentation = '#9fd8ff',
  intensity = 0.35,
  power = 2.6,
): void {
  const rimColor = new THREE.Color(color);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimIntensity = { value: intensity };
    shader.uniforms.uRimPower = { value: power };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimIntensity;\nuniform float uRimPower;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 rimViewDir = normalize(vViewPosition);
          // normal is defined by normal_fragment_begin for both smooth and
          // FLAT_SHADED materials; vNormal is not declared when flat shading.
          vec3 rimNormal = normalize(normal);
          float rimFresnel = pow(1.0 - clamp(dot(rimNormal, rimViewDir), 0.0, 1.0), uRimPower);
          totalEmissiveRadiance += uRimColor * rimFresnel * uRimIntensity;
        }`,
      );
  };
  material.customProgramCacheKey = () => `rim:${rimColor.getHexString()}:${intensity}:${power}`;
  material.needsUpdate = true;
}

export function createGlowMaterial(
  color: THREE.ColorRepresentation,
  intensity = 1.6,
  options: { transparent?: boolean; opacity?: number; side?: THREE.Side; blending?: THREE.Blending } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: '#000000',
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.25,
    metalness: 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    blending: options.blending ?? THREE.NormalBlending,
  });
}

export function createBasicGlowMaterial(
  color: THREE.ColorRepresentation,
  opacity = 1,
  blending: THREE.Blending = THREE.AdditiveBlending,
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function createCanvasTexture(
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  size = 256,
  options: { srgb?: boolean; repeat?: [number, number]; wrap?: THREE.Wrapping } = {},
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  if (options.srgb !== false) texture.colorSpace = THREE.SRGBColorSpace;
  if (options.repeat) {
    texture.wrapS = options.wrap ?? THREE.RepeatWrapping;
    texture.wrapT = options.wrap ?? THREE.RepeatWrapping;
    texture.repeat.set(options.repeat[0], options.repeat[1]);
  }
  texture.needsUpdate = true;
  return texture;
}

/** Soft radial glow sprite texture, shared by VFX and model auras. */
export function createGlowTexture(color = '#ffffff', size = 128): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.28)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      // Tint is applied by the sprite material; keep the texture white.
      void color;
    },
    size,
    { srgb: false },
  );
}

export function createSparkTexture(size = 64): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.8)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s / 2, 2);
      ctx.lineTo(s / 2, s - 2);
      ctx.moveTo(2, s / 2);
      ctx.lineTo(s - 2, s / 2);
      ctx.stroke();
    },
    size,
    { srgb: false },
  );
}

export function createRingTexture(size = 256): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.28, s / 2, s / 2, s * 0.5);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.72, 'rgba(255,255,255,0.1)');
      g.addColorStop(0.86, 'rgba(255,255,255,0.95)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    },
    size,
    { srgb: false },
  );
}

export function createNoiseTexture(size = 256, seed = 1): THREE.CanvasTexture {
  return createCanvasTexture(
    (ctx, s) => {
      const image = ctx.createImageData(s, s);
      let state = seed >>> 0;
      const rand = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
      for (let i = 0; i < s * s; i++) {
        const v = Math.floor(rand() * 255);
        image.data[i * 4] = v;
        image.data[i * 4 + 1] = v;
        image.data[i * 4 + 2] = v;
        image.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    },
    size,
    { srgb: false },
  );
}

export function setShadows(root: THREE.Object3D, cast = true, receive = false): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) {
      for (const m of material) disposeMaterial(m);
    } else if (material) {
      disposeMaterial(material);
    }
  });
}

function disposeMaterial(material: THREE.Material): void {
  const anyMat = material as THREE.Material & { map?: THREE.Texture | null; normalMap?: THREE.Texture | null };
  anyMat.map?.dispose();
  anyMat.normalMap?.dispose();
  material.dispose();
}

/** Build a tapered, double-edged blade geometry along +Y. */
export function createBladeGeometry(length = 2.4, width = 0.34, thickness = 0.08): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(width * 0.5, length * 0.12);
  shape.lineTo(width * 0.42, length * 0.72);
  shape.lineTo(0, length);
  shape.lineTo(-width * 0.42, length * 0.72);
  shape.lineTo(-width * 0.5, length * 0.12);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: thickness * 0.35,
    bevelThickness: thickness * 0.35,
    steps: 1,
  });
  geo.translate(0, 0, -thickness / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Build a curved cape/cloth panel with a gentle wave. */
export function createCapeGeometry(width = 1.4, height = 2.2, segments = 8, wave = 0.18): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, segments, segments * 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = (height / 2 - y) / height;
    const z = Math.sin(t * Math.PI * 2.2) * wave * t + Math.abs(x) * 0.12 * t;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Faceted crystal geometry with a pointed top and bottom. */
export function createCrystalGeometry(radius = 0.5, height = 1.8, sides = 6): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius * 0.55, radius, height * 0.62, sides, 1, false);
  geo.translate(0, height * 0.31, 0);
  const tip = new THREE.ConeGeometry(radius * 0.55, height * 0.38, sides);
  tip.translate(0, height * 0.62 + height * 0.19, 0);
  const bottom = new THREE.ConeGeometry(radius, height * 0.28, sides);
  bottom.rotateX(Math.PI);
  bottom.translate(0, -height * 0.14, 0);
  return mergeGeometries([geo, tip, bottom]);
}

/** Merge a list of non-indexed or indexed BufferGeometries. */
export function mergeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const g of nonIndexed) total += g.attributes.position.count;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  let offset = 0;
  for (const g of nonIndexed) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      positions[(offset + i) * 3] = p.getX(i);
      positions[(offset + i) * 3 + 1] = p.getY(i);
      positions[(offset + i) * 3 + 2] = p.getZ(i);
      if (n) {
        normals[(offset + i) * 3] = n.getX(i);
        normals[(offset + i) * 3 + 1] = n.getY(i);
        normals[(offset + i) * 3 + 2] = n.getZ(i);
      }
      if (uv) {
        uvs[(offset + i) * 2] = uv.getX(i);
        uvs[(offset + i) * 2 + 1] = uv.getY(i);
      }
    }
    offset += p.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

/** Displace an icosahedron into a faceted rock. */
export function createRockGeometry(radius = 1, detail = 1, seed = 1): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  let state = seed >>> 0;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.78 + rand() * 0.42;
    pos.setXYZ(i, x * n, y * (0.65 + rand() * 0.35), z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createStarShape(points = 5, outer = 1, inner = 0.45): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

export function createTorusKnotMaterial(color: string, emissive = color): THREE.MeshStandardMaterial {
  return createPBRMaterial({
    color,
    emissive,
    emissiveIntensity: 0.8,
    metalness: 0.8,
    roughness: 0.25,
    rimColor: emissive,
    rimIntensity: 0.8,
  });
}
