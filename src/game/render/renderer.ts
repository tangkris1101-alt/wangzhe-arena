import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type {
  Crystal,
  Faction,
  Hero,
  HeroId,
  MatchSimulationApi,
  Minion,
  MinionType,
  Monster,
  MonsterType,
  SimEvent,
  Team,
  Tower,
  Vec2,
} from '../sim/types';
import { QUALITY_PRESETS, type QualityLevel } from '../data/constants';
import type { SkillAimPreview } from '../data/aim';
import { CameraController } from './camera';
import { VFXManager } from './vfx';
import { createWorld } from './world';
import { createHeroModel } from './models/heroes';
import { createMonsterModel } from './models/monsters';
import { createCrystalModel } from './models/crystals';
import { createTowerModel } from './models/towers';
import { createMinionModel } from './models/minions';
import type { AnimatedModel, ModelAction } from './models/types';
import { TEAM_PALETTE } from './models/materials';

/** Spread first-wave minion model creation/uploads over several frames. */
const MAX_NEW_MINION_VIEWS_PER_FRAME = 4;

const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uStrength: { value: 0.42 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 p = vUv - 0.5;
      float d = dot(p, p);
      c.rgb *= 1.0 - smoothstep(0.16, 0.62, d) * uStrength;
      c.rgb = mix(c.rgb, c.rgb * vec3(1.035, 1.0, 0.955), 0.35);
      gl_FragColor = c;
    }
  `,
};

type ViewKind = 'hero' | 'minion' | 'tower' | 'crystal' | 'monster';

interface EntityView {
  id: number;
  kind: ViewKind;
  team: Faction;
  model: AnimatedModel;
  group: THREE.Group;
  bar: HealthBar;
  label: LabelSprite | null;
  shieldBubble: THREE.Mesh;
  shieldMat: THREE.MeshBasicMaterial;
  stunRing: THREE.Mesh | null;
  recallRing: THREE.Mesh | null;
  buffRing: THREE.Mesh | null;
  lastPos: Vec2;
  lastHp: number;
  lastLevel: number;
  lastLabel: string;
  actionName: ModelAction | null;
  actionTimer: number;
  deadTimer: number;
  wasActive: boolean;
  height: number;
  radius: number;
  heroId?: HeroId;
  monsterType?: MonsterType;
  minionType?: MinionType;
  towerTier?: number;
  isBoss?: boolean;
  isPlayer?: boolean;
  visible: boolean;
}

interface LabelInfo {
  text: string;
  color: string;
  width: number;
}

function teamHex(team: Faction): string {
  if (team === 'blue') return TEAM_PALETTE.blue.main;
  if (team === 'red') return TEAM_PALETTE.red.main;
  return '#ffcf6b';
}

function teamGlow(team: Faction): string {
  if (team === 'blue') return TEAM_PALETTE.blue.glow;
  if (team === 'red') return TEAM_PALETTE.red.glow;
  return '#ffcf6b';
}

function smoothAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

function hasStatus(unit: { statuses: { kind: string }[] }, kinds: string[]): boolean {
  return unit.statuses.some((s) => kinds.includes(s.kind));
}

// Every health bar is the same unit-sized quad, scaled per mesh. Sharing these
// avoids allocating/uploading 3 fresh geometries per minion on every wave
// (24 minions × 3 planes = 72 GPU buffers at the first wave alone).
const HEALTH_BAR_BG_GEO = new THREE.PlaneGeometry(1, 1);
const HEALTH_BAR_LEFT_GEO = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);

class HealthBar {
  readonly group = new THREE.Group();
  private bg: THREE.Mesh;
  private fill: THREE.Mesh;
  private shield: THREE.Mesh;
  private bgMat: THREE.MeshBasicMaterial;
  private fillMat: THREE.MeshBasicMaterial;
  private shieldMat: THREE.MeshBasicMaterial;
  private width: number;
  private height: number;
  private fillGeo: THREE.PlaneGeometry;
  private bgGeo: THREE.PlaneGeometry;
  private shieldGeo: THREE.PlaneGeometry;

  constructor(width: number, height: number, color: string) {
    this.width = width;
    this.height = height;
    this.bgGeo = HEALTH_BAR_BG_GEO;
    this.fillGeo = HEALTH_BAR_LEFT_GEO;
    this.shieldGeo = HEALTH_BAR_LEFT_GEO;
    this.bgMat = new THREE.MeshBasicMaterial({
      color: '#050a10',
      transparent: true,
      opacity: 0.82,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: '#a8efff',
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.bg = new THREE.Mesh(this.bgGeo, this.bgMat);
    this.bg.scale.set(width, height, 1);
    this.bg.renderOrder = 40;
    this.fill = new THREE.Mesh(this.fillGeo, this.fillMat);
    this.fill.scale.set(width * 0.96, height * 0.56, 1);
    this.fill.position.set(-width * 0.48, -height * 0.1, 0.01);
    this.fill.renderOrder = 41;
    this.shield = new THREE.Mesh(this.shieldGeo, this.shieldMat);
    this.shield.scale.set(0, height * 0.2, 1);
    this.shield.position.set(-width * 0.48, height * 0.34, 0.02);
    this.shield.renderOrder = 42;
    this.group.add(this.bg, this.fill, this.shield);
    this.group.visible = false;
  }

  set(hpPct: number, shieldPct: number, visible: boolean): void {
    this.group.visible = visible;
    if (!visible) return;
    const hp = Math.max(0, Math.min(1, hpPct));
    this.fill.scale.x = Math.max(0.0001, this.width * 0.96 * hp);
    const sh = Math.max(0, Math.min(1, shieldPct));
    this.shield.visible = sh > 0.001;
    this.shield.scale.x = Math.max(0.0001, this.width * 0.96 * sh);
  }

  setColor(color: string): void {
    this.fillMat.color.set(color);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.bgMat.dispose();
    this.fillMat.dispose();
    this.shieldMat.dispose();
  }
}

class LabelSprite {
  readonly sprite: THREE.Sprite;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private material: THREE.SpriteMaterial;
  private lastText = '';
  private lastColor = '';
  private width: number;
  private height: number;

  constructor(width = 2.8, height = 0.62) {
    this.width = width;
    this.height = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 128;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.scale.set(width, height, 1);
    this.sprite.renderOrder = 45;
    this.sprite.visible = false;
  }

  set(info: LabelInfo): void {
    if (info.text === this.lastText && info.color === this.lastColor) return;
    this.lastText = info.text;
    this.lastColor = info.color;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.font = '600 46px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textWidth = Math.min(w - 24, ctx.measureText(info.text).width + 44);
    const x = (w - textWidth) / 2;
    ctx.fillStyle = 'rgba(5, 10, 18, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x, 24, textWidth, 80, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 196, 119, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = info.color;
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 8;
    ctx.fillText(info.text, w / 2, h / 2 + 2);
    ctx.shadowBlur = 0;
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.texture.dispose();
    this.material.dispose();
  }
}

export interface GameRendererOptions {
  canvas: HTMLCanvasElement;
  quality: QualityLevel;
  cameraShake?: boolean;
  /** Software WebGL (SwiftShader/llvmpipe): lower low-quality resolution further. */
  softwareMode?: boolean;
}

/**
 * Owns the Three.js scene, post-processing, entity views, camera and VFX.
 * The simulation remains authoritative; this class only reads state and
 * consumes events.
 */
export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly cameraController: CameraController;
  readonly vfx: VFXManager;
  private world: {
    group: THREE.Group;
    update(dt: number, time: number): void;
    dispose(): void;
    fog?: THREE.Fog;
    background?: THREE.Color;
    lights?: {
      hemi: THREE.HemisphereLight;
      sun: THREE.DirectionalLight;
      fill: THREE.DirectionalLight;
      baseBlue: THREE.PointLight;
      baseRed: THREE.PointLight;
      overlord: THREE.PointLight;
      tyrant: THREE.PointLight;
    };
  };
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private renderPass: RenderPass | null = null;
  private outputPass: OutputPass | null = null;
  private quality: QualityLevel;
  private bloomEnabled = true;
  private cameraShakeEnabled: boolean;
  private sim: MatchSimulationApi | null = null;
  private views = new Map<number, EntityView>();
  private playerId: number | null = null;
  private elapsed = 0;
  private width = 1;
  private height = 1;
  private hoveredId: number | null = null;
  private aimPos: Vec2 | null = null;
  private skillPreview: SkillAimPreview | null = null;
  private selectionRing: THREE.Mesh;
  private hoverRing: THREE.Mesh;
  private aimRing: THREE.Mesh;
  private skillRangeRing: THREE.Mesh;
  private skillAoeRing: THREE.Mesh;
  private skillAimLine: THREE.Mesh;
  private ringGeo: THREE.RingGeometry;
  private skillRangeGeo: THREE.RingGeometry;
  private bubbleGeo: THREE.SphereGeometry;
  private stunGeo: THREE.TorusGeometry;
  private disposed = false;
  private fpsFrames = 0;
  private fpsTime = 0;
  private fps = 60;
  private resizeObserver: ResizeObserver | null = null;
  private focus: Vec2 = { x: 0, z: 0 };
  private readonly cullDistance = 62;
  private softwareMode: boolean;
  private precompiled = false;
  private prewarmRoot: THREE.Group | null = null;
  private prewarmModels: AnimatedModel[] = [];
  private prewarmVfx: THREE.Group | null = null;

  constructor(options: GameRendererOptions) {
    this.quality = options.quality;
    this.cameraShakeEnabled = options.cameraShake ?? true;
    this.softwareMode = options.softwareMode ?? false;
    const preset = QUALITY_PRESETS[options.quality];
    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: preset.antialias,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setClearColor('#070c13', 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.name = 'wangzhe-arena';
    this.cameraController = new CameraController(16 / 9);
    this.world = createWorld(options.quality);
    this.scene.add(this.world.group);
    if (this.world.fog) this.scene.fog = this.world.fog;
    if (this.world.background) this.scene.background = this.world.background;
    if (this.world.lights) {
      this.world.lights.sun.intensity = 2.55;
      this.world.lights.hemi.intensity = 0.86;
      if (options.quality === 'low') {
        // Software / low-end fallback: all four point lights are decorative
        // (the emissive bases, crystals and braziers still glow), so drop
        // them and the small instanced decoration to cut fragment + vertex
        // work. Trees, grass, rocks, lanes, river and bases stay.
        this.world.lights.overlord.visible = false;
        this.world.lights.tyrant.visible = false;
        this.world.lights.baseBlue.visible = false;
        this.world.lights.baseRed.visible = false;
        const lowDetail = /^(tree-highlight-|river-reeds$|wildflowers$|mushrooms$|shrubs-|lily-pads$|lotus-blossoms$|river-pebbles$|curb-blocks$)/;
        this.world.group.traverse((obj) => {
          if ((obj as THREE.InstancedMesh).isInstancedMesh && lowDetail.test(obj.name)) obj.visible = false;
        });
      }
    }
    this.vfx = new VFXManager(this.scene, options.quality, this.effectivePixelRatio());
    this.ringGeo = new THREE.RingGeometry(0.92, 1.12, 48);
    this.skillRangeGeo = new THREE.RingGeometry(0.985, 1.0, 96);
    this.bubbleGeo = new THREE.SphereGeometry(1, 24, 16);
    this.stunGeo = new THREE.TorusGeometry(0.62, 0.06, 8, 24);
    this.selectionRing = this.createGroundRing('#ffe7a8', 0.9);
    this.hoverRing = this.createGroundRing('#ff6b6b', 0.85);
    this.aimRing = this.createGroundRing('#8fe8ff', 0.55);
    this.skillRangeRing = this.createGroundRing('#8fe8ff', 0.6, this.skillRangeGeo);
    this.skillAoeRing = this.createGroundRing('#8fe8ff', 0.42);
    this.skillAimLine = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 0.14),
      new THREE.MeshBasicMaterial({
        color: '#8fe8ff',
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    this.skillAimLine.rotation.order = 'YXZ';
    this.skillAimLine.rotation.x = -Math.PI / 2;
    this.skillAimLine.position.y = 0.09;
    this.skillAimLine.renderOrder = 11;
    this.selectionRing.visible = false;
    this.hoverRing.visible = false;
    this.aimRing.visible = false;
    this.skillPreview = null;
    this.skillRangeRing.visible = false;
    this.skillAoeRing.visible = false;
    this.skillAimLine.visible = false;
    this.skillRangeRing.visible = false;
    this.skillAoeRing.visible = false;
    this.skillAimLine.visible = false;
    this.scene.add(this.selectionRing, this.hoverRing, this.aimRing, this.skillRangeRing, this.skillAoeRing, this.skillAimLine);
    this.setupPostprocessing();
    this.resize(window.innerWidth, window.innerHeight);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        const parent = options.canvas.parentElement;
        if (parent) this.resize(parent.clientWidth, parent.clientHeight);
      });
      if (options.canvas.parentElement) this.resizeObserver.observe(options.canvas.parentElement);
    }
  }

  private createGroundRing(color: string, opacity: number, geo: THREE.RingGeometry = this.ringGeo): THREE.Mesh {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.09;
    mesh.renderOrder = 11;
    return mesh;
  }

  private setupPostprocessing(): void {
    const preset = QUALITY_PRESETS[this.quality];
    this.bloomEnabled = preset.bloom;
    if (!this.bloomEnabled) return;
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.cameraController.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.46, 0.56, 0.82);
    this.gradePass = new ShaderPass(VignetteShader);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(this.outputPass);
  }

  private effectivePixelRatio(): number {
    const preset = QUALITY_PRESETS[this.quality];
    const base = Math.min(window.devicePixelRatio || 1, preset.pixelRatio);
    // CPU rasterisers are fill-rate bound: render the 3D scene at ~0.5x on the
    // software fallback while the DOM HUD stays crisp at native resolution.
    return this.softwareMode && this.quality === 'low' ? base * 0.75 : base;
  }

  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  getCamera(): THREE.PerspectiveCamera {
    return this.cameraController.camera;
  }

  getScene(): THREE.Scene {
    return this.scene;
  }

  getFps(): number {
    return this.fps;
  }

  setCameraShakeEnabled(enabled: boolean): void {
    this.cameraShakeEnabled = enabled;
  }

  setQuality(quality: QualityLevel): void {
    if (quality === this.quality) return;
    this.quality = quality;
    const preset = QUALITY_PRESETS[quality];
    const ratio = this.effectivePixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.renderer.shadowMap.enabled = preset.shadows;
    this.vfx.setPixelRatio(ratio);
    this.bloomEnabled = preset.bloom;
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(this.width, this.height);
    }
    this.resize(this.width, this.height);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.width = w;
    this.height = h;
    const ratio = this.effectivePixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.cameraController.setViewport(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) this.bloomPass.resolution.set(w, h);
  }

  setMatch(sim: MatchSimulationApi): void {
    this.clearViews();
    this.sim = sim;
    this.playerId = sim.state.playerEntityId;
    this.vfx.reset();
    this.elapsed = 0;
    const player = sim.getPlayer();
    if (player) this.cameraController.snapTo(player.pos);
    this.syncEntities(0, sim);
  }

  /**
   * Warm the renderer before gameplay starts:
   *  - cover minion/VFX material variants that otherwise first appear at
   *    the first minion wave and first team fight (0:10 / 0:20 in a match);
   *  - run one render through the composer to compile post-processing and
   *    upload textures while the loading overlay is up.
   *
   * The warm-up models/materials stay alive but hidden: disposing them would
   * release their programs and geometry back out of Three.js' caches, only to
   * be recompiled at the first wave. Must be called after `setMatch()` and
   * while the game canvas has a size. Subsequent calls return immediately.
   */
  async precompile(): Promise<void> {
    if (this.disposed || this.precompiled) return;
    const player = this.sim?.getPlayer();
    const warmup = new THREE.Group();
    warmup.name = 'shader-prewarm';
    // Put the samples next to the player so the warm-up render draws them (and
    // uploads their textures) behind the host's loading overlay.
    warmup.position.set(player ? player.pos.x : 0, 0, player ? player.pos.z : 0);
    const temporary: AnimatedModel[] = [];
    const kinds: { type: MinionType; isSuper: boolean }[] = [
      { type: 'melee', isSuper: false },
      { type: 'ranged', isSuper: false },
      { type: 'siege', isSuper: false },
      { type: 'melee', isSuper: true },
    ];
    for (const team of ['blue', 'red'] as Team[]) {
      kinds.forEach((kind, index) => {
        const model = createMinionModel(kind.type, team, kind.isSuper);
        model.group.position.set(
          team === 'blue' ? -5.4 + index * 1.25 : 1.8 + index * 1.25,
          0,
          2.4,
        );
        warmup.add(model.group);
        temporary.push(model);
      });
    }
    const vfxPrewarm = this.vfx.createPrewarmGroup();
    warmup.add(vfxPrewarm);
    // The spawn-area view only covers the blue half of the map. Force-render
    // every existing entity view (red heroes, all 18 towers, crystals, jungle
    // monsters and both bosses) for one hidden warm-up frame, so the first
    // time the player walks into a new region the red-team/neutral models do
    // not compile shaders and upload geometry/textures mid-move. Skipped on
    // the software fallback where extra vertex work is not worthwhile.
    const restoreViews: (() => void)[] = [];
    if (!this.softwareMode) {
      for (const view of this.views.values()) {
        const group = view.group;
        const prevVisible = group.visible;
        group.visible = true;
        const culled: { obj: THREE.Object3D; value: boolean }[] = [];
        group.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            culled.push({ obj, value: obj.frustumCulled });
            obj.frustumCulled = false;
          }
        });
        restoreViews.push(() => {
          group.visible = prevVisible;
          for (const item of culled) item.obj.frustumCulled = item.value;
        });
      }
    }
    this.scene.add(warmup);
    try {
      if (this.bloomEnabled && this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.cameraController.camera);
      warmup.visible = false;
      this.prewarmRoot = warmup;
      this.prewarmModels = temporary;
      this.prewarmVfx = vfxPrewarm;
      this.precompiled = true;
    } catch (err) {
      this.scene.remove(warmup);
      for (const model of temporary) model.dispose();
      this.vfx.disposePrewarmGroup(vfxPrewarm);
      throw err;
    } finally {
      for (const restore of restoreViews) restore();
    }
  }

  isPrecompiled(): boolean {
    return this.precompiled;
  }

  clearMatch(): void {
    this.clearViews();
    this.sim = null;
    this.playerId = null;
    this.vfx.reset();
  }

  private clearViews(): void {
    for (const view of this.views.values()) this.disposeView(view);
    this.views.clear();
    this.selectionRing.visible = false;
    this.hoverRing.visible = false;
    this.aimRing.visible = false;
  }

  private disposeView(view: EntityView): void {
    view.model.dispose();
    view.model.group.removeFromParent();
    view.bar.dispose();
    view.label?.dispose();
    view.shieldBubble.removeFromParent();
    view.shieldMat.dispose();
    view.stunRing?.removeFromParent();
    view.recallRing?.removeFromParent();
    view.buffRing?.removeFromParent();
  }

  setHoveredEntity(id: number | null): void {
    this.hoveredId = id;
  }

  setAimIndicator(pos: Vec2 | null): void {
    this.aimPos = pos;
  }

  /** Show the range ring / landing circle / direction line for a held skill. */
  setSkillPreview(preview: SkillAimPreview | null): void {
    this.skillPreview = preview;
  }

  handleEvents(events: SimEvent[]): void {
    if (!this.sim) return;
    this.vfx.handleEvents(events, this.sim);
    for (const event of events) {
      switch (event.type) {
        case 'basicAttack': {
          const source = this.views.get(event.sourceId);
          if (source) this.triggerAction(source, 'attack', event.tower ? 0.4 : 0.32);
          const target = this.views.get(event.targetId);
          if (target && event.heroId) this.triggerAction(target, 'hit', 0.16);
          break;
        }
        case 'skillCast': {
          const caster = this.views.get(event.casterId);
          if (caster) this.triggerAction(caster, 'cast', 0.55);
          break;
        }
        case 'damage': {
          const target = this.views.get(event.targetId);
          if (target) {
            this.triggerAction(target, 'hit', 0.14);
            target.model.flash?.(event.crit ? '#fff2c4' : '#ffffff', 0.12);
          }
          break;
        }
        case 'death': {
          const view = this.views.get(event.unitId);
          if (view) {
            view.actionName = 'dead';
            view.actionTimer = 999;
            view.deadTimer = 0;
            view.model.playAction('dead');
          }
          break;
        }
        case 'towerShot': {
          const tower = this.views.get(event.towerId);
          if (tower) this.triggerAction(tower, 'attack', 0.38);
          break;
        }
        case 'towerDestroyed': {
          const view = this.views.get(event.towerId);
          if (view) {
            view.actionName = 'dead';
            view.actionTimer = 999;
            view.model.playAction('dead');
          }
          break;
        }
        case 'crystalDestroyed': {
          const view = this.views.get(event.crystalId);
          if (view) {
            view.actionName = 'dead';
            view.actionTimer = 999;
            view.model.playAction('dead');
          }
          break;
        }
        case 'monsterSpawn': {
          const view = this.views.get(event.monsterId);
          if (view) {
            view.wasActive = true;
            this.triggerAction(view, 'spawn', 0.8);
          }
          break;
        }
        case 'respawn': {
          const view = this.views.get(event.unitId);
          if (view) {
            view.actionName = null;
            view.actionTimer = 0;
            view.deadTimer = 0;
            this.triggerAction(view, 'spawn', 0.7);
          }
          break;
        }
        case 'recallStart': {
          const view = this.views.get(event.heroId);
          if (view) this.triggerAction(view, 'recall', 0.5);
          break;
        }
        case 'levelUp': {
          const view = this.views.get(event.heroId);
          if (view) view.model.flash?.('#ffe7a8', 0.35);
          break;
        }
        default:
          break;
      }
    }
  }

  private triggerAction(view: EntityView, action: ModelAction, duration: number): void {
    if (view.actionName === 'dead') return;
    view.actionName = action;
    view.actionTimer = duration;
    view.model.playAction(action, duration);
  }

  update(dt: number, sim: MatchSimulationApi, mouseNdc?: { x: number; y: number }): void {
    if (this.disposed) return;
    this.sim = sim;
    this.elapsed += dt;
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    this.world.update(dt, this.elapsed);
    const playerForCull = sim.getPlayer();
    this.focus = playerForCull ? playerForCull.pos : { x: 0, z: 0 };
    this.syncEntities(dt, sim);
    this.vfx.update(dt, sim);
    const player = sim.getPlayer();
    const focus = player ? player.pos : { x: 0, z: 0 };
    this.cameraController.update(dt, focus, this.cameraShakeEnabled ? this.vfx.shake : 0, mouseNdc);
    this.updateRings(sim, player);
    if (this.bloomEnabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cameraController.camera);
    }
  }

  private updateRings(sim: MatchSimulationApi, player: Hero | undefined): void {
    const t = this.elapsed;
    if (player && player.alive) {
      this.selectionRing.visible = true;
      this.selectionRing.position.set(player.pos.x, 0.09, player.pos.z);
      const s = 1 + Math.sin(t * 3.2) * 0.06;
      this.selectionRing.scale.setScalar(s);
      (this.selectionRing.material as THREE.MeshBasicMaterial).opacity = 0.7 + Math.sin(t * 3.2) * 0.15;
    } else {
      this.selectionRing.visible = false;
    }
    const hovered = this.hoveredId != null ? sim.getEntity(this.hoveredId) : undefined;
    if (hovered && hovered.alive) {
      this.hoverRing.visible = true;
      this.hoverRing.position.set(hovered.pos.x, 0.1, hovered.pos.z);
      this.hoverRing.scale.setScalar(Math.max(0.9, hovered.radius * 1.1));
      (this.hoverRing.material as THREE.MeshBasicMaterial).opacity = 0.65 + Math.sin(t * 5) * 0.15;
    } else {
      this.hoverRing.visible = false;
    }
    if (this.aimPos) {
      this.aimRing.visible = true;
      this.aimRing.position.set(this.aimPos.x, 0.08, this.aimPos.z);
      this.aimRing.scale.setScalar(0.8 + Math.sin(t * 4) * 0.08);
    } else {
      this.aimRing.visible = false;
    }
    this.updateSkillPreview(player, t);
  }

  private updateSkillPreview(player: Hero | undefined, t: number): void {
    const preview = this.skillPreview;
    if (!preview || !player || !player.alive) {
      this.skillRangeRing.visible = false;
      this.skillAoeRing.visible = false;
      this.skillAimLine.visible = false;
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
    if (preview.range > 0.05) {
      this.skillRangeRing.visible = true;
      this.skillRangeRing.position.set(player.pos.x, 0.075, player.pos.z);
      this.skillRangeRing.scale.setScalar(preview.range);
      const mat = this.skillRangeRing.material as THREE.MeshBasicMaterial;
      mat.color.set(preview.color);
      mat.opacity = 0.5 + pulse * 0.22;
    } else {
      this.skillRangeRing.visible = false;
    }

    const dx = preview.target.x - player.pos.x;
    const dz = preview.target.z - player.pos.z;
    const dist = Math.hypot(dx, dz);
    if (preview.mode === 'direction' && dist > 0.35) {
      this.skillAimLine.visible = true;
      const angle = Math.atan2(dz, dx);
      this.skillAimLine.position.set(player.pos.x + dx / 2, 0.09, player.pos.z + dz / 2);
      this.skillAimLine.rotation.y = -angle;
      this.skillAimLine.scale.set(dist, 1, 1);
      const mat = this.skillAimLine.material as THREE.MeshBasicMaterial;
      mat.color.set(preview.color);
      mat.opacity = 0.32 + pulse * 0.14;
    } else {
      this.skillAimLine.visible = false;
    }

    if (preview.showAoe && preview.radius > 0.05) {
      this.skillAoeRing.visible = true;
      this.skillAoeRing.position.set(preview.target.x, 0.085, preview.target.z);
      this.skillAoeRing.scale.setScalar(preview.radius);
      const mat = this.skillAoeRing.material as THREE.MeshBasicMaterial;
      mat.color.set(preview.color);
      mat.opacity = 0.3 + pulse * 0.16;
    } else {
      this.skillAoeRing.visible = false;
    }
  }

  private syncEntities(dt: number, sim: MatchSimulationApi): void {
    const seen = new Set<number>();
    let newMinionViews = 0;
    for (const hero of sim.state.heroes) {
      seen.add(hero.id);
      let view = this.views.get(hero.id);
      if (!view) {
        view = this.createHeroView(hero);
        this.views.set(hero.id, view);
      }
      this.updateHeroView(view, hero, dt);
    }
    for (const minion of sim.state.minions) {
      seen.add(minion.id);
      let view = this.views.get(minion.id);
      if (!view) {
        // A full wave spawns 24 minions in one simulation tick. Creating and
        // uploading all of them in a single render frame produces a ~0.5s
        // hitch, so bring them in gradually (4 per frame, ~100ms total).
        if (newMinionViews >= MAX_NEW_MINION_VIEWS_PER_FRAME) continue;
        view = this.createMinionView(minion);
        this.views.set(minion.id, view);
        newMinionViews++;
      }
      this.updateMinionView(view, minion, dt);
    }
    for (const tower of sim.state.towers) {
      seen.add(tower.id);
      let view = this.views.get(tower.id);
      if (!view) {
        view = this.createTowerView(tower);
        this.views.set(tower.id, view);
      }
      this.updateTowerView(view, tower, dt);
    }
    for (const crystal of sim.state.crystals) {
      seen.add(crystal.id);
      let view = this.views.get(crystal.id);
      if (!view) {
        view = this.createCrystalView(crystal);
        this.views.set(crystal.id, view);
      }
      this.updateCrystalView(view, crystal, dt);
    }
    for (const monster of sim.state.monsters) {
      seen.add(monster.id);
      let view = this.views.get(monster.id);
      if (!view) {
        view = this.createMonsterView(monster);
        this.views.set(monster.id, view);
      }
      this.updateMonsterView(view, monster, dt);
    }
    for (const [id, view] of this.views) {
      if (!seen.has(id)) {
        this.disposeView(view);
        this.views.delete(id);
      }
    }
  }

  private baseView(
    id: number,
    kind: ViewKind,
    team: Faction,
    model: AnimatedModel,
    barWidth: number,
    barHeight: number,
    barColor: string,
  ): EntityView {
    const group = model.group;
    this.scene.add(group);
    const bar = new HealthBar(barWidth, barHeight, barColor);
    this.scene.add(bar.group);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: '#8fe8ff',
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const shieldBubble = new THREE.Mesh(this.bubbleGeo, shieldMat);
    shieldBubble.visible = false;
    shieldBubble.renderOrder = 10;
    this.scene.add(shieldBubble);
    return {
      id,
      kind,
      team,
      model,
      group,
      bar,
      label: null,
      shieldBubble,
      shieldMat,
      stunRing: null,
      recallRing: null,
      buffRing: null,
      lastPos: { x: 0, z: 0 },
      lastHp: -1,
      lastLevel: -1,
      lastLabel: '',
      actionName: null,
      actionTimer: 0,
      deadTimer: 0,
      wasActive: true,
      height: model.height,
      radius: model.radius,
      visible: true,
    };
  }

  private createHeroView(hero: Hero): EntityView {
    const model = createHeroModel(hero.heroId, hero.team as Team);
    const view = this.baseView(hero.id, 'hero', hero.team, model, 2.0, 0.22, teamHex(hero.team));
    view.heroId = hero.heroId;
    view.isPlayer = hero.isPlayer;
    view.lastPos = { ...hero.pos };
    view.group.position.set(hero.pos.x, 0, hero.pos.z);
    view.label = new LabelSprite(2.9, 0.68);
    this.scene.add(view.label.sprite);
    const stunMat = new THREE.MeshBasicMaterial({
      color: '#ffe066',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    view.stunRing = new THREE.Mesh(this.stunGeo, stunMat);
    view.stunRing.visible = false;
    view.stunRing.renderOrder = 15;
    this.scene.add(view.stunRing);
    const recallMat = new THREE.MeshBasicMaterial({
      color: '#8fe8ff',
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    view.recallRing = new THREE.Mesh(this.ringGeo, recallMat);
    view.recallRing.rotation.x = -Math.PI / 2;
    view.recallRing.visible = false;
    view.recallRing.renderOrder = 11;
    this.scene.add(view.recallRing);
    const buffMat = new THREE.MeshBasicMaterial({
      color: '#ffcf6b',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    view.buffRing = new THREE.Mesh(this.ringGeo, buffMat);
    view.buffRing.rotation.x = -Math.PI / 2;
    view.buffRing.visible = false;
    view.buffRing.renderOrder = 10;
    this.scene.add(view.buffRing);
    return view;
  }

  private createMinionView(minion: Minion): EntityView {
    const model = createMinionModel(minion.minionType, minion.team as Team, minion.isSuper);
    const view = this.baseView(minion.id, 'minion', minion.team, model, minion.isSuper ? 1.3 : 0.9, 0.12, teamHex(minion.team));
    view.minionType = minion.minionType;
    view.lastPos = { ...minion.pos };
    view.group.position.set(minion.pos.x, 0, minion.pos.z);
    return view;
  }

  private createTowerView(tower: Tower): EntityView {
    const model = createTowerModel(tower.team as Team, tower.tier);
    const view = this.baseView(tower.id, 'tower', tower.team, model, 2.5, 0.26, teamHex(tower.team));
    view.towerTier = tower.tier;
    view.lastPos = { ...tower.pos };
    view.group.position.set(tower.pos.x, 0, tower.pos.z);
    view.label = new LabelSprite(2.6, 0.56);
    this.scene.add(view.label.sprite);
    return view;
  }

  private createCrystalView(crystal: Crystal): EntityView {
    const model = createCrystalModel(crystal.team as Team);
    const view = this.baseView(crystal.id, 'crystal', crystal.team, model, 3.2, 0.32, teamHex(crystal.team));
    view.lastPos = { ...crystal.pos };
    view.group.position.set(crystal.pos.x, 0, crystal.pos.z);
    view.label = new LabelSprite(3.0, 0.62);
    this.scene.add(view.label.sprite);
    return view;
  }

  private createMonsterView(monster: Monster): EntityView {
    const model = createMonsterModel(monster.monsterType, monster.team);
    const boss = monster.isBoss;
    const view = this.baseView(
      monster.id,
      'monster',
      monster.team,
      model,
      boss ? 3.4 : 1.9,
      boss ? 0.32 : 0.2,
      boss ? '#ffcf6b' : '#e8d8b8',
    );
    view.monsterType = monster.monsterType;
    view.isBoss = boss;
    view.lastPos = { ...monster.pos };
    view.group.position.set(monster.pos.x, 0, monster.pos.z);
    view.label = new LabelSprite(boss ? 3.0 : 2.0, boss ? 0.62 : 0.46);
    this.scene.add(view.label.sprite);
    return view;
  }

  private updateHeroView(view: EntityView, hero: Hero, dt: number): void {
    if (!hero.isPlayer && this.isFar(hero.pos)) {
      this.hideView(view);
      return;
    }
    view.group.visible = true;
    const target = new THREE.Vector3(hero.pos.x, 0, hero.pos.z);
    const dist = view.group.position.distanceTo(target);
    if (dist > 9 || !hero.alive) {
      view.group.position.copy(target);
    } else {
      view.group.position.lerp(target, 1 - Math.exp(-dt * 22));
    }
    view.group.rotation.y = smoothAngle(view.group.rotation.y, Math.PI / 2 - hero.facing, 1 - Math.exp(-dt * 18));
    const moving = Math.hypot(hero.pos.x - view.lastPos.x, hero.pos.z - view.lastPos.z) > 0.015;
    let action: ModelAction = 'idle';
    if (!hero.alive) action = 'dead';
    else if (hero.recall.active) action = 'recall';
    else if (hasStatus(hero, ['stun', 'charm', 'knockup'])) action = 'stunned';
    else if (view.actionTimer > 0 && view.actionName) action = view.actionName;
    else if (hero.dash) action = 'run';
    else if (hero.channel || hero.castLock > 0) action = 'cast';
    else if (moving) action = 'run';
    view.actionTimer = Math.max(0, view.actionTimer - dt);
    if (view.actionTimer <= 0 && view.actionName && view.actionName !== 'dead') view.actionName = null;
    view.model.update(dt, {
      action,
      speed: moving ? 1 : 0,
      facing: hero.facing,
      actionTime: view.actionTimer,
      hpPct: hero.hp / hero.maxHp,
      isPlayer: hero.isPlayer,
    });
    const barY = view.model.height + 0.62;
    view.bar.group.position.set(hero.pos.x, barY, hero.pos.z);
    view.bar.group.quaternion.copy(this.cameraController.camera.quaternion);
    view.bar.set(hero.hp / hero.maxHp, hero.shield / Math.max(1, hero.maxHp), hero.alive);
    if (view.label) {
      const text = `${hero.isPlayer ? '你 · ' : ''}Lv.${hero.level} ${hero.name}`;
      view.label.set({ text, color: hero.isPlayer ? '#ffe7a8' : teamGlow(hero.team), width: 2.9 });
      view.label.sprite.position.set(hero.pos.x, barY + 0.56, hero.pos.z);
      view.label.sprite.quaternion.copy(this.cameraController.camera.quaternion);
      view.label.sprite.visible = hero.alive;
    }
    // Shield bubble
    const showShield = hero.alive && hero.shield > 0;
    view.shieldBubble.visible = showShield;
    if (showShield) {
      view.shieldBubble.position.set(hero.pos.x, 1.35, hero.pos.z);
      const s = 1.35 + Math.sin(this.elapsed * 4 + hero.id) * 0.05;
      view.shieldBubble.scale.set(s, s * 1.25, s);
      view.shieldMat.opacity = 0.14 + Math.sin(this.elapsed * 4 + hero.id) * 0.04;
      view.shieldMat.color.set(hero.isPlayer ? '#ffe7a8' : '#8fe8ff');
    }
    // Stun ring
    if (view.stunRing) {
      const stunned = hero.alive && hasStatus(hero, ['stun', 'charm', 'knockup']);
      view.stunRing.visible = stunned;
      if (stunned) {
        view.stunRing.position.set(hero.pos.x, view.model.height + 0.15, hero.pos.z);
        view.stunRing.rotation.x = Math.PI / 2;
        view.stunRing.rotation.z = this.elapsed * 4;
      }
    }
    // Recall ring
    if (view.recallRing) {
      view.recallRing.visible = hero.alive && hero.recall.active;
      if (hero.recall.active) {
        const progress = Math.min(1, hero.recall.elapsed / Math.max(0.01, hero.recall.duration));
        view.recallRing.position.set(hero.pos.x, 0.11, hero.pos.z);
        view.recallRing.scale.setScalar(1.1 + progress * 1.6);
        (view.recallRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + progress * 0.35;
      }
    }
    // Buff ring
    if (view.buffRing) {
      const buff = hero.buffs.find((b) => b.source === 'redBuff' || b.source === 'blueBuff' || b.source === 'tyrant' || b.source === 'overlord');
      view.buffRing.visible = hero.alive && !!buff;
      if (buff) {
        const color = buff.source === 'redBuff' ? '#ff7a59' : buff.source === 'blueBuff' ? '#61d8ff' : buff.source === 'tyrant' ? '#ffcf6b' : '#c77dff';
        (view.buffRing.material as THREE.MeshBasicMaterial).color.set(color);
        view.buffRing.position.set(hero.pos.x, 0.1, hero.pos.z);
        view.buffRing.scale.setScalar(1.35 + Math.sin(this.elapsed * 3 + hero.id) * 0.08);
      }
    }
    view.lastPos = { ...hero.pos };
    view.lastHp = hero.hp;
    view.lastLevel = hero.level;
  }

  private updateMinionView(view: EntityView, minion: Minion, dt: number): void {
    if (this.isFar(minion.pos)) {
      this.hideView(view);
      return;
    }
    const target = new THREE.Vector3(minion.pos.x, 0, minion.pos.z);
    const dist = view.group.position.distanceTo(target);
    if (dist > 7 || !minion.alive) view.group.position.copy(target);
    else view.group.position.lerp(target, 1 - Math.exp(-dt * 20));
    view.group.rotation.y = smoothAngle(view.group.rotation.y, Math.PI / 2 - minion.facing, 1 - Math.exp(-dt * 16));
    const moving = Math.hypot(minion.pos.x - view.lastPos.x, minion.pos.z - view.lastPos.z) > 0.02;
    let action: ModelAction = 'idle';
    if (!minion.alive) action = 'dead';
    else if (view.actionTimer > 0 && view.actionName) action = view.actionName;
    else if (moving) action = 'run';
    view.actionTimer = Math.max(0, view.actionTimer - dt);
    if (view.actionTimer <= 0 && view.actionName && view.actionName !== 'dead') view.actionName = null;
    view.model.update(dt, { action, speed: moving ? 1 : 0, facing: minion.facing, hpPct: minion.hp / minion.maxHp });
    if (!minion.alive) {
      view.deadTimer += dt;
      if (view.deadTimer > 1.0) view.group.visible = false;
    } else {
      view.group.visible = true;
      view.deadTimer = 0;
    }
    const barY = view.model.height + 0.45;
    view.bar.group.position.set(minion.pos.x, barY, minion.pos.z);
    view.bar.group.quaternion.copy(this.cameraController.camera.quaternion);
    view.bar.set(minion.hp / minion.maxHp, minion.shield / Math.max(1, minion.maxHp), minion.alive);
    view.lastPos = { ...minion.pos };
  }

  private updateTowerView(view: EntityView, tower: Tower, dt: number): void {
    if (this.isFar(tower.pos)) {
      this.hideView(view);
      return;
    }
    view.group.visible = true;
    view.group.position.set(tower.pos.x, 0, tower.pos.z);
    const facing = tower.team === 'blue' ? -Math.PI / 4 : (Math.PI * 3) / 4;
    view.group.rotation.y = Math.PI / 2 - facing;
    let action: ModelAction = 'idle';
    if (!tower.alive) action = 'dead';
    else if (view.actionTimer > 0 && view.actionName) action = view.actionName;
    view.actionTimer = Math.max(0, view.actionTimer - dt);
    if (view.actionTimer <= 0 && view.actionName && view.actionName !== 'dead') view.actionName = null;
    view.model.update(dt, { action, facing, hpPct: tower.hp / tower.maxHp });
    const barY = view.model.height + 0.65;
    view.bar.group.position.set(tower.pos.x, barY, tower.pos.z);
    view.bar.group.quaternion.copy(this.cameraController.camera.quaternion);
    view.bar.set(tower.hp / tower.maxHp, 0, tower.alive);
    if (view.label) {
      const tierName = tower.tier === 1 ? '外塔' : tower.tier === 2 ? '内塔' : '高地塔';
      const teamName = tower.team === 'blue' ? '蓝方' : '红方';
      view.label.set({ text: `${teamName} · ${tierName}`, color: teamGlow(tower.team), width: 2.6 });
      view.label.sprite.position.set(tower.pos.x, barY + 0.55, tower.pos.z);
      view.label.sprite.quaternion.copy(this.cameraController.camera.quaternion);
      view.label.sprite.visible = tower.alive;
    }
    const showShield = tower.alive && tower.protected;
    view.shieldBubble.visible = showShield;
    if (showShield) {
      view.shieldBubble.position.set(tower.pos.x, 2.6, tower.pos.z);
      view.shieldBubble.scale.set(3.2, 3.4, 3.2);
      view.shieldMat.opacity = 0.1 + Math.sin(this.elapsed * 2.5 + tower.id) * 0.03;
      view.shieldMat.color.set(teamGlow(tower.team));
    }
    view.lastPos = { ...tower.pos };
  }

  private updateCrystalView(view: EntityView, crystal: Crystal, dt: number): void {
    if (this.isFar(crystal.pos)) {
      this.hideView(view);
      return;
    }
    view.group.visible = true;
    view.group.position.set(crystal.pos.x, 0, crystal.pos.z);
    const facing = crystal.team === 'blue' ? -Math.PI / 4 : (Math.PI * 3) / 4;
    view.group.rotation.y = Math.PI / 2 - facing;
    let action: ModelAction = 'idle';
    if (!crystal.alive) action = 'dead';
    else if (view.actionTimer > 0 && view.actionName) action = view.actionName;
    view.actionTimer = Math.max(0, view.actionTimer - dt);
    if (view.actionTimer <= 0 && view.actionName && view.actionName !== 'dead') view.actionName = null;
    view.model.update(dt, { action, facing, hpPct: crystal.hp / crystal.maxHp });
    const barY = view.model.height + 0.8;
    view.bar.group.position.set(crystal.pos.x, barY, crystal.pos.z);
    view.bar.group.quaternion.copy(this.cameraController.camera.quaternion);
    view.bar.set(crystal.hp / crystal.maxHp, 0, crystal.alive);
    if (view.label) {
      view.label.set({ text: crystal.team === 'blue' ? '蓝方水晶' : '红方水晶', color: teamGlow(crystal.team), width: 3.0 });
      view.label.sprite.position.set(crystal.pos.x, barY + 0.65, crystal.pos.z);
      view.label.sprite.quaternion.copy(this.cameraController.camera.quaternion);
      view.label.sprite.visible = crystal.alive;
    }
    const showShield = crystal.alive && crystal.protected;
    view.shieldBubble.visible = showShield;
    if (showShield) {
      view.shieldBubble.position.set(crystal.pos.x, 3.2, crystal.pos.z);
      view.shieldBubble.scale.set(4.2, 4.6, 4.2);
      view.shieldMat.opacity = 0.12 + Math.sin(this.elapsed * 2.2 + crystal.id) * 0.04;
      view.shieldMat.color.set(teamGlow(crystal.team));
    }
    view.lastPos = { ...crystal.pos };
  }

  private updateMonsterView(view: EntityView, monster: Monster, dt: number): void {
    if (this.isFar(monster.pos)) {
      this.hideView(view);
      view.wasActive = monster.active;
      return;
    }
    if (!monster.active) {
      view.group.visible = false;
      view.bar.group.visible = false;
      if (view.label) view.label.sprite.visible = false;
      view.shieldBubble.visible = false;
      view.wasActive = false;
      return;
    }
    if (!view.wasActive) {
      view.wasActive = true;
      view.group.visible = true;
      view.deadTimer = 0;
      view.actionName = 'spawn';
      view.actionTimer = 0.8;
      view.model.playAction('spawn', 0.8);
    }
    const target = new THREE.Vector3(monster.pos.x, 0, monster.pos.z);
    const dist = view.group.position.distanceTo(target);
    if (dist > 6 || !monster.alive) view.group.position.copy(target);
    else view.group.position.lerp(target, 1 - Math.exp(-dt * 14));
    view.group.rotation.y = smoothAngle(view.group.rotation.y, Math.PI / 2 - monster.facing, 1 - Math.exp(-dt * 10));
    const moving = Math.hypot(monster.pos.x - view.lastPos.x, monster.pos.z - view.lastPos.z) > 0.02;
    let action: ModelAction = 'idle';
    if (!monster.alive) action = 'dead';
    else if (view.actionTimer > 0 && view.actionName) action = view.actionName;
    else if (moving) action = 'run';
    view.actionTimer = Math.max(0, view.actionTimer - dt);
    if (view.actionTimer <= 0 && view.actionName && view.actionName !== 'dead') view.actionName = null;
    view.model.update(dt, { action, speed: moving ? 1 : 0, facing: monster.facing, hpPct: monster.hp / monster.maxHp });
    if (!monster.alive) {
      view.deadTimer += dt;
      if (view.deadTimer > 1.2) view.group.visible = false;
    } else {
      view.group.visible = true;
      view.deadTimer = 0;
    }
    const barY = view.model.height + (view.isBoss ? 0.9 : 0.55);
    view.bar.group.position.set(monster.pos.x, barY, monster.pos.z);
    view.bar.group.quaternion.copy(this.cameraController.camera.quaternion);
    view.bar.set(monster.hp / monster.maxHp, monster.shield / Math.max(1, monster.maxHp), monster.alive);
    if (view.label) {
      const names: Record<string, string> = {
        blueBuff: '蔚蓝石像',
        redBuff: '绯红石像',
        boar: '山豪',
        beetle: '赤甲',
        tyrant: '暴君',
        overlord: '主宰',
      };
      view.label.set({
        text: names[monster.monsterType] ?? '野怪',
        color: view.isBoss ? '#ffe7a8' : '#e8d8b8',
        width: view.isBoss ? 3.0 : 2.0,
      });
      view.label.sprite.position.set(monster.pos.x, barY + (view.isBoss ? 0.7 : 0.45), monster.pos.z);
      view.label.sprite.quaternion.copy(this.cameraController.camera.quaternion);
      view.label.sprite.visible = monster.alive;
    }
    view.lastPos = { ...monster.pos };
  }

  projectToScreen(pos: Vec2, y = 1.2): { x: number; y: number; visible: boolean } {
    return this.cameraController.worldToScreen(pos, y);
  }

  private isFar(pos: Vec2): boolean {
    return Math.hypot(pos.x - this.focus.x, pos.z - this.focus.z) > this.cullDistance;
  }

  private hideView(view: EntityView): void {
    view.group.visible = false;
    view.bar.group.visible = false;
    if (view.label) view.label.sprite.visible = false;
    view.shieldBubble.visible = false;
    if (view.stunRing) view.stunRing.visible = false;
    if (view.recallRing) view.recallRing.visible = false;
    if (view.buffRing) view.buffRing.visible = false;
  }

  screenToWorld(x: number, y: number): Vec2 {
    return this.cameraController.screenToWorld(x, y, 0);
  }

  getViewBounds() {
    return this.cameraController.getViewBounds();
  }

  /**
   * Pick the enemy entity closest to the cursor (within ~56px), preferring
   * heroes over minions/towers/monsters. Used for right-click attack and
   * left-click basic attacks.
   */
  pickEnemyAt(screenX: number, screenY: number, sim: MatchSimulationApi, team: Team): number | null {
    let best: { id: number; score: number } | null = null;
    const consider = (id: number, pos: Vec2, y: number, priority: number, radius = 1): void => {
      const p = this.projectToScreen(pos, y);
      if (!p.visible) return;
      const d = Math.hypot(p.x - screenX, p.y - screenY);
      const threshold = 42 + radius * 8;
      if (d > threshold) return;
      const score = d - priority;
      if (!best || score < best.score) best = { id, score };
    };
    for (const hero of sim.state.heroes) {
      if (hero.team !== team && hero.alive) consider(hero.id, hero.pos, 1.5, 24, hero.radius);
    }
    for (const minion of sim.state.minions) {
      if (minion.team !== team && minion.alive) consider(minion.id, minion.pos, 1.0, 6, minion.radius);
    }
    for (const monster of sim.state.monsters) {
      if (monster.active && monster.alive) consider(monster.id, monster.pos, 1.4, 4, monster.radius);
    }
    for (const tower of sim.state.towers) {
      if (tower.team !== team && tower.alive) consider(tower.id, tower.pos, 2.6, 2, 2);
    }
    for (const crystal of sim.state.crystals) {
      if (crystal.team !== team && crystal.alive) consider(crystal.id, crystal.pos, 2.8, 2, 2.5);
    }
    return best ? (best as { id: number; score: number }).id : null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.clearViews();
    if (this.prewarmRoot) {
      for (const model of this.prewarmModels) model.dispose();
      if (this.prewarmVfx) this.vfx.disposePrewarmGroup(this.prewarmVfx);
      this.prewarmRoot.removeFromParent();
      this.prewarmRoot = null;
      this.prewarmModels = [];
      this.prewarmVfx = null;
    }
    this.vfx.dispose();
    this.world.dispose();
    this.selectionRing.removeFromParent();
    this.hoverRing.removeFromParent();
    this.aimRing.removeFromParent();
    this.skillRangeRing.removeFromParent();
    this.skillAoeRing.removeFromParent();
    this.skillAimLine.removeFromParent();
    this.ringGeo.dispose();
    this.skillRangeGeo.dispose();
    this.skillAimLine.geometry.dispose();
    (this.skillAimLine.material as THREE.Material).dispose();
    this.bubbleGeo.dispose();
    this.stunGeo.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    (this.hoverRing.material as THREE.Material).dispose();
    (this.aimRing.material as THREE.Material).dispose();
    (this.skillRangeRing.material as THREE.Material).dispose();
    (this.skillAoeRing.material as THREE.Material).dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
