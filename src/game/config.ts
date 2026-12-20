export type EnemyKind = 'stalker' | 'warden' | 'colossus';
export type WeaponId = 'assault' | 'shotgun' | 'sniper';
export const WEAPON_ORDER: WeaponId[] = ['assault', 'shotgun', 'sniper'];
export type QualityMode = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type CrosshairShape = 'cross' | 'dot' | 'circle' | 'chevron';

export interface Settings {
  version: 2;
  quality: QualityMode;
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  sensitivityX: number;
  sensitivityY: number;
  /** Optional pointer acceleration curve. Off = raw linear response. */
  acceleration: boolean;
  invertY: boolean;
  crosshairShape: CrosshairShape;
  crosshairColor: string;
  crosshairSize: number;
  crosshairOpacity: number;
  hitMarkers: boolean;
  damageNumbers: boolean;
  killFeed: boolean;
  haptics: boolean;
  tutorialDone: boolean;
  showFps: boolean;
}

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  /** Short label used in compact HUD elements and on the mobile weapon switch button. */
  short: string;
  tab: string;
  modelKey: string;
  automatic: boolean;
  fireInterval: number;
  damage: number;
  pellets: number;
  spreadHip: number;
  spreadAim: number;
  spreadBloom: number;
  maxBloom: number;
  critMult: number;
  magazine: number;
  reloadTime: number;
  rechargeInterval: number;
  falloffStart: number;
  falloffEnd: number;
  falloffMin: number;
  range: number;
  recoilPitch: number;
  recoilYaw: number;
  kickBack: number;
  kickRot: number;
  tracerColor: string;
  tracerWidth: number;
  aimFov: number;
  /** Extra enemies a single bullet can pass through. */
  pierce: number;
  audioName: 'assault' | 'shotgun' | 'sniper';
}

export interface EnemyConfig {
  kind: EnemyKind;
  modelKey: string;
  displayName: string;
  hp: number;
  speed: number;
  radius: number;
  bodyY: number;
  bodyRadius: number;
  coreY: number;
  coreZ: number;
  coreRadius: number;
  damage: number;
  score: number;
  healthDrop: number;
  fireInterval: number;
}

export const COLORS = {
  cyan: 0x6fe9ff,
  cyanCss: '#6fe9ff',
  ember: 0xff7a2b,
  emberCss: '#ff8a3c',
  hot: 0xffd48a,
  hotCss: '#ffd48a',
  heal: 0x62ffc6,
  healCss: '#62ffc6',
  danger: 0xff4263,
  dangerCss: '#ff4263',
  portal: 0xff6b2e,
  portalViolet: 0x9b4dff,
} as const;

export const ARENA = {
  radius: 20.95,
  playRadius: 19.15,
  enemyRadius: 20.15,
  gateRadius: 22.25,
  eyeHeight: 1.68,
  gravity: 23.0,
  gateAnglesBlender: [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2],
  // colliders are Three.js x/z positions
  obstacles: [
    { x: 9.192, z: -9.192, r: 1.78, h: 4.8, type: 'obelisk' },
    { x: -9.192, z: -9.192, r: 1.78, h: 4.8, type: 'obelisk' },
    { x: -9.192, z: 9.192, r: 1.78, h: 4.8, type: 'obelisk' },
    { x: 9.192, z: 9.192, r: 1.78, h: 4.8, type: 'obelisk' },
    { x: 16.6, z: 0, r: 1.02, h: 1.7, type: 'brazier' },
    { x: 0, z: -16.6, r: 1.02, h: 1.7, type: 'brazier' },
    { x: -16.6, z: 0, r: 1.02, h: 1.7, type: 'brazier' },
    { x: 0, z: 16.6, r: 1.02, h: 1.7, type: 'brazier' },
  ] as ArenaCollider[],
  // Three.js x/z positions of the 4 spawn gates
  gates: [
    { x: 20.15, z: 0, angle: 0 },
    { x: 0, z: -20.15, angle: Math.PI / 2 },
    { x: -20.15, z: 0, angle: Math.PI },
    { x: 0, z: 20.15, angle: -Math.PI / 2 },
  ],
};

export interface ArenaCollider {
  x: number;
  z: number;
  r: number;
  h: number;
  type: 'obelisk' | 'brazier';
}

export const PLAYER = {
  maxHealth: 100,
  radius: 0.44,
  speed: 7.3,
  aimSpeed: 4.7,
  accel: 58,
  airAccel: 16,
  friction: 11,
  jumpSpeed: 6.9,
  dashSpeed: 25,
  dashTime: 0.16,
  dashCooldown: 1.5,
  dashInvuln: 0.26,
  hitInvuln: 0.35,
  baseFov: 74,
  aimFov: 57,
  dashFovKick: 9,
  startYaw: 0,
};

