export type ThemeId = 'ember' | 'frost' | 'verdant' | 'void';
export type GlowPalette = 'ember' | 'cyan' | 'heal' | 'violet';

export type RGB = [number, number, number];

export interface ThemeDef {
  index: number;
  id: ThemeId;
  name: string;
  subtitle: string;
  tagline: string;
  accentHex: string;
  accentCss: string;
  portalHex: string;
  glowPalette: GlowPalette;
  /** Base colors (sRGB hex) for the runtime materials applied to the Blender level kit. */
  kit: {
    floor: string;
    wall: string;
    cover: string;
    metal: string;
    accent: string;
    cyan: string;
    portal: string;
  };
  sky: {
    top: RGB;
    mid: RGB;
    hor: RGB;
    glowA: RGB;
    glowB: RGB;
    glowC: RGB;
    cool: RGB;
    nebA: RGB;
    nebB: RGB;
    nebC: RGB;
    auroraA: RGB;
    auroraB: RGB;
    abyssA: RGB;
    abyssB: RGB;
    heat: RGB;
    nebulaStrength: number;
    auroraStrength: number;
  };
  fog: { color: number; density: number };
  lights: {
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    key: number;
    keyIntensity: number;
    fill: number;
    fillIntensity: number;
    rim: number;
    rimIntensity: number;
  };
  planet: { colA: number; colB: number; colC: number; atmo: number; ringA: number; ringB: number };
  motes: number;
}

