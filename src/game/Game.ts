import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { ARENA, DEFAULT_SETTINGS, ENEMIES, PLAYER, WAVE, WEAPONS } from './config';
import type { CampaignProgress, EnemyKind, Records, Settings, WeaponConfig } from './config';
import { loadAssets } from './assets';
import type { LoadedAssets } from './assets';
import {
  comboMultiplier, getWavePlan, killScore, levelClearBonus, waveClearBonus,
} from './balance';
import type { WavePlan } from './balance';
import {
  clamp, formatScore,
} from './math';
import {
  createEmptyCampaign, loadCampaign, loadRecords, loadSettings, nextQuality, saveCampaign, saveRecords, saveSettings,
} from './storage';
import { ArenaCollision, LevelCollision } from './collision';
import type { CollisionWorld } from './collision';
import { generateLevel, makeLevelSeed } from './level/generator';
import { getTheme } from './level/themes';
import type { LevelPlan, UnitSpawn } from './level/types';
import { LevelRuntime } from './level/LevelRuntime';
import { UI } from './UI';
import { AudioEngine } from './AudioEngine';
import { Effects } from './Effects';
import { Input } from './Input';
import { World } from './World';
import type { QualitySettings } from './World';
import { Player } from './Player';
import { Weapons } from './Weapons';
import { EnemyManager } from './Enemies';
import type { Enemy } from './Enemies';
import { ProjectileSystem } from './Projectiles';
import { PickupSystem } from './Pickups';

type Mode = 'loading' | 'menu' | 'playing' | 'paused' | 'dying' | 'gameover' | 'levelcomplete';
type WaveState = 'combat' | 'cleared';
type GameMode = 'arena' | 'level';

