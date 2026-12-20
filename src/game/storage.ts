import { DEFAULT_SETTINGS, STORAGE_KEYS } from './config';
import type { CampaignProgress, CrosshairShape, QualityMode, Records, Settings } from './config';
import { createLayout, sanitizeLayout } from './layout';
import type { LayoutConfig } from './layout';

const QUALITY_MODES: QualityMode[] = ['auto', 'low', 'medium', 'high', 'ultra'];
const CROSSHAIR_SHAPES: CrosshairShape[] = ['cross', 'dot', 'circle', 'chevron'];
const EMPTY_RECORDS: Records = { highScore: 0, bestWave: 0, totalKills: 0, runs: 0 };

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const clampNum = (v: unknown, lo: number, hi: number, fb: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb;

const bool = (v: unknown, fb: boolean): boolean => (typeof v === 'boolean' ? v : fb);

function sanitizeColor(v: unknown, fb: string): string {
  if (typeof v !== 'string') return fb;
  const s = v.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return fb;
}

export function sanitizeSettings(parsed: Partial<Settings> & { sensitivity?: number }, base: Settings = DEFAULT_SETTINGS): Settings {
  const legacySens = clampNum(parsed.sensitivity, 0.2, 3, base.sensitivityX);
  return {
    version: 2,
    quality: QUALITY_MODES.includes(parsed.quality as QualityMode) ? (parsed.quality as QualityMode) : base.quality,
    muted: bool(parsed.muted, base.muted),
    masterVolume: clampNum(parsed.masterVolume, 0, 1, base.masterVolume),
    musicVolume: clampNum(parsed.musicVolume, 0, 1, base.musicVolume),
    sfxVolume: clampNum(parsed.sfxVolume, 0, 1, base.sfxVolume),
    sensitivityX: clampNum(parsed.sensitivityX, 0.2, 3, legacySens),
    sensitivityY: clampNum(parsed.sensitivityY, 0.2, 3, parsed.sensitivityX !== undefined ? clampNum(parsed.sensitivityX, 0.2, 3, legacySens) : legacySens),
    acceleration: bool(parsed.acceleration, base.acceleration),
    invertY: bool(parsed.invertY, base.invertY),
    crosshairShape: CROSSHAIR_SHAPES.includes(parsed.crosshairShape as CrosshairShape) ? (parsed.crosshairShape as CrosshairShape) : base.crosshairShape,
    crosshairColor: sanitizeColor(parsed.crosshairColor, base.crosshairColor),
    crosshairSize: clampNum(parsed.crosshairSize, 0.6, 1.8, base.crosshairSize),
    crosshairOpacity: clampNum(parsed.crosshairOpacity, 0.25, 1, base.crosshairOpacity),
    hitMarkers: bool(parsed.hitMarkers, base.hitMarkers),
    damageNumbers: bool(parsed.damageNumbers, base.damageNumbers),
    killFeed: bool(parsed.killFeed, base.killFeed),
    haptics: bool(parsed.haptics, base.haptics),
    tutorialDone: bool(parsed.tutorialDone, base.tutorialDone),
    showFps: bool(parsed.showFps, base.showFps),
  };
}

export function loadSettings(storage: Storage | null = safeStorage()): Settings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(STORAGE_KEYS.settings);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings>;
      return sanitizeSettings(parsed);
    }
    // Migrate legacy v1 settings (quality/muted/sensitivity).
    const legacy = storage.getItem(STORAGE_KEYS.legacySettings);
    if (legacy) {
      const old = JSON.parse(legacy) as Partial<Settings> & { sensitivity?: number };
      const migrated = sanitizeSettings({
        quality: old.quality,
        muted: old.muted,
        sensitivity: old.sensitivity,
      }, DEFAULT_SETTINGS);
      saveSettings(migrated, storage);
      return migrated;
    }
    return { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings, storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch {
    /* storage can be unavailable in private mode */
  }
}

