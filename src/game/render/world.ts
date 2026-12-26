import * as THREE from 'three';
import { QUALITY_PRESETS, type QualityLevel } from '../data/constants';
import { SUN_DIRECTION, createTerrainLayer, type WorldLayer } from './models/terrain';
import { createPropsLayer } from './models/props';

/* -------------------------------------------------------------------------------------------------
 * 王者峡谷 · 重燃 — world assembler
 * Sky dome, atmosphere, lighting rig, terrain + props layers, per-frame update and disposal.
 * ----------------------------------------------------------------------------------------------- */

export interface WorldView {
  /** Add to the scene. Contains the sky dome, all lights, terrain and props. */
  group: THREE.Group;
  /** Drive every animated element (water, wind, glows, shards, particles). */
  update(dt: number, time: number): void;
  /** Release all GPU resources owned by the world. */
  dispose(): void;
  /** Scene fog preset — assign `scene.fog = world.fog` in the renderer for cohesive haze. */
  fog: THREE.Fog;
  /** Suggested clear / background colour (the sky dome also covers the horizon). */
  background: THREE.Color;
  /** Key lights, exposed for renderer-side tuning or quality toggles. */
  lights: {
    hemi: THREE.HemisphereLight;
    sun: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    baseBlue: THREE.PointLight;
    baseRed: THREE.PointLight;
    overlord: THREE.PointLight;
    tyrant: THREE.PointLight;
  };
  /** Quality tier this world was generated for. */
  quality: QualityLevel;
}

/**
 * Atmosphere palette shared by the sky dome, fog and distant highlands.
 * Fog is applied in output colour space (matching Three's built-in fog), so the hex matches the
 * sky's horizon band.
 */
export const WORLD_ATMOSPHERE = {
  fogColor: 0xc3dcd6,
  fogNear: 155,
  fogFar: 440,
  background: 0xc3dcd6,
  skyZenith: '#2a63ad',
  skyMid: '#6fabd8',
  skyHorizon: '#cfe6df',
  skyWarm: '#ffe1b4',
} as const;

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 pos = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  gl_Position = pos.xyww;
}
`;

const SKY_FRAG = `
uniform float uTime;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uWarm;
uniform vec3 uSunDir;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(13.7, 7.1);
    a *= 0.5;
  }
  return v / 0.9375;
}