export const WEAPONS: Record<WeaponId, WeaponConfig> = {
  assault: {
    id: 'assault',
    name: 'AR-9 ASSAULT RIFLE',
    short: 'ASSAULT',
    tab: 'ASSAULT',
    modelKey: 'weapon_assault',
    automatic: true,
    fireInterval: 0.086,
    damage: 16,
    pellets: 1,
    spreadHip: 0.0018,
    spreadAim: 0.0004,
    spreadBloom: 0.0021,
    maxBloom: 0.013,
    critMult: 2.0,
    magazine: 32,
    reloadTime: 1.05,
    rechargeInterval: 0,
    falloffStart: 45,
    falloffEnd: 80,
    falloffMin: 0.7,
    range: 95,
    recoilPitch: 0.0068,
    recoilYaw: 0.004,
    kickBack: 0.05,
    kickRot: 0.032,
    tracerColor: '#79efff',
    tracerWidth: 0.028,
    aimFov: 56,
    pierce: 0,
    audioName: 'assault',
  },
  shotgun: {
    id: 'shotgun',
    name: 'SG-12 SHOTGUN',
    short: 'SHOTGUN',
    tab: 'SHOTGUN',
    modelKey: 'weapon_shotgun',
    automatic: true,
    fireInterval: 0.6,
    damage: 13,
    pellets: 8,
    spreadHip: 0.068,
    spreadAim: 0.048,
    spreadBloom: 0.012,
    maxBloom: 0.028,
    critMult: 1.7,
    magazine: 6,
    reloadTime: 0,
    rechargeInterval: 2.85,
    falloffStart: 8,
    falloffEnd: 28,
    falloffMin: 0.38,
    range: 46,
    recoilPitch: 0.054,
    recoilYaw: 0.016,
    kickBack: 0.15,
    kickRot: 0.1,
    tracerColor: '#ffb55c',
    tracerWidth: 0.02,
    aimFov: 66,
    pierce: 0,
    audioName: 'shotgun',
  },
  sniper: {
    id: 'sniper',
    name: 'SR-7 SNIPER RIFLE',
    short: 'SNIPER',
    tab: 'SNIPER',
    modelKey: 'weapon_sniper',
    automatic: true,
    fireInterval: 1.05,
    damage: 115,
    pellets: 1,
    spreadHip: 0.04,
    spreadAim: 0.00015,
    spreadBloom: 0.012,
    maxBloom: 0.022,
    critMult: 2.5,
    magazine: 5,
    reloadTime: 1.6,
    rechargeInterval: 0,
    falloffStart: 90,
    falloffEnd: 140,
    falloffMin: 0.75,
    range: 140,
    recoilPitch: 0.085,
    recoilYaw: 0.02,
    kickBack: 0.24,
    kickRot: 0.095,
    tracerColor: '#ffe0a0',
    tracerWidth: 0.06,
    aimFov: 26,
    pierce: 1,
    audioName: 'sniper',
  },
};

export const ENEMIES: Record<EnemyKind, EnemyConfig> = {
  stalker: {
    kind: 'stalker',
    modelKey: 'enemy_stalker',
    displayName: 'SEGUGIO',
    hp: 46,
    speed: 5.55,
    radius: 0.68,
    bodyY: 0.98,
    bodyRadius: 0.88,
    coreY: 1.24,
    coreZ: 1.08,
    coreRadius: 0.34,
    damage: 11,
    score: 100,
    healthDrop: 0.1,
    fireInterval: 0,
  },
  warden: {
    kind: 'warden',
    modelKey: 'enemy_warden',
    displayName: 'CUSTODE',
    hp: 92,
    speed: 4.15,
    radius: 0.78,
    bodyY: 2.32,
    bodyRadius: 0.98,
    coreY: 2.58,
    coreZ: 0.86,
    coreRadius: 0.4,
    damage: 12,
    score: 220,
    healthDrop: 0.2,
    fireInterval: 2.25,
  },
  colossus: {
    kind: 'colossus',
    modelKey: 'enemy_colossus',
    displayName: 'COLOSSO',
    hp: 560,
    speed: 2.35,
    radius: 1.22,
    bodyY: 2.02,
    bodyRadius: 1.46,
    coreY: 2.34,
    coreZ: 0.98,
    coreRadius: 0.54,
    damage: 27,
    score: 900,
    healthDrop: 1,
    fireInterval: 0,
  },
};

export const WAVE = {
  intermissionFirst: 2.4,
  intermissionNext: 3.4,
  comboWindow: 3.4,
  pickupRadius: 1.35,
  pickupMagnet: 4.8,
  pickupLifetime: 16,
  clearHeal: 12,
  maxPixelRatioDesktop: 1.75,
  maxPixelRatioMobile: 1.4,
};

export const STORAGE_KEYS = {
  settings: 'cinderfall.settings.v2',
  records: 'cinderfall.records.v1',
  campaign: 'cinderfall.campaign.v1',
  layout: 'cinderfall.layout.v1',
  /** Legacy settings key migrated automatically on first load. */
  legacySettings: 'cinderfall.settings.v1',
};

export const DEFAULT_SETTINGS: Settings = {
  version: 2,
  quality: 'auto',
  muted: false,
  masterVolume: 1,
  musicVolume: 1,
  sfxVolume: 1,
  sensitivityX: 1,
  sensitivityY: 1,
  acceleration: false,
  invertY: false,
  crosshairShape: 'cross',
  crosshairColor: '#f0f9ff',
  crosshairSize: 1,
  crosshairOpacity: 1,
  hitMarkers: true,
  damageNumbers: true,
  killFeed: true,
  haptics: true,
  tutorialDone: false,
  showFps: false,
};

export interface Records {
  highScore: number;
  bestWave: number;
  totalKills: number;
  runs: number;
}

export interface CampaignProgress {
  version: 1;
  /** Highest level reached (next level to play after the last completed one). */
  currentLevel: number;
  /** Level whose layout is described by levelSeed (the checkpoint to resume). */
  checkpointLevel: number;
  levelSeed: number;
  unlockedLevel: number;
  totalScore: number;
  totalKills: number;
  bossesDefeated: number;
  /** Best score achieved in each level, keyed by level number. */
  bestLevelScores: Record<string, number>;
  updatedAt: number;
}
