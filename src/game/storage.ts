import { DEFAULT_SETTINGS, STORAGE_KEYS } from './config';
import type { CampaignProgress, QualityMode, Records, Settings } from './config';

const QUALITY_MODES: QualityMode[] = ['auto', 'high', 'medium', 'low'];
const EMPTY_RECORDS: Records = { highScore: 0, bestWave: 0, totalKills: 0, runs: 0 };

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadSettings(storage: Storage | null = safeStorage()): Settings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(STORAGE_KEYS.settings);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      quality: QUALITY_MODES.includes(parsed.quality as QualityMode) ? (parsed.quality as QualityMode) : 'auto',
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
      sensitivity: typeof parsed.sensitivity === 'number' && Number.isFinite(parsed.sensitivity)
        ? Math.max(0.4, Math.min(2, parsed.sensitivity))
        : 1,
    };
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