void main() {
  vec3 dir = normalize(vDir);
  float up = max(dir.y, 0.0);
  // base sky gradient
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.3, up));
  col = mix(col, uZenith, smoothstep(0.2, 0.86, up));
  // warm sun-side glow
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  col = mix(col, uWarm, pow(sunAmt, 3.0) * 0.42 * (1.0 - up * 0.72));
  // sun halo & disc
  col += uWarm * pow(sunAmt, 46.0) * 0.6;
  float disc = smoothstep(0.99905, 0.9996, sunAmt);
  col += vec3(1.0, 0.95, 0.82) * disc * 2.2;
  // stylised painted clouds, slowly drifting
  if (dir.y > 0.012) {
    vec2 cp = dir.xz / (dir.y + 0.2) * 0.82;
    cp += uTime * vec2(0.0035, 0.0012);
    float n = fbm(cp * 1.55 + 1.7);
    float n2 = fbm(cp * 3.3 - 2.2);
    float cover = smoothstep(0.53, 0.84, n * 0.74 + n2 * 0.36);
    float fade = smoothstep(0.025, 0.24, dir.y) * (1.0 - smoothstep(0.72, 0.98, dir.y) * 0.55);
    vec3 cloudCol = mix(vec3(0.9, 0.94, 0.98), uWarm * 1.05, pow(sunAmt, 1.6) * 0.8 + 0.16);
    col = mix(col, cloudCol, cover * fade * 0.7);
  }
  // distant mountain silhouettes hugging the horizon
  float az = atan(dir.x, dir.z);
  float ridge = 0.018 + 0.04 * fbm(vec2(az * 2.4, 1.3)) + 0.022 * fbm(vec2(az * 6.6, 4.1)) + 0.012 * fbm(vec2(az * 14.0, 9.2));
  float mFade = smoothstep(ridge + 0.006, ridge - 0.004, dir.y) * smoothstep(-0.03, 0.01, dir.y);
  vec3 mCol = mix(vec3(0.3, 0.44, 0.52), uHorizon, 0.46);
  col = mix(col, mCol, mFade * 0.82);
  // below the horizon: dissolve into horizon haze
  col = mix(col, uHorizon, smoothstep(0.0, -0.08, dir.y));
  // dither against gradient banding
  float dither = (hash21(gl_FragCoord.xy * 0.37) - 0.5) / 255.0;
  gl_FragColor = vec4(col + dither, 1.0);
  #include <colorspace_fragment>
}
`;

function createSky(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial; geometry: THREE.SphereGeometry } {
  const geometry = new THREE.SphereGeometry(1, 40, 24);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color(WORLD_ATMOSPHERE.skyZenith) },
      uMid: { value: new THREE.Color(WORLD_ATMOSPHERE.skyMid) },
      uHorizon: { value: new THREE.Color(WORLD_ATMOSPHERE.skyHorizon) },
      uWarm: { value: new THREE.Color(WORLD_ATMOSPHERE.skyWarm) },
      uSunDir: { value: SUN_DIRECTION.clone() },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'sky-dome';
  return { mesh, material, geometry };
}

export function createWorld(quality: QualityLevel): WorldView {
  const preset = QUALITY_PRESETS[quality];
  const group = new THREE.Group();
  group.name = 'wangzhe-world';

  /* ---------------- sky ---------------- */
  const sky = createSky();
  group.add(sky.mesh);

  /* ---------------- atmosphere ---------------- */
  const fog = new THREE.Fog(WORLD_ATMOSPHERE.fogColor, WORLD_ATMOSPHERE.fogNear, WORLD_ATMOSPHERE.fogFar);
  const background = new THREE.Color(WORLD_ATMOSPHERE.background);

  /* ---------------- lights ---------------- */
  const hemi = new THREE.HemisphereLight(0xd2e8ff, 0x5f6c46, 0.95);
  hemi.position.set(0, 80, 0);
  hemi.name = 'hemi-light';
  group.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2b4, 2.85);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(130);
  sun.target.position.set(0, 0, 0);
  sun.name = 'sun-light';
  sun.castShadow = preset.shadows;
  if (preset.shadows) {
    const size = quality === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.camera.left = -106;
    sun.shadow.camera.right = 106;
    sun.shadow.camera.top = 106;
    sun.shadow.camera.bottom = -106;
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 320;
    sun.shadow.bias = -0.00055;
    sun.shadow.normalBias = 0.05;
    sun.shadow.camera.updateProjectionMatrix();
  }
  group.add(sun);
  group.add(sun.target);

  const fill = new THREE.DirectionalLight(0x9cc7ff, 0.42);
  fill.position.set(75, 55, -90);
  fill.name = 'fill-light';
  group.add(fill);

  // Team-coloured pools of light inside each base (crystal dais) and at the two boss pits.
  const baseBlue = new THREE.PointLight(0x5cc8ff, 15, 34, 1.7);
  baseBlue.position.set(-64, 5.0, 64);
  baseBlue.name = 'base-blue-light';
  const baseRed = new THREE.PointLight(0xff7a4a, 15, 34, 1.7);
  baseRed.position.set(64, 5.0, -64);
  baseRed.name = 'base-red-light';
  const overlordLight = new THREE.PointLight(0x8a63ff, 12, 27, 1.7);
  overlordLight.position.set(-38, 4.2, -38);
  overlordLight.name = 'overlord-pit-light';
  const tyrantLight = new THREE.PointLight(0xff6b35, 12, 27, 1.7);
  tyrantLight.position.set(38, 4.2, 38);
  tyrantLight.name = 'tyrant-pit-light';
  group.add(baseBlue, baseRed, overlordLight, tyrantLight);

  /* ---------------- terrain + props layers ---------------- */
  const layers: WorldLayer[] = [];
  const terrain = createTerrainLayer(quality);
  layers.push(terrain);
  group.add(terrain.group);

  const props = createPropsLayer(quality);
  layers.push(props);
  group.add(props.group);

  let disposed = false;

  const update = (dt: number, time: number): void => {
    if (disposed) return;
    sky.material.uniforms.uTime.value = time;
    // gentle breathing of point lights keeps lantern pools alive
    const pulse = 1 + Math.sin(time * 1.7) * 0.06;
    baseBlue.intensity = 15 * pulse;
    baseRed.intensity = 15 * (2 - pulse) * 0.94;
    overlordLight.intensity = 12 * (1 + Math.sin(time * 1.25 + 0.8) * 0.1);
    tyrantLight.intensity = 12 * (1 + Math.sin(time * 1.4 + 2.2) * 0.1);
    for (const layer of layers) layer.update(dt, time);
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const layer of layers) layer.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
    group.clear();
  };

  return {
    group,
    update,
    dispose,
    fog,
    background,
    lights: { hemi, sun, fill, baseBlue, baseRed, overlord: overlordLight, tyrant: tyrantLight },
    quality,
  };
}