export const THEMES: ThemeDef[] = [
  {
    index: 0,
    id: 'ember',
    name: "FONDERIA D'OSSIDIANA",
    subtitle: 'DOVE IL MAGMA SCENDE DAL CIELO',
    tagline: 'Pietra vulcanica, metallo bronzeo e bracieri sempre accesi.',
    accentHex: '#ff8a3c',
    accentCss: '#ff9a4d',
    portalHex: '#ff8a3c',
    glowPalette: 'ember',
    kit: {
      floor: '#9a7d6c',
      wall: '#5c5560',
      cover: '#4a4654',
      metal: '#7b6a5e',
      accent: '#ff8a3c',
      cyan: '#63e6ff',
      portal: '#ff8a3c',
    },
    sky: {
      top: [0.004, 0.008, 0.026],
      mid: [0.017, 0.04, 0.1],
      hor: [0.058, 0.072, 0.155],
      glowA: [1.0, 0.22, 0.04],
      glowB: [1.0, 0.36, 0.1],
      glowC: [1.0, 0.62, 0.28],
      cool: [0.04, 0.26, 0.5],
      nebA: [0.11, 0.09, 0.38],
      nebB: [0.55, 0.14, 0.4],
      nebC: [0.04, 0.38, 0.48],
      auroraA: [0.06, 0.62, 0.55],
      auroraB: [0.32, 0.16, 0.72],
      abyssA: [0.026, 0.04, 0.082],
      abyssB: [0.011, 0.018, 0.045],
      heat: [1.0, 0.27, 0.07],
      nebulaStrength: 1.0,
      auroraStrength: 1.0,
    },
    fog: { color: 0x091120, density: 0.0042 },
    lights: {
      hemiSky: 0x7ea4ff, hemiGround: 0x2a1510, hemiIntensity: 0.62,
      key: 0xffd2ab, keyIntensity: 2.45,
      fill: 0x5d8cff, fillIntensity: 0.8,
      rim: 0xff6a2c, rimIntensity: 0.62,
    },
    planet: { colA: 0x262b5c, colB: 0x7f5a8f, colC: 0xffb37a, atmo: 0x5ec8ff, ringA: 0x5b6cb8, ringB: 0xffc590 },
    motes: 0xffa060,
  },
  {
    index: 1,
    id: 'frost',
    name: 'CRIPTA GLACIALE',
    subtitle: 'IL GELO CONSERVA ANTICHE COLONNE',
    tagline: 'Ghiaccio azzurro, luce lunare e cristalli di brina.',
    accentHex: '#7fe9ff',
    accentCss: '#93efff',
    portalHex: '#7fe9ff',
    glowPalette: 'cyan',
    kit: {
      floor: '#7f9bb0',
      wall: '#486079',
      cover: '#3f5a72',
      metal: '#8fb4cc',
      accent: '#7fe9ff',
      cyan: '#d7f8ff',
      portal: '#7fe9ff',
    },
    sky: {
      top: [0.006, 0.016, 0.05],
      mid: [0.022, 0.07, 0.15],
      hor: [0.17, 0.32, 0.48],
      glowA: [0.45, 0.75, 1.0],
      glowB: [0.65, 0.88, 1.0],
      glowC: [0.9, 0.98, 1.0],
      cool: [0.28, 0.5, 0.95],
      nebA: [0.03, 0.13, 0.34],
      nebB: [0.1, 0.38, 0.56],
      nebC: [0.32, 0.28, 0.62],
      auroraA: [0.16, 0.85, 0.85],
      auroraB: [0.35, 0.42, 0.95],
      abyssA: [0.02, 0.06, 0.11],
      abyssB: [0.008, 0.025, 0.05],
      heat: [0.35, 0.68, 1.0],
      nebulaStrength: 0.9,
      auroraStrength: 1.15,
    },
    fog: { color: 0x0a1a2c, density: 0.0048 },
    lights: {
      hemiSky: 0xa8dcff, hemiGround: 0x122436, hemiIntensity: 0.72,
      key: 0xe4f4ff, keyIntensity: 2.4,
      fill: 0x4b86ff, fillIntensity: 0.85,
      rim: 0x64d6ff, rimIntensity: 0.8,
    },
    planet: { colA: 0x1d3560, colB: 0x4f91c4, colC: 0xd9f3ff, atmo: 0x7fdcff, ringA: 0x4c7fae, ringB: 0xd8f4ff },
    motes: 0xbfe8ff,
  },
  {
    index: 2,
    id: 'verdant',
    name: 'ROVINE DI GIADA',
    subtitle: 'LA GIUNGLA DIVORA OGNI IMPERO',
    tagline: 'Pietra muschiosa, oro antico e bagliori di giada.',
    accentHex: '#8dff9e',
    accentCss: '#a2ffb0',
    portalHex: '#7dffd0',
    glowPalette: 'heal',
    kit: {
      floor: '#87937a',
      wall: '#465a4c',
      cover: '#3e5548',
      metal: '#8f916a',
      accent: '#8dff9e',
      cyan: '#ffe08a',
      portal: '#7dffd0',
    },
    sky: {
      top: [0.008, 0.03, 0.038],
      mid: [0.028, 0.095, 0.09],
      hor: [0.22, 0.29, 0.15],
      glowA: [1.0, 0.55, 0.18],
      glowB: [1.0, 0.72, 0.3],
      glowC: [1.0, 0.9, 0.62],
      cool: [0.1, 0.4, 0.3],
      nebA: [0.04, 0.18, 0.15],
      nebB: [0.24, 0.32, 0.12],
      nebC: [0.5, 0.3, 0.12],
      auroraA: [0.14, 0.7, 0.42],
      auroraB: [0.62, 0.86, 0.3],
      abyssA: [0.02, 0.065, 0.05],
      abyssB: [0.008, 0.025, 0.022],
      heat: [0.5, 0.7, 0.24],
      nebulaStrength: 0.85,
      auroraStrength: 0.9,
    },
    fog: { color: 0x0a1c18, density: 0.0046 },
    lights: {
      hemiSky: 0xbfe0b0, hemiGround: 0x1a2412, hemiIntensity: 0.68,
      key: 0xffe3b0, keyIntensity: 2.5,
      fill: 0x4f9c84, fillIntensity: 0.78,
      rim: 0xa8ff9c, rimIntensity: 0.65,
    },
    planet: { colA: 0x1f4038, colB: 0x5c8a5e, colC: 0xe9d79b, atmo: 0x8ef0b0, ringA: 0x6c8f76, ringB: 0xf4dc9e },
    motes: 0xcbf7b0,
  },
  {
    index: 3,
    id: 'void',
    name: 'CITTADELLA DEL VUOTO',
    subtitle: 'DOVE LE STELLE SI SPENGONO',
    tagline: 'Ossidiana viola, neon magenta e gravità sospesa.',
    accentHex: '#c690ff',
    accentCss: '#d4a6ff',
    portalHex: '#ff6bdc',
    glowPalette: 'violet',
    kit: {
      floor: '#6e6c8f',
      wall: '#3c3a61',
      cover: '#343257',
      metal: '#7c73b0',
      accent: '#c690ff',
      cyan: '#6ff2ff',
      portal: '#ff6bdc',
    },
    sky: {
      top: [0.012, 0.005, 0.04],
      mid: [0.05, 0.02, 0.13],
      hor: [0.2, 0.08, 0.32],
      glowA: [1.0, 0.24, 0.55],
      glowB: [0.85, 0.38, 1.0],
      glowC: [1.0, 0.75, 1.0],
      cool: [0.2, 0.42, 1.0],
      nebA: [0.17, 0.07, 0.4],
      nebB: [0.58, 0.16, 0.55],
      nebC: [0.12, 0.55, 0.75],
      auroraA: [0.55, 0.25, 1.0],
      auroraB: [0.95, 0.25, 0.65],
      abyssA: [0.04, 0.025, 0.09],
      abyssB: [0.015, 0.008, 0.035],
      heat: [0.8, 0.25, 0.95],
      nebulaStrength: 1.1,
      auroraStrength: 1.25,
    },
    fog: { color: 0x0e0a22, density: 0.0048 },
    lights: {
      hemiSky: 0x9d8cff, hemiGround: 0x1b102a, hemiIntensity: 0.72,
      key: 0xe0d2ff, keyIntensity: 2.4,
      fill: 0x7a5cff, fillIntensity: 0.95,
      rim: 0xff5ad0, rimIntensity: 0.82,
    },
    planet: { colA: 0x2c1d5c, colB: 0x7a3f9e, colC: 0xffb0e6, atmo: 0xb78cff, ringA: 0x5a3fa8, ringB: 0xff8ad8 },
    motes: 0xe0b8ff,
  },
];

export function getTheme(level: number): ThemeDef {
  return THEMES[(Math.max(1, Math.floor(level)) - 1) % THEMES.length];
}