export function loadRecords(storage: Storage | null = safeStorage()): Records {
  if (!storage) return { ...EMPTY_RECORDS };
  try {
    const raw = storage.getItem(STORAGE_KEYS.records);
    if (!raw) return { ...EMPTY_RECORDS };
    const p = JSON.parse(raw) as Partial<Records>;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
    return {
      highScore: num(p.highScore),
      bestWave: num(p.bestWave),
      totalKills: num(p.totalKills),
      runs: num(p.runs),
    };
  } catch {
    return { ...EMPTY_RECORDS };
  }
}

export function saveRecords(records: Records, storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.records, JSON.stringify(records));
  } catch {
    /* ignore */
  }
}

export function nextQuality(mode: QualityMode): QualityMode {
  const idx = QUALITY_MODES.indexOf(mode);
  return QUALITY_MODES[(idx + 1) % QUALITY_MODES.length];
}

export const QUALITY_CYCLE = QUALITY_MODES;
export const EMPTY_RECORDS_DATA = EMPTY_RECORDS;

// ------------------------------------------------------------ touch layout persistence
export function loadLayout(storage: Storage | null = safeStorage()): LayoutConfig {
  if (!storage) return createLayout('default');
  try {
    const raw = storage.getItem(STORAGE_KEYS.layout);
    if (!raw) return createLayout('default');
    return sanitizeLayout(JSON.parse(raw));
  } catch {
    return createLayout('default');
  }
}

export function saveLayout(layout: LayoutConfig, storage: Storage | null = safeStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEYS.layout, JSON.stringify(layout));
    return true;
  } catch {
    return false;
  }
}

export function resetStoredLayout(storage: Storage | null = safeStorage()): LayoutConfig {
  const fresh = createLayout('default');
  saveLayout(fresh, storage);
  return fresh;
}

// ------------------------------------------------------------ campaign persistence
export function createEmptyCampaign(): CampaignProgress {
  return {
    version: 1,
    currentLevel: 1,
    checkpointLevel: 1,
    levelSeed: 0,
    unlockedLevel: 1,
    totalScore: 0,
    totalKills: 0,
    bossesDefeated: 0,
    bestLevelScores: {},
    updatedAt: 0,
  };
}

function sanitizeSeed(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) >>> 0 : fallback;
}

function sanitizeLevel(v: unknown, fallback = 1): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.min(9999, Math.floor(v))) : fallback;
}

export function loadCampaign(storage: Storage | null = safeStorage()): CampaignProgress {
  const base = createEmptyCampaign();
  if (!storage) return base;
  try {
    const raw = storage.getItem(STORAGE_KEYS.campaign);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<CampaignProgress>;
    const currentLevel = sanitizeLevel(p.currentLevel, 1);
    const unlockedLevel = Math.max(currentLevel, sanitizeLevel(p.unlockedLevel, currentLevel));
    const checkpointLevel = Math.min(unlockedLevel, sanitizeLevel(p.checkpointLevel, currentLevel));
    const seed = sanitizeSeed(p.levelSeed, 0);
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
    const best: Record<string, number> = {};
    if (p.bestLevelScores && typeof p.bestLevelScores === 'object') {
      for (const [k, v] of Object.entries(p.bestLevelScores)) {
        if (/^\d+$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) best[k] = Math.floor(v);
      }
    }
    return {
      version: 1,
      currentLevel: checkpointLevel,
      checkpointLevel,
      levelSeed: seed,
      unlockedLevel,
      totalScore: num(p.totalScore),
      totalKills: num(p.totalKills),
      bossesDefeated: num(p.bossesDefeated),
      bestLevelScores: best,
      updatedAt: num(p.updatedAt),
    };
  } catch {
    return base;
  }
}

export function saveCampaign(progress: CampaignProgress, storage: Storage | null = safeStorage()): boolean {
  if (!storage) return false;
  try {
    progress.updatedAt = Date.now();
    storage.setItem(STORAGE_KEYS.campaign, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function resetCampaign(storage: Storage | null = safeStorage()): CampaignProgress {
  const fresh = createEmptyCampaign();
  saveCampaign(fresh, storage);
  return fresh;
}