const FinishShader = {
  name: 'FinishShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uExposure: { value: 1.04 },
    uAberration: { value: 0.0008 },
    uVignette: { value: 0.46 },
    uGrain: { value: 0.028 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uExposure;
    uniform float uAberration;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    vec3 RRTAndODTFit(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }
    vec3 acesFilmic(vec3 color) {
      const mat3 inputMat = mat3(
        vec3(0.59719, 0.07600, 0.02840),
        vec3(0.35458, 0.90834, 0.13383),
        vec3(0.04823, 0.01566, 0.83777)
      );
      const mat3 outputMat = mat3(
        vec3( 1.60475, -0.10208, -0.00327),
        vec3(-0.53108,  1.10813, -0.07276),
        vec3(-0.07367, -0.00605,  1.07602)
      );
      color *= uExposure / 0.6;
      color = inputMat * color;
      color = RRTAndODTFit(color);
      color = outputMat * color;
      return clamp(color, 0.0, 1.0);
    }
    vec3 linearToSRGB(vec3 c) {
      return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
    }
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * (uAberration + r2 * 0.0045);
      vec3 hdr = vec3(
        texture2D(tDiffuse, uv + off).r,
        texture2D(tDiffuse, uv).g,
        texture2D(tDiffuse, uv - off).b
      );
      // gentle highlight desaturation before ACES keeps neon accents from clipping to white
      float luma = dot(hdr, vec3(0.2126, 0.7152, 0.0722));
      hdr = mix(hdr, vec3(luma) * vec3(1.03, 0.98, 0.95), smoothstep(1.3, 5.0, luma) * 0.22);
      vec3 col = linearToSRGB(acesFilmic(hdr));
      // cinematic grade: cool shadows, warm highlights, soft contrast
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col += vec3(-0.012, 0.004, 0.022) * (1.0 - smoothstep(0.0, 0.48, lum));
      col += vec3(0.012, 0.006, -0.01) * smoothstep(0.55, 1.0, lum);
      col = mix(vec3(0.012, 0.018, 0.035), vec3(1.0, 0.985, 0.955), col);
      float d = length(c * vec2(1.06, 1.0));
      float vig = smoothstep(0.36, 0.86, d);
      col *= 1.0 - vig * uVignette;
      float grain = (hash(uv * vec2(1920.0, 1080.0) + fract(uTime) * 91.7) - 0.5) * uGrain;
      col += grain;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

// Compact luma-aware edge antialiasing pass. It replaces stock FXAA with a warning-free, branch-light shader
// that behaves consistently across ANGLE/D3D11, Metal and mobile GLES drivers.
const CinderAAShader = {
  name: 'CinderAAShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    varying vec2 vUv;
    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
      // 'resolution' carries one texel in UV units (1 / renderWidth, 1 / renderHeight).
      vec2 px = resolution;
      vec3 cM = texture2D(tDiffuse, vUv).rgb;
      float lM = luma(cM);
      vec3 cN = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
      vec3 cS = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
      vec3 cE = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
      vec3 cW = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
      float lN = luma(cN);
      float lS = luma(cS);
      float lE = luma(cE);
      float lW = luma(cW);
      float lMin = min(lM, min(min(lN, lS), min(lE, lW)));
      float lMax = max(lM, max(max(lN, lS), max(lE, lW)));
      float range = lMax - lMin;
      float threshold = max(lMax * 0.14, 0.035);
      if (range < threshold) {
        gl_FragColor = vec4(cM, 1.0);
      } else {
        vec3 cNW = texture2D(tDiffuse, vUv + vec2(-px.x, px.y)).rgb;
        vec3 cNE = texture2D(tDiffuse, vUv + vec2(px.x, px.y)).rgb;
        vec3 cSW = texture2D(tDiffuse, vUv + vec2(-px.x, -px.y)).rgb;
        vec3 cSE = texture2D(tDiffuse, vUv + vec2(px.x, -px.y)).rgb;
        float inv = 1.0 / (range + 0.0001);
        float wN = 1.0 - smoothstep(0.0, 1.0, abs(lN - lM) * inv);
        float wS = 1.0 - smoothstep(0.0, 1.0, abs(lS - lM) * inv);
        float wE = 1.0 - smoothstep(0.0, 1.0, abs(lE - lM) * inv);
        float wW = 1.0 - smoothstep(0.0, 1.0, abs(lW - lM) * inv);
        float wNW = (1.0 - smoothstep(0.0, 1.0, abs(luma(cNW) - lM) * inv)) * 0.65;
        float wNE = (1.0 - smoothstep(0.0, 1.0, abs(luma(cNE) - lM) * inv)) * 0.65;
        float wSW = (1.0 - smoothstep(0.0, 1.0, abs(luma(cSW) - lM) * inv)) * 0.65;
        float wSE = (1.0 - smoothstep(0.0, 1.0, abs(luma(cSE) - lM) * inv)) * 0.65;
        float wSum = wN + wS + wE + wW + wNW + wNE + wSW + wSE + 0.0001;
        vec3 blurred = (cN * wN + cS * wS + cE * wE + cW * wW + cNW * wNW + cNE * wNE + cSW * wSW + cSE * wSE) / wSum;
        float edge = smoothstep(threshold, threshold * 3.5, range);
        float blend = edge * clamp(1.0 - abs(luma(blurred) - lM) * inv * 0.6, 0.15, 0.85);
        gl_FragColor = vec4(mix(cM, blurred, blend * 0.72), 1.0);
      }
    }
  `,
};

interface Preset {
  maxDpr: number;
  mobileDpr: number;
  shadowMap: number;
  mobileShadow: number;
  bloom: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
}

type PresetName = 'ultra' | 'high' | 'medium' | 'low';

const PRESETS: Record<PresetName, Preset> = {
  ultra: { maxDpr: 2.0, mobileDpr: 1.6, shadowMap: 2048, mobileShadow: 2048, bloom: true, bloomStrength: 0.34, bloomRadius: 0.46, bloomThreshold: 0.94 },
  high: { maxDpr: 1.75, mobileDpr: 1.45, shadowMap: 2048, mobileShadow: 1024, bloom: true, bloomStrength: 0.28, bloomRadius: 0.4, bloomThreshold: 0.97 },
  medium: { maxDpr: 0.95, mobileDpr: 1.12, shadowMap: 1024, mobileShadow: 1024, bloom: true, bloomStrength: 0.24, bloomRadius: 0.4, bloomThreshold: 0.97 },
  low: { maxDpr: 0.85, mobileDpr: 0.9, shadowMap: 512, mobileShadow: 512, bloom: false, bloomStrength: 0.24, bloomRadius: 0.4, bloomThreshold: 0.95 },
};

const AUTO_SCALE = [1, 0.84, 0.72, 0.63, 0.63];

interface TutorialStepDef {
  id: 'move' | 'look' | 'fire' | 'switch' | 'aim' | 'reload' | 'dash';
  title: string;
  text: string;
  keys: string[];
  target?: string;
}

const TUTORIAL_DESKTOP: TutorialStepDef[] = [
  { id: 'move', title: 'MOVIMENTO', text: 'Muoviti con W A S D (o le frecce). Il movimento non blocca mai la mira.', keys: ['W', 'A', 'S', 'D'] },
  { id: 'look', title: 'VISUALE', text: 'Muovi il mouse per ruotare la visuale. Anche tenendo premuto il tasto di fuoco potrai continuare a mirare.', keys: ['MOUSE'] },
  { id: 'fire', title: 'FUOCO', text: 'Tieni premuto il tasto sinistro per il fuoco automatico. Elimina il Segugio davanti a te.', keys: ['TASSO SX'] },
  { id: 'switch', title: 'TRE ARMI', text: 'Premi 2 o 3 (oppure Q / rotellina) per cambiare arma al volo: Assault, Shotgun e Sniper sono sempre pronte.', keys: ['1', '2', '3', 'Q'], target: '.hud-weapon' },
  { id: 'aim', title: 'MIRA PRECISA', text: "Tieni premuto il tasto destro per mirare: con lo Sniper attivi l'ottica 4.5×.", keys: ['TASSO DX'], target: '.hud-crosshair' },
  { id: 'reload', title: 'RICARICA', text: 'Premi R per ricaricare il caricatore. Lo Shotgun rigenera i colpi col tempo.', keys: ['R'], target: '.hud-weapon' },
  { id: 'dash', title: 'SCATTO', text: 'Premi Shift per uno scatto evasivo con un breve momento di invulnerabilità.', keys: ['SHIFT'], target: '.hud-dash' },
];

const TUTORIAL_TOUCH: TutorialStepDef[] = [
  { id: 'move', title: 'JOYSTICK', text: 'Spingi lo stick sinistro per muoverti.', keys: ['STICK SX'], target: '#stick-zone' },
  { id: 'look', title: 'VISUALE', text: 'Trascina un dito sullo schermo per ruotare la visuale: funziona anche mentre un altro dito tiene premuto FUOCO.', keys: ['TRASCINA'] },
  { id: 'fire', title: 'FUOCO', text: 'Tieni premuto FUOCO per sparare. Elimina il Segugio davanti a te senza smettere di mirare.', keys: ['FUOCO'], target: '#btn-touch-fire' },
  { id: 'switch', title: 'CAMBIA ARMA', text: 'Tocca ARMA per passare al volo tra Assault, Shotgun e Sniper.', keys: ['ARMA'], target: '#btn-touch-switch' },
  { id: 'aim', title: 'MIRA', text: "Tieni premuto MIRA per la mira precisa e l'ottica dello Sniper.", keys: ['MIRA'], target: '#btn-touch-aim' },
  { id: 'reload', title: 'RICARICA', text: 'Tocca RICARICA per riempire il caricatore.', keys: ['RICARICA'], target: '#btn-touch-reload' },
  { id: 'dash', title: 'SCATTO', text: 'Tocca SCATTO per schivare con un breve scatto invulnerabile.', keys: ['SCATTO'], target: '#btn-touch-dash' },
];

export function detectTouch(): boolean {
  const params = new URLSearchParams(window.location.search);
  const tp = params.get('touch');
  if (tp === '1') return true;
  if (tp === '0') return false;
  const mm = typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : null;
  const coarse = mm ? mm('(pointer: coarse)').matches : false;
  const fine = mm ? mm('(pointer: fine)').matches : false;
  return coarse || ('ontouchstart' in window && navigator.maxTouchPoints > 0 && !fine);
}

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _center = new THREE.Vector3();
const _enemyCenter = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _tracerEnd = new THREE.Vector3();
const _proj = new THREE.Vector3();

export type GpuTier = 'low' | 'mid' | 'high';

function detectGpuTier(renderer: THREE.WebGLRenderer): { tier: GpuTier; name: string } {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software|basic render|softpipe/i.test(name)) return { tier: 'low', name };
    if (/intel|uhd|hd graphics|iris|mali|adreno|powervr|apple gpu|videocore|xe graphics/i.test(name)) return { tier: 'mid', name };
    return { tier: 'high', name };
  } catch {
    return { tier: 'mid', name: 'unknown' };
  }
}

export class Game {
  readonly settings: Settings;
  readonly records: Records;
  readonly isTouch: boolean;
  readonly compact: boolean;
  readonly gpuTier: GpuTier;
  readonly gpuName: string;
  mode: Mode = 'loading';

  private readonly renderer: THREE.WebGLRenderer;
  private readonly world: World;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly finishPass: ShaderPass;
  private readonly fxaaPass: ShaderPass;
  private readonly bloomScale: number;
  private readonly lowPower: boolean;
  private readonly effects: Effects;
  private readonly audio = new AudioEngine();
  private readonly input: Input;
  private readonly player: Player;
  private readonly weapons: Weapons;
  private readonly projectiles: ProjectileSystem;
  private readonly enemies: EnemyManager;
  private readonly pickups: PickupSystem;
  private readonly levelRuntime: LevelRuntime;

  // mode / campaign / level state
  private gameMode: GameMode = 'arena';
  private campaign: CampaignProgress = createEmptyCampaign();
  private collisionWorld: CollisionWorld = new ArenaCollision();
  private levelPlan: LevelPlan | null = null;
  private levelIndex = 1;
  private levelSeed = 0;
  private levelGroupIndex = 0;
  private levelGroupTimer = 0;
  private levelExitActive = false;
  private levelStartTime = 0;
  private levelStartScore = 0;
  private levelPrevBest = 0;
  private fullscreenPseudo = false;
  private lastNativeFullscreen = false;

  // session statistics (accuracy, damage, results screens)
  private readonly stats = { shots: 0, hits: 0, damage: 0 };
  private runStartTime = 0;
  private wasReloading = false;

  // tutorial state
  private tutorialActive = false;
  private tutorialReturn: 'campaign' | 'menu' = 'campaign';
  private tutorialStep = 0;
  private tutorialMoveStart = { x: 0, z: 0 };
  private tutorialLookAccum = 0;
  private tutorialAimHold = 0;
  private tutorialKillBaseline = 0;
  private tutorialFlags = { switch: false, reload: false, dash: false, jump: false };
  private tutorialSteps: TutorialStepDef[] = TUTORIAL_DESKTOP;

  // misc runtime flags
  private lastHaptic = 0;
  private online = true;

  // wave / run state
  private waveNumber = 1;
  private wavePlan: WavePlan = getWavePlan(1, false);
  private spawnQueue = this.wavePlan.queue;
  private spawnIndex = 0;
  private spawnTimer = 1;
  private waveState: WaveState = 'combat';
  private clearTimer = 0;
  private lastGate = -1;
  private score = 0;
  private kills = 0;
  private critHits = 0;
  private comboKills = 0;
  private comboTimer = 0;
  private maxCombo = 1;
  private deathTimer = 0;
  private heartbeatTimer = 0;

  // loop / quality
  private lastNow = 0;
  private menuTime = 0;
  private realTime = 0;
  private presetName: PresetName = 'high';
  private preset: Preset = PRESETS.high;
  private bloomEnabled = true;
  private adaptiveStep = 0;
  private fpsAvg = 60;
  private fpsWindow = 0;
  private fpsFrames = 0;
  private slowTime = 0;
  private showFps = false;
  private resizeRaf = 0;

  private frameId = 0;

  private constructor(
    renderer: THREE.WebGLRenderer,
    canvas: HTMLCanvasElement,
    assets: LoadedAssets,
    private readonly ui: UI,
    isTouch: boolean,
    settings: Settings,
    records: Records,
  ) {
    this.renderer = renderer;
    this.settings = settings;
    this.records = records;
    this.isTouch = isTouch;
    this.compact = isTouch;
    const gpu = detectGpuTier(renderer);
    this.gpuTier = gpu.tier;
    this.gpuName = gpu.name;
    const params = new URLSearchParams(window.location.search);
    this.showFps = params.get('debug') === '1';

    this.presetName = this.resolvePresetName();
    this.preset = PRESETS[this.presetName];
    const lowPower = isTouch || gpu.tier !== 'high' || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    this.lowPower = lowPower;
    this.bloomEnabled = this.preset.bloom;
    this.adaptiveStep = this.initialAdaptiveStep();

    const quality: QualitySettings = {
      mode: settings.quality,
      shadowMap: lowPower ? this.preset.mobileShadow : this.preset.shadowMap,
      shadows: true,
      bloom: this.bloomEnabled,
      lowPower,
      brazierLights: this.isTouch ? 2 : 4,
    };
    this.world = new World(renderer, assets, quality);
    this.levelRuntime = new LevelRuntime(this.world.scene, assets.textures, assets.kit);
    this.campaign = loadCampaign();
    this.camera = new THREE.PerspectiveCamera(PLAYER.baseFov, window.innerWidth / Math.max(1, window.innerHeight), 0.045, 560);
    this.camera.rotation.order = 'YXZ';
    this.world.scene.add(this.camera);

    this.effects = new Effects(this.world.scene, assets.textures, lowPower);

    this.player = new Player(this.camera, {
      onDamage: (amount, sx, sz, died) => this.onPlayerDamaged(amount, sx, sz, died),
      onDash: () => this.onPlayerDash(),
      onJump: () => this.audio.jump(),
      onLand: (strength) => { this.audio.land(strength); this.player.addShake(0.12 + strength * 0.16); },
      onFootstep: () => this.audio.footstep(),
      onHeal: () => { this.audio.heal(); },
    });

    this.input = new Input(canvas, isTouch, {
      onPauseRequest: () => this.pause(),
      onDashPressed: () => {
        if (this.mode !== 'playing') return;
        const mv = this.input.getMove();
        const ok = this.player.tryDash(mv.x, mv.z);
        if (ok) this.tutorialAction('dash');
      },
      onJumpPressed: () => {
        if (this.mode !== 'playing') return;
        const ok = this.player.jump();
        if (ok) this.tutorialAction('jump');
      },
      onReloadPressed: () => {
        if (this.mode !== 'playing') return;
        this.weapons.startReload();
        this.tutorialAction('reload');
      },
      onWeaponSwitch: (target) => {
        if (this.mode !== 'playing') return;
        const ok = this.weapons.switchTo(target);
        if (ok) this.tutorialAction('switch');
      },
      onLockLost: () => { if (this.mode === 'playing') this.pause(); },
    });
    this.applyLookSettings();
    this.audio.setVolumes(settings.masterVolume, settings.musicVolume, settings.sfxVolume);

    this.weapons = new Weapons(this.camera, assets, {
      onFireShot: (cfg, dirs, muzzle) => this.onFireShot(cfg, dirs, muzzle),
      onWeaponChanged: () => { /* HUD polls weapon state each frame */ },
      onReloadStart: (cfg) => this.audio.reload(cfg.id === 'sniper' ? 'sniper' : 'assault', cfg.reloadTime || 1.05),
      onEmptyClick: () => this.audio.empty(),
      onSwitchSound: () => this.audio.switchWeapon(),
      onShellRecharged: () => { this.audio.reloadDone(); },
    });

    this.projectiles = new ProjectileSystem(this.world.scene, assets.textures.glow, this.effects, lowPower ? 12 : 18);
    this.enemies = new EnemyManager(
      this.world.scene, assets, this.effects, assets.textures.glow, this.player,
      {
        onSpawn: (kind, x, z, boss) => this.onEnemySpawn(kind, x, z, boss),
        onWardenCharge: (x, z) => this.audio.wardenCharge(x, z),
        onWardenShoot: (origin, target, speed, damage, x, z) => {
          this.projectiles.fire(origin, target, speed, damage);
          this.audio.enemyShoot(x, z);
          _dir.copy(target).sub(origin).normalize();
          this.effects.muzzleFlash(origin, _dir, 0xff7a2a, 0.9, 'ember');
        },
        onColossusCharge: (x, z) => this.audio.slamCharge(x, z),
        onColossusSlam: (x, z, radius) => this.onColossusSlam(x, z, radius),
      },
    );
    this.pickups = new PickupSystem(this.world.scene, assets.textures.glow, 10);
    this.setCollisionWorld(this.collisionWorld, null);

    // Post-processing chain
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);
    const pr = this.effectiveDpr();
    const rt = new THREE.WebGLRenderTarget(Math.round(w * pr), Math.round(h * pr), {
      type: THREE.HalfFloatType,
      samples: 0,
      depthBuffer: true,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.world.scene, this.camera));
    this.bloomScale = lowPower ? 0.42 : 0.5;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.round(w * pr * this.bloomScale), Math.round(h * pr * this.bloomScale)),
      this.preset.bloomStrength, this.preset.bloomRadius, this.preset.bloomThreshold,
    );
    this.bloomPass.enabled = this.bloomEnabled;
    this.composer.addPass(this.bloomPass);
    this.finishPass = new ShaderPass(FinishShader);
    this.finishPass.uniforms.uGrain.value = lowPower ? 0.016 : 0.028;
    this.finishPass.uniforms.uExposure.value = 1.04;
    this.composer.addPass(this.finishPass);
    this.fxaaPass = new ShaderPass(CinderAAShader);
    this.fxaaPass.material.uniforms['resolution'].value.set(1 / (w * pr), 1 / (h * pr));
    this.composer.addPass(this.fxaaPass);

    // events
    window.addEventListener('resize', () => {
      if (this.resizeRaf) return;
      this.resizeRaf = requestAnimationFrame(() => {
        this.resizeRaf = 0;
        this.handleResize();
      });
    });
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.handleResize(), 150));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.mode === 'playing') this.pause();
        this.input.releaseAll();
        this.audio.suspend();
      } else {
        this.audio.resume();
        this.ui.layout.apply();
      }
    });
    window.addEventListener('pagehide', () => {
      this.input.releaseAll();
      this.persistProgressNow();
      this.audio.suspend();
    });
    window.addEventListener('beforeunload', () => this.persistProgressNow());
    // Page Lifecycle API (Chrome): freeze when the OS suspends the tab/app.
    document.addEventListener('freeze' as unknown as keyof DocumentEventMap, (() => {
      if (this.mode === 'playing') this.pause();
      this.input.releaseAll();
      this.audio.suspend();
    }) as EventListener);
    document.addEventListener('resume' as unknown as keyof DocumentEventMap, (() => {
      this.audio.resume();
    }) as EventListener);
    // Connection loss is non-fatal for this local-first game: inform the player, keep progress safe.
    this.online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    window.addEventListener('offline', () => {
      this.online = false;
      this.ui.setOffline(true);
      this.ui.showToast('CONNESSIONE ASSENTE · MODALITÀ OFFLINE');
    });
    window.addEventListener('online', () => {
      this.online = true;
      this.ui.setOffline(false);
      this.ui.showToast('CONNESSIONE RIPRISTINATA');
    });
    window.addEventListener('keydown', (e) => this.onGlobalKeyDown(e));
    const fsHandler = () => this.onFullscreenChange();
    document.addEventListener('fullscreenchange', fsHandler);
    document.addEventListener('webkitfullscreenchange', fsHandler as EventListener);

    // audio unlock on first interaction so the menu has a pulse even before pressing Play
    const unlockOnce = () => {
      this.audio.unlock();
      if (this.mode === 'menu') this.audio.setCombat(0);
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { once: true });
    this.audio.setMuted(settings.muted);
    // Tactile UI click for menu / HUD buttons (touch gameplay buttons and buttons with bespoke audio are skipped).
    document.addEventListener('click', (e) => {
      const target = e.target as Element | null;
      const btn = target?.closest('button');
      if (!btn || btn.closest('#touch-controls') || btn.closest('#layout-editor')) return;
      const skip = new Set([
        'btn-play', 'btn-arena', 'btn-retry', 'btn-restart-pause', 'btn-next-level',
        'btn-fullscreen', 'btn-fullscreen-pause', 'btn-hud-fullscreen',
      ]);
      if (skip.has(btn.id)) return;
      this.audio.unlock();
      this.audio.uiClick();
    });

    this.applySizing();
    this.updateMenuCamera(0);
    this.lastNow = performance.now();
    this.ui.setOffline(!this.online);
    this.ui.syncSettings(settings);
    requestAnimationFrame(this.loop);
  }

  static async create(ui: UI, isTouch: boolean, onProgress: (p: number, label?: string) => void): Promise<Game> {
    const settings = loadSettings();
    const records = loadRecords();
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x04070d, 1);
    const assets = await loadAssets(renderer, onProgress);
    return new Game(renderer, canvas, assets, ui, isTouch, settings, records);
  }

  // ============================================================ quality / sizing
  private resolvePresetName(): PresetName {
    if (this.settings.quality === 'auto') {
      if (this.gpuTier === 'low') return 'low';
      if (this.isTouch || this.gpuTier === 'mid') return 'medium';
      return 'high';
    }
    return this.settings.quality;
  }

  private initialAdaptiveStep(): number {
    if (this.settings.quality !== 'auto') return 0;
    if (this.gpuTier === 'low') return 2;
    return this.isTouch || this.gpuTier === 'mid' ? 1 : 0;
  }

  private effectiveDpr(): number {
    const base = Math.min(window.devicePixelRatio || 1, this.preset.maxDpr);
    const mobileCap = this.isTouch ? this.preset.mobileDpr : this.preset.maxDpr;
    const dprCap = Math.min(base, mobileCap);
    const scale = this.settings.quality === 'auto' ? AUTO_SCALE[this.adaptiveStep] ?? 1 : 1;
    return Math.max(0.6, dprCap * scale);
  }

  private effectiveShadow(): number {
    if (this.presetName === 'low') return 512;
    if (this.presetName === 'medium') return 1024;
    if (this.lowPower && this.settings.quality === 'auto') return 1024;
    return 2048;
  }

  private get shadowInterval(): number {
    return this.presetName === 'high' || this.presetName === 'ultra' ? 1 : 2;
  }

  private applySizing(): void {
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);
    const pr = this.effectiveDpr();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(
      Math.max(2, Math.round(w * pr * this.bloomScale)),
      Math.max(2, Math.round(h * pr * this.bloomScale)),
    );
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fxaaPass.material.uniforms['resolution'].value.set(1 / (w * pr), 1 / (h * pr));
    this.effects.resize(h * pr, PLAYER.baseFov);
  }

  private handleResize(): void {
    this.applySizing();
    if (this.mode === 'menu') this.updateMenuCamera(0);
    this.ui.handleResize();
    if (this.isTouch && window.innerHeight > window.innerWidth && this.mode === 'playing') {
      this.pause();
    }
  }

  private applyQualitySettings(resetAdaptive: boolean): void {
    if (resetAdaptive) this.adaptiveStep = this.initialAdaptiveStep();
    this.presetName = this.resolvePresetName();
    this.preset = PRESETS[this.presetName];
    this.bloomEnabled = this.preset.bloom && !(this.settings.quality === 'auto' && this.adaptiveStep >= 4);
    this.applySizing();
    this.refreshWorldShadows();
    this.bloomPass.enabled = this.bloomEnabled;
    this.bloomPass.strength = this.preset.bloomStrength;
    this.bloomPass.radius = this.preset.bloomRadius;
    this.bloomPass.threshold = this.preset.bloomThreshold;
    this.finishPass.uniforms.uGrain.value = this.presetName === 'low' ? 0.012 : this.lowPower ? 0.018 : 0.028;
  }

  private refreshWorldShadows(): void {
    this.world.applyQuality({
      mode: this.settings.quality,
      shadowMap: this.effectiveShadow(),
      shadows: true,
      bloom: this.bloomEnabled,
      lowPower: this.lowPower,
      brazierLights: this.isTouch ? 2 : 4,
    }, Math.min(2, window.devicePixelRatio || 1));
  }

  // ============================================================ menu / lifecycle
  private setCollisionWorld(collision: CollisionWorld, plan: LevelPlan | null): void {
    this.collisionWorld = collision;
    this.player.setCollision(collision);
    this.projectiles.setCollision(collision);
    this.pickups.setCollision(collision);
    this.enemies.setWorld(plan, collision);
  }

  private cleanupSession(): void {
    this.enemies.clear();
    this.projectiles.clear();
    this.pickups.clear();
    this.effects.clear();
    this.levelRuntime.clear();
    this.levelRuntime.setExitActive(false);
    this.ui.clearWaveBanner();
    this.ui.setBoss(false, 0);
    this.ui.setObjective(false, '', 0, 0, false);
    this.ui.setScoped(false, '—');
    this.wasReloading = false;
  }

  private useArenaEnvironment(): void {
    this.levelPlan = null;
    this.setCollisionWorld(new ArenaCollision(), null);
    this.world.setEnvironment(null, 26);
  }

  private resetStats(): void {
    this.stats.shots = 0;
    this.stats.hits = 0;
    this.stats.damage = 0;
  }

  private accuracy(): number {
    return this.stats.shots > 0 ? Math.max(0, Math.min(1, this.stats.hits / this.stats.shots)) : 0;
  }

  private persistProgressNow(): void {
    try {
      saveSettings(this.settings);
      if (this.gameMode === 'level' && !this.tutorialActive && this.campaign.levelSeed > 0) {
        saveCampaign(this.campaign);
      }
    } catch { /* storage can be unavailable */ }
  }

  enterMenu(): void {
    const fromGame = this.mode !== 'menu' && this.mode !== 'loading' && this.realTime > 2;
    this.mode = 'menu';
    this.gameMode = 'arena';
    this.tutorialActive = false;
    this.ui.hideTutorial();
    this.input.setEnabled(false);
    this.input.releasePointerLock();
    this.cleanupSession();
    this.useArenaEnvironment();
    this.player.reset();
    this.weapons.reset();
    this.weapons.setVisible(false);
    this.campaign = loadCampaign();
    this.ui.syncRecords(this.records);
    this.ui.syncSettings(this.settings);
    this.ui.syncCampaign(this.campaign);
    this.ui.showMenu();
    if (fromGame) this.ui.playTransition('MENU PRINCIPALE');
    this.menuTime = 0;
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
    this.audio.setPaused(false);
    this.audio.setCombat(0);
  }

  /** Starts (or continues) the procedural level-based campaign from the latest saved checkpoint. */
  startCampaign(): void {
    this.audio.unlock();
    if (!this.settings.tutorialDone) {
      this.startTutorial('campaign');
      return;
    }
    let campaign = loadCampaign();
    const hasCheckpoint = campaign.updatedAt > 0 && campaign.levelSeed > 0;
    if (!hasCheckpoint) {
      campaign = createEmptyCampaign();
      campaign.currentLevel = 1;
      campaign.checkpointLevel = 1;
      campaign.levelSeed = makeLevelSeed(1, (Math.random() * 0xffffffff) >>> 0);
      campaign.unlockedLevel = 1;
      saveCampaign(campaign);
    }
    this.campaign = campaign;
    this.startLevelRun(campaign.currentLevel, campaign.levelSeed);
  }

  /** Starts the classic endless Arena mode (retained alongside the campaign). */
  startArena(): void {
    this.audio.unlock();
    this.audio.uiStart();
    this.audio.setPaused(false);
    this.audio.setCombat(1);
    if (this.isTouch) this.requestMobileImmersive();
    this.cleanupSession();
    this.tutorialActive = false;
    this.ui.hideTutorial();
    this.gameMode = 'arena';
    this.useArenaEnvironment();
    this.score = 0;
    this.kills = 0;
    this.critHits = 0;
    this.comboKills = 0;
    this.comboTimer = 0;
    this.maxCombo = 1;
    this.deathTimer = 0;
    this.heartbeatTimer = 0;
    this.lastGate = -1;
    this.resetStats();
    this.runStartTime = this.realTime;
    this.mode = 'playing';
    this.player.reset();
    this.weapons.reset();
    this.weapons.setVisible(true);
    this.ui.setScoped(false, '—');
    this.ui.showGameplay();
    this.ui.playTransition('ARENA INFINITA');
    this.ui.setScore(0);
    this.ui.setHealth(this.player.health, PLAYER.maxHealth);
    this.ui.setDash(1, false);
    this.ui.setCombo(1, false, 0);
    this.ui.setGameplayFx(0, false, false);
    this.ui.setObjective(false, '', 0, 0, false);
    this.input.setEnabled(true);
    this.input.releaseAll();
    if (!this.isTouch) this.input.requestPointerLock();
    this.beginWave(1);
    if (this.isTouch && window.innerHeight > window.innerWidth) this.pause();
  }

  /** Backwards-compatible name used by older debug helpers. */
  startRun(): void { this.startArena(); }

  private startLevelRun(level: number, seed: number, opts: { tutorial?: boolean } = {}): void {
    const lv = Math.max(1, Math.floor(level));
    const finalSeed = (seed >>> 0) || makeLevelSeed(lv, 1);
    const tutorial = !!opts.tutorial;
    this.audio.unlock();
    if (!tutorial) this.audio.uiStart();
    this.audio.setPaused(false);
    this.audio.setCombat(tutorial ? 0.25 : 1);
    if (this.isTouch) this.requestMobileImmersive();
    this.cleanupSession();
    this.ui.hideTutorial();
    const plan = generateLevel(lv, finalSeed);
    this.gameMode = 'level';
    this.levelPlan = plan;
    this.levelIndex = lv;
    this.levelSeed = finalSeed;
    this.tutorialActive = tutorial;
    if (!tutorial) {
      // Save the checkpoint before play: current level, its procedural seed and checkpoint score.
      this.campaign.currentLevel = lv;
      this.campaign.checkpointLevel = lv;
      this.campaign.levelSeed = finalSeed;
      this.campaign.unlockedLevel = Math.max(this.campaign.unlockedLevel, lv);
      saveCampaign(this.campaign);
    }
    this.setCollisionWorld(new LevelCollision(plan), plan);
    this.levelRuntime.build(plan);
    const extent = Math.max(plan.width, plan.height) * plan.cellSize * 0.5 + 3.5;
    this.world.setEnvironment(plan.theme, extent);
    this.world.setAccentPoints(plan.accentPoints, plan.theme);
    this.score = tutorial ? 0 : this.campaign.totalScore;
    this.kills = 0;
    this.critHits = 0;
    this.comboKills = 0;
    this.comboTimer = 0;
    this.maxCombo = 1;
    this.deathTimer = 0;
    this.heartbeatTimer = 0;
    this.levelGroupIndex = 0;
    this.levelGroupTimer = tutorial ? -1e9 : 0;
    this.levelExitActive = false;
    this.levelStartScore = this.score;
    this.levelStartTime = this.realTime;
    this.runStartTime = this.realTime;
    this.levelPrevBest = tutorial ? 0 : this.campaign.bestLevelScores[String(lv)] ?? 0;
    this.levelRuntime.setExitActive(false);
    this.resetStats();
    this.mode = 'playing';
    this.player.resetAt(plan.start.x, plan.start.z, plan.start.yaw);
    this.weapons.reset();
    this.weapons.setVisible(true);
    this.ui.setScoped(false, '—');
    this.ui.showGameplay();
    this.ui.setScore(this.score);
    this.ui.setHealth(this.player.health, PLAYER.maxHealth);
    this.ui.setDash(1, false);
    this.ui.setCombo(1, false, 0);
    this.ui.setGameplayFx(0, false, false);
    this.input.setEnabled(true);
    this.input.releaseAll();
    if (tutorial) {
      this.tutorialSteps = this.isTouch ? TUTORIAL_TOUCH : TUTORIAL_DESKTOP;
      this.tutorialStep = 0;
      this.enemies.clear();
      this.ui.setWave(1, 0, 1, false, 'TUTORIAL');
      this.ui.setObjective(false, '', 0, 0, false);
      if (!this.isTouch) this.input.enableFallbackLook();
      this.beginTutorialStep();
      if (this.isTouch && window.innerHeight > window.innerWidth) this.pause();
      return;
    }
    this.ui.setWave(lv, plan.totalEnemies, plan.totalEnemies, plan.hasBoss, 'LIVELLO');
    this.ui.setObjective(true, 'ELIMINA I NEMICI', 0, 0, false);
    this.ui.playTransition(`LIVELLO ${String(lv).padStart(2, '0')} · ${plan.theme.name}`);
    if (!this.isTouch) this.input.requestPointerLock();
    this.ui.showWaveBanner({
      eyebrow: plan.theme.name,
      title: `LIV. ${String(lv).padStart(2, '0')}`,
      sub: plan.hasBoss ? 'COLOSSO ALFA IN ARRIVO' : plan.theme.subtitle,
      kind: plan.hasBoss ? 'boss' : 'normal',
      duration: 2700,
    });
    this.audio.waveStart(plan.hasBoss);
    if (this.isTouch && window.innerHeight > window.innerWidth) this.pause();
  }

  /** Restarts the current level (same checkpoint / seed) or the Arena depending on the active mode. */
  restartCurrent(): void {
    if (this.tutorialActive) {
      this.startTutorial(this.tutorialReturn);
      return;
    }
    if (this.gameMode === 'level') {
      this.campaign = loadCampaign();
      const level = Math.max(1, this.campaign.currentLevel);
      const seed = this.campaign.levelSeed || makeLevelSeed(level, 1);
      this.startLevelRun(level, seed);
    } else {
      this.startArena();
    }
  }

  /** Called by the "Livello successivo" button after a completed level (progress already saved). */
  startNextLevel(): void {
    if (this.gameMode !== 'level') { this.startCampaign(); return; }
    this.campaign = loadCampaign();
    const lv = Math.max(1, this.campaign.currentLevel);
    const seed = this.campaign.levelSeed || makeLevelSeed(lv, 1);
    this.startLevelRun(lv, seed);
  }

  // ============================================================ interactive tutorial
  startTutorial(returnTo: 'campaign' | 'menu' = 'menu'): void {
    this.audio.unlock();
    this.audio.uiClick();
    this.tutorialReturn = returnTo;
    this.campaign = loadCampaign();
    this.startLevelRun(1, makeLevelSeed(1, 0x51f15e), { tutorial: true });
  }

  private currentTutorialStep(): TutorialStepDef {
    return this.tutorialSteps[Math.min(this.tutorialStep, this.tutorialSteps.length - 1)];
  }

  private beginTutorialStep(): void {
    const step = this.currentTutorialStep();
    const plan = this.levelPlan;
    this.tutorialMoveStart.x = this.player.x;
    this.tutorialMoveStart.z = this.player.z;
    this.tutorialLookAccum = 0;
    this.tutorialAimHold = 0;
    this.tutorialFlags = { switch: false, reload: false, dash: false, jump: false };
    this.tutorialKillBaseline = this.kills;
    this.player.health = PLAYER.maxHealth;
    this.player.invuln = 999;
    if (step.id === 'fire' && plan) {
      // Reset the view down the start corridor and place a practice target in front of the player.
      this.enemies.clear();
      this.player.x = plan.start.x; this.player.z = plan.start.z; this.player.vx = 0; this.player.vz = 0;
      this.player.yaw = plan.start.yaw; this.player.pitch = 0;
      const fx = -Math.sin(plan.start.yaw); const fz = -Math.cos(plan.start.yaw);
      this.enemies.spawn('stalker', plan.start.x + fx * 4.3, plan.start.z + fz * 4.3, {
        hpMult: 0.9, speedMult: 0.75, damageMult: 0, boss: false,
      });
      this.tutorialKillBaseline = this.kills;
    } else if (step.id !== 'fire') {
      this.enemies.clear();
    }
    if (step.id === 'switch') this.weapons.switchTo('assault');
    this.ui.showTutorialStep({ title: step.title, text: step.text, keys: step.keys, target: step.target }, this.tutorialStep, this.tutorialSteps.length);
  }

  private tutorialAction(action: 'switch' | 'reload' | 'dash' | 'jump'): void {
    if (!this.tutorialActive || this.mode !== 'playing') return;
    if (action === 'switch') this.tutorialFlags.switch = true;
    else if (action === 'reload') this.tutorialFlags.reload = true;
    else if (action === 'dash') this.tutorialFlags.dash = true;
    else this.tutorialFlags.jump = true;
  }

  private updateTutorial(dt: number, look: { dx: number; dy: number }): boolean {
    if (!this.tutorialActive) return true;
    this.player.health = PLAYER.maxHealth;
    this.player.invuln = Math.max(this.player.invuln, 1);
    const step = this.currentTutorialStep();
    let done = false;
    switch (step.id) {
      case 'move':
        done = Math.hypot(this.player.x - this.tutorialMoveStart.x, this.player.z - this.tutorialMoveStart.z) > 1.0;
        break;
      case 'look':
        this.tutorialLookAccum += Math.abs(look.dx) + Math.abs(look.dy);
        done = this.tutorialLookAccum > 0.035;
        break;
      case 'fire':
        done = this.kills > this.tutorialKillBaseline;
        break;
      case 'switch':
        done = this.tutorialFlags.switch;
        break;
      case 'aim':
        if (this.input.isAiming()) this.tutorialAimHold += dt; else this.tutorialAimHold = 0;
        done = this.tutorialAimHold >= 0.25;
        break;
      case 'reload':
        done = this.tutorialFlags.reload;
        break;
      case 'dash':
        done = this.tutorialFlags.dash;
        break;
    }
    if (!done) return true;
    this.tutorialStep++;
    if (this.tutorialStep >= this.tutorialSteps.length) {
      this.finishTutorial();
      return false;
    }
    this.audio.uiToggle(true);
    this.haptic(12);
    this.beginTutorialStep();
    return true;
  }

  /** Ends the tutorial (completed or skipped), remembers it and continues into the campaign or menu. */
  skipTutorial(): void { this.finishTutorial(); }

  private finishTutorial(): void {
    if (!this.tutorialActive) return;
    this.tutorialActive = false;
    this.ui.hideTutorial();
    if (!this.settings.tutorialDone) {
      this.settings.tutorialDone = true;
      saveSettings(this.settings);
      this.ui.syncSettings(this.settings);
    }
    this.audio.waveClear();
    const back = this.tutorialReturn;
    if (back === 'campaign') this.startCampaign();
    else this.enterMenu();
  }

  private beginWave(wave: number): void {
    this.waveNumber = wave;
    this.wavePlan = getWavePlan(wave, this.compact);
    this.spawnQueue = this.wavePlan.queue;
    this.spawnIndex = 0;
    this.spawnTimer = wave === 1 ? 0.9 : 0.65;
    this.waveState = 'combat';
    this.lastGate = -1;
    const boss = this.wavePlan.hasBoss;
    this.ui.setWave(wave, this.wavePlan.total, this.wavePlan.total, boss);
    this.ui.showWaveBanner({
      eyebrow: boss ? 'ONDATA ALFA' : 'ONDATA',
      title: String(wave).padStart(2, '0'),
      sub: this.waveSubtitle(wave, boss),
      kind: boss ? 'boss' : 'normal',
      duration: 2300,
    });
    this.audio.waveStart(boss);
    this.world.pulsePortals(boss ? 1 : 0.65);
  }

  private waveSubtitle(wave: number, boss: boolean): string {
    if (boss) return 'COLOSSO ALFA IN ARRIVO';
    if (wave === 1) return 'I SEGUGI SONO ALLE PORTE';
    if (wave === 2) return 'I CUSTODI SI SVEGLIANO';
    if (wave === 3) return 'LE CENERI SI MUOVONO';
    if (wave === 4) return 'IL COLOSSO SCENDE IN CAMPO';
    const list = ["L'ARENA NON PERDONA", 'SEMPRE PIÙ VELOCI', 'MANTIENI LA POSIZIONE', 'RESISTI, GUERRIERO', 'NESSUN POSTO SICURO'];
    return list[(wave - 1) % list.length];
  }

  pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.input.setEnabled(false);
    this.input.releasePointerLock();
    this.audio.setPaused(true);
    this.ui.showPause();
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.audio.unlock();
    this.audio.setPaused(false);
    this.ui.hidePause();
    this.ui.setPlayingActive(true);
    this.mode = 'playing';
    this.input.setEnabled(true);
    this.ifDesktopRequestLock();
  }

  private ifDesktopRequestLock(): void {
    if (!this.isTouch) this.input.requestPointerLock();
  }

  private finishRun(): void {
    this.mode = 'gameover';
    this.input.setEnabled(false);
    this.audio.setCombat(0.12);
    this.audio.setPaused(false);
    this.ui.setScoped(false, '—');
    if (this.gameMode === 'arena') {
      const prevHigh = this.records.highScore;
      const isRecord = this.score > prevHigh;
      this.records.highScore = Math.max(prevHigh, this.score);
      this.records.bestWave = Math.max(this.records.bestWave, this.waveNumber);
      this.records.totalKills += this.kills;
      this.records.runs += 1;
      saveRecords(this.records);
      const subtitle = this.waveNumber <= 2
        ? "L'arena ha reclamato un altro guerriero."
        : this.waveNumber <= 5
          ? 'La tua fiamma si è spenta troppo presto.'
          : this.waveNumber <= 9
            ? 'I Custodi ricorderanno il tuo nome.'
            : 'Leggenda incompiuta. L’arena ti attende ancora.';
      const acc = this.accuracy();
      this.ui.showGameOver({
        score: this.score,
        stageLabel: 'ONDATA',
        stageValue: this.waveNumber,
        kills: this.kills,
        crits: this.critHits,
        maxCombo: this.maxCombo,
        accuracy: acc,
        timeSeconds: this.realTime - this.runStartTime,
        badgeText: isRecord ? 'NUOVO RECORD' : null,
        subtitle,
        retryLabel: 'RICOMINCIA',
      });
    } else {
      // Campaign: the checkpoint (level start / last completed level) is already safe in localStorage.
      saveCampaign(this.campaign);
      this.ui.syncCampaign(this.campaign);
      const theme = this.levelPlan?.theme ?? getTheme(this.levelIndex);
      const levelScore = Math.max(0, this.score - this.levelStartScore);
      const subtitle = `Caduto in «${theme.name}». Il checkpoint è al sicuro: riprova il livello.`;
      this.ui.showGameOver({
        score: levelScore,
        stageLabel: 'LIVELLO',
        stageValue: this.levelIndex,
        kills: this.kills,
        crits: this.critHits,
        maxCombo: this.maxCombo,
        accuracy: this.accuracy(),
        timeSeconds: this.realTime - this.levelStartTime,
        badgeText: 'CHECKPOINT SALVATO',
        subtitle,
        retryLabel: 'RICOMINCIA LIVELLO',
      });
    }
  }

  // ============================================================ input callbacks
  private onPlayerDamaged(amount: number, sx: number, sz: number, died: boolean): void {
    this.audio.hurt();
    if (amount > 0) this.haptic([22, 26, 22], 180);
    // directional indicator relative to view
    const dx = sx - this.player.x;
    const dz = sz - this.player.z;
    if (Math.hypot(dx, dz) > 0.01) {
      const rx = Math.cos(this.player.yaw);
      const rz = -Math.sin(this.player.yaw);
      const fx = -Math.sin(this.player.yaw);
      const fz = -Math.cos(this.player.yaw);
      const rel = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
      this.ui.damageDirection(rel);
    }
    if (died) this.onPlayerDeath();
    void amount;
  }

  private onPlayerDash(): void {
    const d = this.player.dashDir;
    this.audio.dash();
    this.player.addShake(0.14);
    this.effects.dashBurst(this.player.x, this.player.y, this.player.z, d.x, d.z);
    for (let i = 0; i < 4; i++) {
      this.effects.trail(
        this.player.x + (Math.random() - 0.5) * 0.4, this.player.y + 0.5 + Math.random() * 1.0, this.player.z + (Math.random() - 0.5) * 0.4,
        -d.x * 1.5, 0.2, -d.z * 1.5, 'cyan', 0.34, 0.34, 1.1,
      );
    }
  }

  private onPlayerDeath(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'dying';
    this.deathTimer = 0;
    this.input.setEnabled(false);
    this.input.releasePointerLock();
    this.audio.gameOver();
    this.audio.setCombat(0.1);
    this.ui.clearWaveBanner();
    this.ui.setBoss(false, 0);
    this.ui.setScoped(false, '—');
    this.ui.setObjective(false, '', 0, 0, false);
  }

  private onGlobalKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'KeyM') {
      this.toggleAudio();
      return;
    }
    if (e.code === 'F3') {
      e.preventDefault();
      this.showFps = !this.showFps;
      if (!this.showFps) this.ui.setFps(0, false);
      return;
    }
    if (e.repeat) return;
    if (e.target instanceof HTMLButtonElement) return; // let native button activation handle Enter/Space
    if (this.ui.modalOpen) return; // settings / layout editor / manual handle their own keys
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (this.mode === 'menu') {
        e.preventDefault();
        this.startCampaign();
      } else if (this.mode === 'gameover') {
        e.preventDefault();
        this.restartCurrent();
      } else if (this.mode === 'levelcomplete') {
        e.preventDefault();
        this.startNextLevel();
      } else if (this.mode === 'paused') {
        e.preventDefault();
        this.resume();
      }
    } else if (e.code === 'Escape') {
      if (this.mode === 'paused') {
        e.preventDefault();
        this.resume();
      }
    }
  }

  // ============================================================ meta actions (from UI)
  toggleAudio(): void {
    this.setSetting('muted', !this.settings.muted);
    this.ui.showToast(this.settings.muted ? 'AUDIO DISATTIVATO' : 'AUDIO ATTIVATO');
    if (!this.settings.muted) {
      this.audio.uiClick();
      this.syncCombatAudio();
    }
  }

  private syncCombatAudio(): void {
    if (this.settings.muted) return;
    if (this.mode === 'playing') this.audio.setCombat(this.tutorialActive ? 0.25 : 1);
    else if (this.mode === 'dying') this.audio.setCombat(0.1);
    else if (this.mode === 'menu') this.audio.setCombat(0);
  }

  private applyLookSettings(): void {
    this.input.setLookSettings({
      sensitivityX: this.settings.sensitivityX,
      sensitivityY: this.settings.sensitivityY,
      acceleration: this.settings.acceleration,
      invertY: this.settings.invertY,
    });
  }

  /** Central settings mutation: persists, applies side effects and refreshes the UI controls. */
  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    if (this.settings[key] === value) {
      this.ui.syncSettings(this.settings);
      return;
    }
    this.settings[key] = value;
    saveSettings(this.settings);
    switch (key) {
      case 'quality':
        this.applyQualitySettings(true);
        break;
      case 'muted':
        if (!this.settings.muted) this.audio.unlock();
        this.audio.setMuted(this.settings.muted);
        this.syncCombatAudio();
        break;
      case 'masterVolume':
      case 'musicVolume':
      case 'sfxVolume':
        this.audio.setVolumes(this.settings.masterVolume, this.settings.musicVolume, this.settings.sfxVolume);
        break;
      case 'sensitivityX':
      case 'sensitivityY':
      case 'acceleration':
      case 'invertY':
        this.applyLookSettings();
        break;
      case 'showFps':
        if (!value && !this.showFps) this.ui.setFps(0, false);
        break;
      default:
        break;
    }
    this.ui.syncSettings(this.settings);
  }

  resetSettings(): void {
    const keepTutorial = this.settings.tutorialDone;
    const defaults: Settings = { ...DEFAULT_SETTINGS, tutorialDone: keepTutorial };
    (Object.keys(defaults) as Array<keyof Settings>).forEach((k) => {
      (this.settings as unknown as Record<string, unknown>)[k] = defaults[k];
    });
    saveSettings(this.settings);
    this.applyQualitySettings(true);
    this.audio.setMuted(this.settings.muted);
    this.audio.setVolumes(this.settings.masterVolume, this.settings.musicVolume, this.settings.sfxVolume);
    this.applyLookSettings();
    this.syncCombatAudio();
    this.ui.syncSettings(this.settings);
    this.ui.showToast('IMPOSTAZIONI RIPRISTINATE');
  }

  /** HUD/layout editor opened: gameplay input stays disabled and audio unlocks for UI feedback. */
  onLayoutOpen(): void {
    this.audio.unlock();
    this.audio.uiClick();
    if (this.mode === 'playing') this.pause();
    this.input.setEnabled(false);
    this.input.releasePointerLock();
  }

  onLayoutClose(): void {
    this.audio.unlock();
    this.audio.uiClick();
    this.ui.layout.apply();
  }

  uiSound(): void {
    this.audio.unlock();
    this.audio.uiToggle();
  }

  cycleQuality(): void {
    this.setSetting('quality', nextQuality(this.settings.quality));
    this.audio.unlock();
    this.audio.uiClick();
    const labels: Record<string, string> = { auto: 'AUTO', low: 'LOW', medium: 'MEDIUM', high: 'HIGH', ultra: 'ULTRA' };
    this.ui.showToast(`QUALITÀ · ${labels[this.settings.quality]}`);
  }

  setSensitivity(v: number): void {
    const c = clamp(v, 0.2, 3);
    this.setSetting('sensitivityX', c);
    this.setSetting('sensitivityY', c);
  }

  /** Haptic feedback helper (mobile only, when supported and enabled). */
  private haptic(pattern: number | number[], minIntervalMs = 0): void {
    if (!this.settings.haptics || !this.isTouch) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    const now = performance.now();
    if (minIntervalMs > 0 && now - this.lastHaptic < minIntervalMs) return;
    this.lastHaptic = now;
    try { navigator.vibrate(pattern); } catch { /* unsupported */ }
  }

  private nativeFullscreenActive(): boolean {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return !!(document.fullscreenElement || doc.webkitFullscreenElement);
  }

  isFullscreenActive(): boolean {
    return this.nativeFullscreenActive() || this.fullscreenPseudo;
  }

  private lockLandscape(): void {
    if (!this.isTouch) return;
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (orient && typeof orient.lock === 'function') {
      try {
        const res = orient.lock('landscape');
        if (res && typeof res.catch === 'function') res.catch(() => undefined);
      } catch { /* orientation lock is optional */ }
    }
  }

  private unlockOrientation(): void {
    const orient = screen.orientation as ScreenOrientation & { unlock?: () => void };
    try { orient?.unlock?.(); } catch { /* noop */ }
  }

  private syncFullscreenUi(): void {
    const native = this.nativeFullscreenActive();
    const active = native || this.fullscreenPseudo;
    this.ui.setFullscreenButtonLabels(active, active && !native);
  }

  private onFullscreenChange(): void {
    const native = this.nativeFullscreenActive();
    if (native) {
      this.fullscreenPseudo = false;
      this.lockLandscape();
    } else if (this.lastNativeFullscreen) {
      this.unlockOrientation();
    }
    this.lastNativeFullscreen = native;
    this.syncFullscreenUi();
    // The browser may report a slightly stale innerWidth right at the event; re-measure shortly after too.
    this.handleResize();
    window.setTimeout(() => this.handleResize(), 120);
  }

  private enterPseudoFullscreen(): void {
    this.fullscreenPseudo = true;
    document.body.classList.add('is-pseudo-fullscreen');
    this.syncFullscreenUi();
    window.setTimeout(() => {
      try { window.scrollTo(0, 1); } catch { /* noop */ }
      this.handleResize();
    }, 60);
    this.ui.showToast('SCHERMO INTERO · MODALITÀ IMMERSIVA');
  }

  private exitNativeFullscreen(): void {
    const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void; webkitFullscreenElement?: Element | null };
    try {
      const res = document.exitFullscreen ? document.exitFullscreen() : doc.webkitExitFullscreen ? doc.webkitExitFullscreen() : null;
      if (res && typeof (res as Promise<void>).catch === 'function') void (res as Promise<void>).catch(() => undefined);
    } catch { /* noop */ }
    window.setTimeout(() => {
      if (!this.nativeFullscreenActive()) this.onFullscreenChange();
    }, 180);
  }

  /**
   * Dedicated Fullscreen API controller with graceful pseudo-fullscreen fallback for browsers
   * that do not expose the Fullscreen API (e.g. iPhone Safari). One button toggles enter/exit.
   */
  toggleFullscreen(): void {
    this.audio.unlock();
    this.audio.uiClick();
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (this.nativeFullscreenActive()) {
      this.exitNativeFullscreen();
      return;
    }
    if (this.fullscreenPseudo) {
      this.fullscreenPseudo = false;
      document.body.classList.remove('is-pseudo-fullscreen');
      this.unlockOrientation();
      this.syncFullscreenUi();
      this.handleResize();
      this.ui.showToast('SCHERMO INTERO DISATTIVATO');
      return;
    }
    const enabled = doc.fullscreenEnabled !== false && doc.webkitFullscreenEnabled !== false;
    const req = document.documentElement.requestFullscreen
      ? document.documentElement.requestFullscreen.bind(document.documentElement)
      : el.webkitRequestFullscreen ? el.webkitRequestFullscreen.bind(el) : null;
    if (!req || !enabled) {
      this.enterPseudoFullscreen();
      return;
    }
    let result: Promise<void> | void;
    try {
      result = req({ navigationUI: 'hide' } as FullscreenOptions);
    } catch {
      try { result = req(); } catch { this.enterPseudoFullscreen(); return; }
    }
    if (result && typeof (result as Promise<void>).then === 'function') {
      (result as Promise<void>).then(() => {
        this.fullscreenPseudo = false;
        this.onFullscreenChange();
      }).catch(() => {
        this.enterPseudoFullscreen();
      });
    } else {
      // Older WebKit returns undefined: wait briefly for the vendor fullscreenchange event.
      window.setTimeout(() => {
        if (this.nativeFullscreenActive()) this.onFullscreenChange();
        else if (!this.fullscreenPseudo) this.enterPseudoFullscreen();
      }, 380);
    }
  }

  private requestMobileImmersive(): void {
    // Silent automatic fullscreen attempt when a run starts from a touch gesture.
    // Failures are expected on restricted browsers; the always-visible button handles toggle + fallback.
    if (!this.isTouch || this.isFullscreenActive()) return;
    const doc = document as Document & { webkitFullscreenEnabled?: boolean };
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    if (doc.fullscreenEnabled === false || doc.webkitFullscreenEnabled === false) return;
    const req = document.documentElement.requestFullscreen
      ? document.documentElement.requestFullscreen.bind(document.documentElement)
      : el.webkitRequestFullscreen ? el.webkitRequestFullscreen.bind(el) : null;
    if (!req) return;
    try {
      const res = req({ navigationUI: 'hide' } as FullscreenOptions);
      if (res && typeof (res as Promise<void>).catch === 'function') void (res as Promise<void>).catch(() => undefined);
    } catch { /* optional */ }
  }

  // ============================================================ combat
  private onEnemySpawn(kind: EnemyKind, x: number, z: number, boss: boolean): void {
    this.audio.spawn(x, z);
    if (this.gameMode === 'arena') this.world.pulsePortals(boss ? 0.95 : 0.25);
    if (boss) {
      this.ui.showToast(this.gameMode === 'level' ? 'COLOSSO ALFA — ABBATTILO' : 'COLOSSO ALFA IN ARENA');
    }
    void kind;
  }

  private onColossusSlam(x: number, z: number, radius: number): void {
    this.audio.slam(x, z);
    this.effects.shockwave(x, 0.16, z, 0xff6a22, radius * 0.3, radius * 1.28, 0.6);
    this.effects.shockwave(x, 0.2, z, 0xffc06a, radius * 0.15, radius * 0.95, 0.42);
    this.effects.explosion(x, 0.75, z, 'ember', 0.95, 14, 'hot');
    // ring of ground sparks
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.3;
      const px = x + Math.cos(a) * radius * 0.86;
      const pz = z + Math.sin(a) * radius * 0.86;
      _normal.set(Math.cos(a) * 0.75, 0.66, Math.sin(a) * 0.75).normalize();
      this.effects.impact(_hitPoint.set(px, 0.12, pz), _normal, 'ember', 6, 1.15, false);
    }
    const d = Math.hypot(this.player.x - x, this.player.z - z);
    const shake = clamp(1.05 - d / 21, 0.12, 0.86);
    this.player.addShake(shake);
  }

  private onFireShot(cfg: WeaponConfig, dirs: THREE.Vector3[], muzzle: THREE.Vector3): void {
    _muzzle.copy(muzzle);
    _origin.copy(this.camera.position);
    this.camera.getWorldDirection(_dir);

    if (cfg.audioName === 'assault') { this.audio.shootAssault(); this.haptic(6, 110); }
    else if (cfg.audioName === 'shotgun') { this.audio.shootShotgun(); this.haptic(18, 160); }
    else { this.audio.shootSniper(); this.haptic(30, 250); }

    const isAssault = cfg.id === 'assault';
    const isShotgun = cfg.id === 'shotgun';
    const isSniper = cfg.id === 'sniper';
    const flashColor = isAssault ? 0x35d4ff : isShotgun ? 0xff8a2c : 0xffdf9e;
    const flashScale = isAssault ? 0.66 : isShotgun ? 1.35 : 1.9;
    this.effects.muzzleFlash(_muzzle, _dir, flashColor, flashScale, isAssault ? 'cyan' : isSniper ? 'white' : 'ember');
    this.player.addRecoil(cfg.recoilPitch * (0.9 + Math.random() * 0.2), (Math.random() - 0.5) * 2 * cfg.recoilYaw);
    this.player.addShake(isAssault ? 0.035 : isShotgun ? 0.2 : 0.34);
    if (isSniper) {
      // Heavy anti-materiel shot: a quick pressure wave at the muzzle sells the power.
      this.effects.impact(_muzzle, _dir.clone().negate(), 'white', 6, 0.7, false);
    }

    let anyHit = false;
    let anyCrit = false;
    let anyKilled = false;
    this.stats.shots += dirs.length;
    for (let i = 0; i < dirs.length; i++) {
      const assist = this.isTouch && (!isShotgun || i === 0);
      const res = this.hitscan(_origin, dirs[i], cfg, _muzzle, assist, i === 0 ? 1.0 : 0.35);
      if (res.enemyHit) {
        anyHit = true;
        this.stats.hits += 1;
        if (res.crit) { anyCrit = true; this.critHits++; }
        if (res.killed) anyKilled = true;
      }
    }
    if (anyHit) {
      this.ui.hitMarker(anyKilled ? 'kill' : anyCrit ? 'crit' : 'hit');
      this.audio.hit(anyCrit);
      this.haptic(anyKilled ? [8, 18, 10] : 8, 45);
      if (anyKilled) this.audio.kill(comboMultiplier(this.comboKills));
    }
    this.enemies.flushDead();
  }

  private hitscan(
    origin: THREE.Vector3, dir: THREE.Vector3, cfg: WeaponConfig, muzzle: THREE.Vector3,
    aimAssist: boolean, tracerScale: number,
  ): { enemyHit: boolean; crit: boolean; killed: boolean } {
    let dx = dir.x;
    let dy = dir.y;
    let dz = dir.z;

    // Touch aim magnetism: gently bend center shots toward the enemy closest to the crosshair.
    if (aimAssist) {
      let bestDot = Math.cos(cfg.id === 'sniper' ? 0.045 : 0.062);
      let bx = 0, by = 0, bz = 0;
      let found = false;
      for (const e of this.enemies.enemies) {
        if (!e.active) continue;
        e.getBodyCenter(_enemyCenter);
        let tx = _enemyCenter.x - origin.x;
        let ty = _enemyCenter.y - origin.y;
        let tz = _enemyCenter.z - origin.z;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;
        const dot = tx * dx + ty * dy + tz * dz;
        if (dot > bestDot) {
          bestDot = dot; bx = tx; by = ty; bz = tz; found = true;
        }
      }
      if (found) {
        const k = cfg.id === 'sniper' ? 0.5 : 0.62;
        dx = dx * (1 - k) + bx * k;
        dy = dy * (1 - k) + by * k;
        dz = dz * (1 - k) + bz * k;
        const l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
      }
    }

    // First static obstruction (arena props / level walls & covers / floor).
    const staticHit = this.collisionWorld.raycast(origin.x, origin.y, origin.z, dx, dy, dz, cfg.range);
    const limitT = staticHit ? staticHit.t : cfg.range;

    // Every enemy intersecting the ray before the first wall — the sniper can pierce through several.
    const candidates: Array<{ e: Enemy; t: number; crit: boolean }> = [];
    for (const e of this.enemies.enemies) {
      if (!e.active) continue;
      const r = e.raycast(origin.x, origin.y, origin.z, dx, dy, dz);
      if (r && r.t > 0.05 && r.t < limitT && r.t <= cfg.range) {
        candidates.push({ e, t: r.t, crit: r.crit });
      }
    }
    candidates.sort((a, b) => a.t - b.t);
    const selected = candidates.slice(0, 1 + cfg.pierce);

    let enemyHit = false;
    let critAny = false;
    let killedAny = false;
    for (let i = 0; i < selected.length; i++) {
      const hit = selected[i];
      let dmg = cfg.damage;
      if (hit.t > cfg.falloffStart) {
        const f = clamp(1 - (hit.t - cfg.falloffStart) / Math.max(0.01, cfg.falloffEnd - cfg.falloffStart), 0, 1);
        dmg *= cfg.falloffMin + (1 - cfg.falloffMin) * f;
      }
      if (hit.crit) dmg *= cfg.critMult;
      // Pierced targets behind the first take reduced damage.
      if (i > 0) dmg *= 0.75;
      const hx = origin.x + dx * hit.t;
      const hy = origin.y + dy * hit.t;
      const hz = origin.z + dz * hit.t;
      const res = hit.e.takeDamage(dmg, hit.crit, dx, dz, hx, hy, hz);
      enemyHit = true;
      if (hit.crit) critAny = true;
      if (res.dealt > 0) {
        this.stats.damage += res.dealt;
        // Floating damage number projected from the hit point into viewport space.
        _proj.set(hx, hy, hz).project(this.camera);
        if (_proj.z < 1 && _proj.z > -1) {
          const sx = (_proj.x * 0.5 + 0.5) * window.innerWidth;
          const sy = (-_proj.y * 0.5 + 0.5) * window.innerHeight;
          if (sx > -20 && sx < window.innerWidth + 20 && sy > -20 && sy < window.innerHeight + 20) {
            this.ui.damageNumber(sx, sy, res.dealt, res.killed ? 'kill' : hit.crit ? 'crit' : 'normal');
          }
        }
      }
      if (res.killed) {
        killedAny = true;
        this.registerKill(hit.e, hit.crit, hx, hy, hz, cfg.short);
      }
    }
    if (!selected.length && staticHit) {
      const hx = origin.x + dx * staticHit.t;
      const hy = origin.y + dy * staticHit.t;
      const hz = origin.z + dz * staticHit.t;
      _normal.set(staticHit.nx, staticHit.ny, staticHit.nz).normalize();
      const pal = cfg.id === 'assault' ? 'cyan' : cfg.id === 'sniper' ? 'white' : 'ember';
      this.effects.impact(
        _hitPoint.set(hx, hy, hz), _normal, pal,
        cfg.id === 'sniper' ? 10 : cfg.id === 'shotgun' ? 4 : 6,
        cfg.id === 'sniper' ? 1.25 : 0.86,
        cfg.id === 'sniper',
      );
    }

    // Tracer runs from the muzzle through every pierced target / to the wall or max range.
    let endT = selected.length ? selected[selected.length - 1].t + 0.04 : staticHit ? staticHit.t : Math.min(cfg.range, 72);
    if (endT > cfg.range) endT = cfg.range;
    _tracerEnd.set(origin.x + dx * endT, origin.y + dy * endT, origin.z + dz * endT);
    const width = cfg.tracerWidth * tracerScale;
    const life = cfg.id === 'sniper' ? 0.13 : cfg.id === 'assault' ? 0.062 : 0.08;
    this.effects.tracer(muzzle, _tracerEnd, cfg.tracerColor, width, life);

    return { enemyHit, crit: critAny, killed: killedAny };
  }

  private registerKill(enemy: Enemy, crit: boolean, hitX: number, hitY: number, hitZ: number, weaponShort = this.weapons.currentConfig.short): void {
    this.kills++;
    this.comboKills++;
    this.comboTimer = WAVE.comboWindow;
    const mult = comboMultiplier(this.comboKills);
    this.maxCombo = Math.max(this.maxCombo, mult);
    const baseScore = ENEMIES[enemy.kind].score * (enemy.boss ? 1.6 : 1);
    const gain = killScore(baseScore, this.comboKills, crit);
    this.score += gain;
    if (enemy.boss) this.ui.showToast('COLOSSO ALFA ELIMINATO');
    this.ui.setScore(this.score, true);
    this.ui.scorePop(`+${formatScore(gain)}${mult > 1 ? `  ×${mult}` : ''}`, crit ? 'crit' : 'score');
    this.ui.addKillFeed({
      weapon: weaponShort,
      enemy: `${enemy.cfg.displayName}${enemy.boss ? ' ALFA' : ''}`,
      score: gain,
      crit,
      combo: mult,
      boss: enemy.boss,
    });
    this.haptic(enemy.boss ? [16, 30, 16, 30, 28] : [9, 18, 12], 60);

    // explosion at the enemy chest
    enemy.getCenter(_center);
    const power = enemy.kind === 'colossus' ? (enemy.boss ? 2.2 : 1.8) : enemy.kind === 'warden' ? 0.98 : 0.72;
    const debris = enemy.kind === 'colossus' ? (enemy.boss ? 30 : 24) : enemy.kind === 'warden' ? 11 : 8;
    this.effects.explosion(_center.x, _center.y, _center.z, 'ember', power, debris, 'enemy');
    this.audio.explosion(enemy.x, enemy.z, power, enemy.kind === 'colossus' ? 'large' : 'enemy');
    const nearShake = enemy.kind === 'colossus' ? (enemy.boss ? 0.72 : 0.56) : enemy.kind === 'warden' ? 0.16 : 0.11;
    const dist = Math.hypot(enemy.x - this.player.x, enemy.z - this.player.z);
    this.player.addShake(nearShake * clamp(1 - dist / 26, 0.35, 1));
    this.world.pulsePortals(enemy.kind === 'colossus' ? 0.5 : 0.12);

    // health pickup drop
    const chance = Math.min(1, enemy.cfg.healthDrop + (this.player.health < PLAYER.maxHealth * 0.5 ? 0.09 : 0));
    if (Math.random() < chance) {
      const amount = enemy.kind === 'colossus' ? 34 : 24;
      this.pickups.spawn(enemy.x, enemy.z, amount);
    }
    // clamp drop position inside arena handled by PickupSystem
    void hitX; void hitY; void hitZ;
  }

  // ============================================================ wave update
  private updateWaves(dt: number): void {
    if (this.waveState === 'combat') {
      if (this.spawnIndex < this.spawnQueue.length) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          if (this.enemies.aliveCount < this.wavePlan.maxAlive) {
            this.spawnNext();
            this.spawnTimer = this.wavePlan.spawnInterval * (0.82 + Math.random() * 0.36);
          } else {
            this.spawnTimer = 0.1;
          }
        }
      }
      if (this.spawnIndex >= this.spawnQueue.length && this.enemies.aliveCount === 0) {
        this.onWaveCleared();
      }
    } else if (this.waveState === 'cleared') {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) this.beginWave(this.waveNumber + 1);
    }
  }

  private spawnNext(): void {
    const spec = this.spawnQueue[this.spawnIndex++];
    const gates = ARENA.gates;
    let chosen = this.lastGate;
    for (let attempt = 0; attempt < 8; attempt++) {
      const idx = Math.floor(Math.random() * gates.length);
      if (idx === this.lastGate) continue;
      const g = gates[idx];
      const d = Math.hypot(g.x - this.player.x, g.z - this.player.z);
      if (d < 6 && attempt < 6) continue;
      chosen = idx;
      break;
    }
    if (chosen < 0) chosen = Math.floor(Math.random() * gates.length);
    this.lastGate = chosen;
    const g = gates[chosen];
    const a = g.angle;
    const jitter = (Math.random() - 0.5) * 1.6;
    const px = g.x * 0.985 - Math.sin(a) * jitter;
    const pz = g.z * 0.985 - Math.cos(a) * jitter;
    this.enemies.spawn(spec.kind, px, pz, {
      hpMult: this.wavePlan.hpMult,
      speedMult: this.wavePlan.speedMult,
      damageMult: this.wavePlan.damageMult,
      boss: spec.boss,
    });
  }

  private onWaveCleared(): void {
    const bonus = waveClearBonus(this.waveNumber);
    this.score += bonus;
    this.waveState = 'cleared';
    this.clearTimer = 3.0;
    this.ui.setScore(this.score, true);
    this.ui.setWave(this.waveNumber, 0, this.wavePlan.total, this.wavePlan.hasBoss, 'ONDATA');
    const before = this.player.health;
    this.player.heal(WAVE.clearHeal);
    const healed = Math.round(this.player.health - before);
    this.weapons.refillShotgun();
    this.audio.waveClear();
    this.ui.scorePop(`+${formatScore(bonus)} BONUS`, 'crit');
    if (healed > 0) this.ui.scorePop(`+${healed} INTEGRITÀ`, 'pickup');
    this.ui.showWaveBanner({
      eyebrow: 'ONDATA COMPLETATA',
      title: `+${formatScore(bonus)}`,
      sub: 'ENERGIA RIPRISTINATA · SHOTGUN CARICO',
      kind: 'clear',
      duration: 2500,
    });
    this.world.pulsePortals(0.8);
  }

  // ============================================================ procedural level mode
  /** Spawns a scheduled encounter group, relocating any member that would appear on top of the player. */
  private spawnLevelGroup(units: UnitSpawn[]): void {
    const plan = this.levelPlan;
    if (!plan) return;
    for (const u of units) {
      let x = u.x;
      let z = u.z;
      const cellOk = plan.cells[u.cell] > 0 && plan.cover[u.cell] === 0;
      const dPlayer = Math.hypot(x - this.player.x, z - this.player.z);
      const dExit = Math.hypot(x - plan.exit.x, z - plan.exit.z);
      if (!cellOk || dPlayer < 5.0 || dExit < 2.4) {
        let best: { x: number; z: number } | null = null;
        let bestD = Infinity;
        for (const cand of plan.spawnCandidates) {
          if (Math.hypot(cand.x - this.player.x, cand.z - this.player.z) < 7.5) continue;
          if (Math.hypot(cand.x - plan.exit.x, cand.z - plan.exit.z) < 2.6) continue;
          const dd = (cand.x - x) ** 2 + (cand.z - z) ** 2;
          if (dd < bestD) { bestD = dd; best = cand; }
        }
        if (best) { x = best.x; z = best.z; }
      }
      this.enemies.spawn(u.kind, x, z, {
        hpMult: plan.scaling.hpMult,
        speedMult: plan.scaling.speedMult,
        damageMult: plan.scaling.damageMult,
        boss: u.boss,
      });
    }
  }

  private updateLevel(dt: number): void {
    const plan = this.levelPlan;
    if (!plan || this.tutorialActive) return;
    this.levelGroupTimer += dt;
    if (this.levelGroupIndex < plan.spawnGroups.length) {
      const group = plan.spawnGroups[this.levelGroupIndex];
      let ready: boolean;
      if (this.levelGroupIndex === 0) ready = this.levelGroupTimer >= 0.9;
      else if (this.enemies.aliveCount === 0) ready = this.levelGroupTimer >= 0.85;
      else if (this.enemies.aliveCount <= 1) ready = this.levelGroupTimer >= 1.5;
      else ready = this.levelGroupTimer >= 8.5;
      if (ready && this.enemies.aliveCount < 7) {
        this.spawnLevelGroup(group.units);
        this.levelGroupIndex++;
        this.levelGroupTimer = 0;
      }
    }
    if (!this.levelExitActive && this.levelGroupIndex >= plan.spawnGroups.length && this.enemies.aliveCount === 0) {
      this.levelExitActive = true;
      this.levelRuntime.setExitActive(true);
      this.audio.waveClear();
      const before = this.player.health;
      this.player.heal(15);
      const healed = Math.round(this.player.health - before);
      this.weapons.refillShotgun();
      if (healed > 0) this.ui.scorePop(`+${healed} INTEGRITÀ`, 'pickup');
      this.ui.setWave(this.levelIndex, 0, plan.totalEnemies, plan.hasBoss, 'LIVELLO');
      this.ui.showWaveBanner({
        eyebrow: 'SETTORE LIBERATO',
        title: 'PORTALE',
        sub: 'RAGGIUNGI IL PUNTO DI FUGA',
        kind: 'clear',
        duration: 2600,
      });
      this.ui.showToast("PORTALE ATTIVO · RAGGIUNGI L'USCITA");
    }
    if (this.levelExitActive) {
      const d = Math.hypot(this.player.x - plan.exit.x, this.player.z - plan.exit.z);
      if (d < 1.45) this.completeLevel();
    }
  }

  private completeLevel(): void {
    if (this.mode !== 'playing') return;
    const plan = this.levelPlan;
    if (!plan) return;
    const bonus = levelClearBonus(this.levelIndex);
    this.score += bonus;
    const levelScore = this.score - this.levelStartScore;
    const prevBest = this.levelPrevBest;
    const isRecord = levelScore > prevBest;
    this.campaign.bestLevelScores[String(this.levelIndex)] = Math.max(prevBest, levelScore);
    this.campaign.totalScore = this.score;
    this.campaign.totalKills += this.kills;
    if (plan.hasBoss) this.campaign.bossesDefeated += 1;
    const nextLevel = this.levelIndex + 1;
    this.campaign.unlockedLevel = Math.max(this.campaign.unlockedLevel, nextLevel);
    this.campaign.currentLevel = nextLevel;
    this.campaign.checkpointLevel = nextLevel;
    this.campaign.levelSeed = makeLevelSeed(nextLevel, (Math.random() * 0xffffffff) >>> 0);
    saveCampaign(this.campaign);
    this.ui.syncCampaign(this.campaign);
    const nextTheme = getTheme(nextLevel);
    this.mode = 'levelcomplete';
    this.input.setEnabled(false);
    this.input.releasePointerLock();
    this.audio.setPaused(false);
    this.audio.setCombat(0.12);
    this.audio.levelComplete();
    this.haptic([18, 34, 18, 34, 40], 0);
    this.ui.clearWaveBanner();
    this.ui.setScoped(false, '—');
    this.ui.setBoss(false, 0);
    this.ui.setObjective(false, '', 0, 0, false);
    this.ui.setScore(this.score, true);
    this.effects.pickupBurst(plan.exit.x, 1.3, plan.exit.z);
    this.effects.pickupBurst(this.player.x, this.player.y + 1.1, this.player.z);
    this.ui.showLevelComplete({
      level: this.levelIndex,
      themeName: plan.theme.name,
      levelScore,
      bonus,
      totalScore: this.score,
      kills: this.kills,
      crits: this.critHits,
      maxCombo: this.maxCombo,
      accuracy: this.accuracy(),
      timeSeconds: this.realTime - this.levelStartTime,
      isRecord,
      nextLevel,
      nextThemeName: nextTheme.name,
    });
  }

  // ============================================================ main loop
  private loop = (now: number): void => {
    requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const frameDt = Math.min(0.1, Math.max(0.0005, rawDt));
    this.realTime += frameDt;

    this.updateFps(rawDt);
    this.step(this.mode === 'playing' || this.mode === 'dying' ? Math.min(0.05, frameDt) : Math.min(0.05, frameDt), frameDt);

    this.finishPass.uniforms.uTime.value = this.realTime;
    const baseAberration = 0.00075;
    this.finishPass.uniforms.uAberration.value = baseAberration + this.player.hitFlash * 0.007 + (this.player.isDashing ? 0.004 : 0);
    // On integrated/mobile GPUs dynamic shadows refresh every other frame: visually identical at 30 Hz, half the cost.
    this.frameId++;
    const shadowEvery = this.shadowInterval;
    if (shadowEvery > 1) {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = this.frameId % shadowEvery === 0;
    } else {
      this.renderer.shadowMap.autoUpdate = true;
    }
    this.composer.render();
  };

  private step(dt: number, realDt: number): void {
    if (this.mode === 'loading') {
      this.updateMenuCamera(realDt);
      this.world.update(realDt);
      this.effects.update(realDt);
      return;
    }
    if (this.mode === 'menu') {
      this.menuTime += realDt;
      this.updateMenuCamera(realDt);
      this.effects.emitBraziers(this.world.brazierPoints, realDt);
      this.world.update(realDt);
      this.effects.update(realDt);
      return;
    }
    if (this.mode === 'paused' || this.mode === 'gameover') {
      return;
    }
    if (this.mode === 'playing') {
      this.updatePlaying(dt);
      return;
    }
    if (this.mode === 'dying') {
      this.deathTimer += dt;
      this.player.update(dt, { moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0, aiming: false, allowInput: false });
      const slow = dt * 0.26;
      this.enemies.update(slow, false);
      this.projectiles.update(slow, this.player, {
        onImpact: (x, y, z, hitPlayer) => {
          this.audio.orbImpact(x, z);
          void y; void hitPlayer;
        },
      });
      this.pickups.update(slow, this.player, {
        onCollect: () => { /* no pickups while dying */ },
      });
      this.effects.emitBraziers(this.world.brazierPoints, dt);
      this.world.update(dt * 0.65);
      this.levelRuntime.update(dt * 0.65);
      this.effects.update(dt * 0.9);
      this.ui.setGameplayFx(Math.max(0.35, this.player.hitFlash), false, false);
      if (this.deathTimer >= 1.35) this.finishRun();
    }
  }

  private updatePlaying(dt: number): void {
    const ctlAim = this.input.isAiming();
    const mv = this.input.getMove();
    const look = this.input.consumeLook();
    this.audio.setListener(this.player.x, this.player.z, this.player.yaw);
    this.player.aimFov = this.weapons.currentConfig.aimFov;

    this.player.update(dt, {
      moveX: mv.x, moveZ: mv.z, lookDX: look.dx, lookDY: look.dy, aiming: ctlAim, allowInput: true,
    });

    this.weapons.update(dt, {
      firing: this.input.firing,
      aiming: ctlAim,
      canFire: this.player.alive,
      lookDX: look.dx,
      lookDY: look.dy,
      moveSpeedRatio: this.player.getSpeed() / PLAYER.speed,
      time: this.realTime,
    });
    const weaponState = this.weapons.getHudState();
    if (this.wasReloading && !weaponState.reloading) {
      this.audio.reloadDone();
      this.haptic(10);
    }
    this.wasReloading = weaponState.reloading;
    if (this.tutorialActive && !this.updateTutorial(dt, look)) return;

    // Sniper scope overlay + rangefinder (4.5x optic, 26° FOV handled by Player.aimFov).
    const scopeBlend = this.weapons.scopeBlend;
    const scoped = scopeBlend > 0.7;
    let scopeRange = '—';
    if (scoped) {
      this.camera.getWorldDirection(_dir);
      const cp = this.camera.position;
      const hit = this.collisionWorld.raycast(cp.x, cp.y, cp.z, _dir.x, _dir.y, _dir.z, WEAPONS.sniper.range);
      scopeRange = `${Math.round(hit ? hit.t : WEAPONS.sniper.range)} m`;
    }
    this.ui.setScoped(scoped, scopeRange);

    // combo window
    if (this.comboKills > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboKills = 0;
        this.comboTimer = 0;
      }
    }

    if (this.gameMode === 'level') this.updateLevel(dt);
    else this.updateWaves(dt);
    if (this.mode !== 'playing') return;
    this.enemies.update(dt, this.player.alive);

    this.projectiles.update(dt, this.player, {
      onImpact: (x, y, z) => { this.audio.orbImpact(x, z); void y; },
    });

    this.pickups.update(dt, {
      x: this.player.x, y: this.player.y, z: this.player.z,
      alive: this.player.alive, health: this.player.health, maxHealth: PLAYER.maxHealth,
    }, {
      onCollect: (x, y, z, amount) => {
        this.effects.pickupBurst(x, y, z);
        this.player.heal(amount);
        this.effects.pickupBurst(this.player.x, this.player.y + 1.1, this.player.z);
        this.ui.scorePop(`+${amount} INTEGRITÀ`, 'pickup');
      },
    });

    // low-health heartbeat
    if (this.player.alive && this.player.health / PLAYER.maxHealth <= 0.32) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.audio.heartbeat();
        this.heartbeatTimer = 0.92;
      }
    } else {
      this.heartbeatTimer = 0.2;
    }

    this.effects.emitBraziers(this.world.brazierPoints, dt);
    this.world.update(dt);
    this.levelRuntime.update(dt);
    this.effects.update(dt);

    // HUD
    if (this.tutorialActive) {
      this.ui.setWave(1, 0, 1, false, 'TUTORIAL');
      this.ui.setObjective(false, '', 0, 0, false);
    } else if (this.gameMode === 'level' && this.levelPlan) {
      const plan = this.levelPlan;
      const remaining = this.levelExitActive ? 0 : Math.max(0, plan.totalEnemies - this.kills);
      this.ui.setWave(this.levelIndex, remaining, plan.totalEnemies, plan.hasBoss, 'LIVELLO');
      this.updateObjectiveHud();
    } else {
      const remaining = (this.spawnQueue.length - this.spawnIndex) + this.enemies.aliveCount;
      this.ui.setWave(this.waveNumber, remaining, this.wavePlan.total, this.wavePlan.hasBoss, 'ONDATA');
    }
    const bossEnemy = this.tutorialActive ? undefined : this.enemies.enemies.find((e) => e.alive && e.boss);
    this.ui.setBoss(!!bossEnemy, bossEnemy ? bossEnemy.hp / bossEnemy.maxHp : 0);
    this.ui.setHealth(this.player.health, PLAYER.maxHealth);
    this.ui.setDash(this.player.dashReadyRatio, this.player.dashCooldown > 0);
    this.ui.setCombo(comboMultiplier(this.comboKills), this.comboTimer > 0 && this.comboKills > 0, this.comboTimer / WAVE.comboWindow);
    this.ui.setWeapon(weaponState);
    this.ui.setCrosshair(ctlAim, this.input.firing && this.player.alive, !this.player.alive || scoped);
    this.ui.setGameplayFx(this.player.hitFlash, this.player.isDashing, this.player.isLowHealth);
  }

  /** Updates the objective arrow/distance towards the nearest hostile or the activated exit portal. */
  private updateObjectiveHud(): void {
    const plan = this.levelPlan;
    if (!plan) return;
    const px = this.player.x; const pz = this.player.z;
    let tx = px; let tz = pz;
    if (this.levelExitActive) {
      tx = plan.exit.x; tz = plan.exit.z;
    } else {
      let best = Infinity;
      for (const e of this.enemies.enemies) {
        if (!e.alive) continue;
        const d = (e.x - px) ** 2 + (e.z - pz) ** 2;
        if (d < best) { best = d; tx = e.x; tz = e.z; }
      }
    }
    const dx = tx - px; const dz = tz - pz;
    const dist = Math.hypot(dx, dz);
    const yaw = this.player.yaw;
    const fx = -Math.sin(yaw); const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw); const rz = -Math.sin(yaw);
    const rel = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
    this.ui.setObjective(
      true,
      this.levelExitActive ? 'RAGGIUNGI IL PORTALE' : 'ELIMINA I NEMICI',
      dist, rel, this.levelExitActive,
    );
  }

  private updateFps(rawDt: number): void {
    if (rawDt <= 0 || rawDt > 0.25) return;
    this.fpsWindow += rawDt;
    this.fpsFrames++;
    if (this.fpsWindow >= 0.5) {
      const fps = this.fpsFrames / this.fpsWindow;
      this.fpsAvg = this.fpsAvg * 0.45 + fps * 0.55;
      if (this.showFps || this.settings.showFps) this.ui.setFps(this.fpsAvg, this.mode === 'playing');
      if (this.mode === 'playing' && this.settings.quality === 'auto') {
        if (this.fpsAvg < 50) this.slowTime += this.fpsWindow;
        else this.slowTime = Math.max(0, this.slowTime - this.fpsWindow * 0.5);
        if (this.slowTime >= 1.8 && this.adaptiveStep < 4) {
          this.adaptiveStep++;
          this.slowTime = 0;
          this.bloomEnabled = this.preset.bloom && this.adaptiveStep < 4;
          this.bloomPass.enabled = this.bloomEnabled;
          this.applySizing();
          this.refreshWorldShadows();
          if (this.showFps || this.settings.showFps) this.ui.setFps(this.fpsAvg, true);
        }
      }
      this.fpsWindow = 0;
      this.fpsFrames = 0;
    }
  }

  private updateMenuCamera(_dt: number): void {
    const t = this.menuTime;
    const orbit = 0.67 + Math.sin(t * 0.075) * 0.09;
    const radius = 27.6;
    const cam = this.camera;
    cam.position.set(
      Math.cos(orbit) * radius,
      8.3 + Math.sin(t * 0.17) * 0.35,
      Math.sin(orbit) * radius,
    );
    const tx = -7.6 + Math.sin(t * 0.1) * 0.6;
    const ty = 2.25 + Math.sin(t * 0.13) * 0.12;
    const tz = -3.4;
    cam.lookAt(tx, ty, tz);
    if (Math.abs(cam.fov - 52) > 0.01) {
      cam.fov = 52;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  // ============================================================ debug / automation helpers
  getDebugState(): Record<string, unknown> {
    const info = this.renderer.info;
    return {
      mode: this.mode,
      gameMode: this.gameMode,
      level: this.levelIndex,
      levelSeed: this.levelSeed,
      exitActive: this.levelExitActive,
      scene: this.world.scene.children.length,
      theme: this.levelPlan?.theme.id ?? 'arena',
      exit: this.levelPlan ? { x: this.levelPlan.exit.x, z: this.levelPlan.exit.z } : null,
      start: this.levelPlan ? { x: this.levelPlan.start.x, z: this.levelPlan.start.z } : null,
      levelTotal: this.levelPlan?.totalEnemies ?? 0,
      levelGroups: this.levelPlan?.spawnGroups.length ?? 0,
      levelGroupIndex: this.levelGroupIndex,
      levelHasBoss: this.levelPlan?.hasBoss ?? false,
      scoped: this.weapons.scopeBlend > 0.7,
      fov: this.camera.fov,
      fullscreen: this.isFullscreenActive(),
      tutorial: { active: this.tutorialActive, step: this.tutorialStep, total: this.tutorialSteps.length, id: this.tutorialActive ? this.currentTutorialStep().id : null },
      stats: { shots: this.stats.shots, hits: this.stats.hits, damage: Math.round(this.stats.damage), accuracy: this.accuracy() },
      settings: { ...this.settings },
      layout: this.ui.layout.getLayout(),
      modalOpen: this.ui.modalOpen,
      online: this.online,
      campaign: {
        currentLevel: this.campaign.currentLevel,
        checkpointLevel: this.campaign.checkpointLevel,
        unlockedLevel: this.campaign.unlockedLevel,
        levelSeed: this.campaign.levelSeed,
        totalScore: this.campaign.totalScore,
        totalKills: this.campaign.totalKills,
        bossesDefeated: this.campaign.bossesDefeated,
      },
      gpuTier: this.gpuTier,
      gpuName: this.gpuName,
      wave: this.waveNumber,
      waveState: this.waveState,
      wavePlan: { total: this.wavePlan.total, stalkers: this.wavePlan.stalkers, wardens: this.wavePlan.wardens, colossi: this.wavePlan.colossi, boss: this.wavePlan.hasBoss },
      queued: this.spawnQueue.length - this.spawnIndex,
      alive: this.enemies.aliveCount,
      score: this.score,
      kills: this.kills,
      crits: this.critHits,
      combo: this.comboKills,
      health: this.player.health,
      dash: this.player.dashReadyRatio,
      player: { x: this.player.x, y: this.player.y, z: this.player.z, yaw: this.player.yaw, pitch: this.player.pitch },
      weapon: this.weapons.getHudState(),
      fps: this.fpsAvg,
      quality: this.settings.quality,
      preset: this.presetName,
      adaptiveStep: this.adaptiveStep,
      dpr: this.renderer.getPixelRatio(),
      calls: info.render.calls,
      triangles: info.render.triangles,
      isTouch: this.isTouch,
    };
  }

  debugStart(): void { this.startRun(); }
  debugSpawn(kind: EnemyKind, x?: number, z?: number, boss = false): void {
    const px = x ?? (Math.random() - 0.5) * 10;
    const pz = z ?? -8 - Math.random() * 6;
    const mult = this.wavePlan;
    this.enemies.spawn(kind, px, pz, { hpMult: mult.hpMult, speedMult: mult.speedMult, damageMult: mult.damageMult, boss });
  }
  debugDamage(amount: number): void {
    this.player.invuln = 0;
    this.player.dashTimer = 0;
    this.player.takeDamage(amount, this.player.x, this.player.z - 2);
  }
  debugSetScore(v: number): void { this.score = v; this.ui.setScore(v, true); }
  debugKillAll(): void {
    for (const e of this.enemies.enemies) {
      if (e.alive) {
        e.takeDamage(99999, false, 0, 1, e.x, 1, e.z);
        this.registerKill(e, false, e.x, 1, e.z, this.weapons.currentConfig.short);
      }
    }
    this.enemies.flushDead();
  }
  debugLook(yaw: number, pitch: number): void { this.player.yaw = yaw; this.player.pitch = pitch; }
  debugInput(dx: number, dy: number): void { this.input.addLookPixels(dx, dy); }
  debugTeleport(x: number, z: number): void {
    this.player.x = x; this.player.z = z; this.player.vx = 0; this.player.vz = 0;
  }
  debugStartLevel(level: number): void {
    const lv = Math.max(1, Math.floor(level));
    this.campaign = loadCampaign();
    const seed = makeLevelSeed(lv, (Math.random() * 0xffffffff) >>> 0);
    this.startLevelRun(lv, seed);
  }
  debugCycleQuality(): void { this.cycleQuality(); }
}
