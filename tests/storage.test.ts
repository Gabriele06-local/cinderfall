import { describe, expect, it } from 'vitest';
import {
  EMPTY_RECORDS_DATA, createEmptyCampaign, loadCampaign, loadRecords, loadSettings, nextQuality,
  resetCampaign, saveCampaign, saveRecords, saveSettings,
} from '../src/game/storage';
import { DEFAULT_SETTINGS, STORAGE_KEYS, WEAPONS, WEAPON_ORDER } from '../src/game/config';
import { levelClearBonus, waveClearBonus } from '../src/game/balance';
import { getTheme } from '../src/game/level/themes';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  };
}

describe('settings persistence', () => {
  it('falls back to defaults with no stored data', () => {
    const s = memoryStorage();
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
    expect(loadRecords(s)).toEqual(EMPTY_RECORDS_DATA);
  });

  it('roundtrips settings and clamps sensitivity', () => {
    const s = memoryStorage();
    saveSettings({ quality: 'medium', muted: true, sensitivity: 5 }, s);
    expect(loadSettings(s)).toEqual({ quality: 'medium', muted: true, sensitivity: 2 });
  });

  it('sanitizes corrupted stored payloads', () => {
    const s = memoryStorage();
    s.setItem(STORAGE_KEYS.settings, '{not-json');
    s.setItem(STORAGE_KEYS.records, JSON.stringify({ highScore: -4, bestWave: 'x', totalKills: 12.9 }));
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
    expect(loadRecords(s)).toEqual({ highScore: 0, bestWave: 0, totalKills: 12, runs: 0 });
  });

  it('roundtrips records', () => {
    const s = memoryStorage();
    saveRecords({ highScore: 12345, bestWave: 7, totalKills: 88, runs: 4 }, s);
    expect(loadRecords(s)).toEqual({ highScore: 12345, bestWave: 7, totalKills: 88, runs: 4 });
  });

  it('cycles through quality modes', () => {
    expect(nextQuality('auto')).toBe('high');
    expect(nextQuality('high')).toBe('medium');
    expect(nextQuality('medium')).toBe('low');
    expect(nextQuality('low')).toBe('auto');
  });
});

describe('campaign persistence', () => {
  it('returns a fresh empty campaign when nothing is stored', () => {
    const s = memoryStorage();
    const c = loadCampaign(s);
    expect(c).toEqual(createEmptyCampaign());
    expect(c.currentLevel).toBe(1);
    expect(c.levelSeed).toBe(0);
  });

  it('roundtrips checkpoint progress and stamps updatedAt', () => {
    const s = memoryStorage();
    const c = createEmptyCampaign();
    c.currentLevel = 5;
    c.checkpointLevel = 5;
    c.levelSeed = 0xdeadbeef;
    c.unlockedLevel = 5;
    c.totalScore = 12345;
    c.totalKills = 99;
    c.bossesDefeated = 1;
    c.bestLevelScores = { '4': 3210, '5': 900 };
    expect(saveCampaign(c, s)).toBe(true);
    expect(c.updatedAt).toBeGreaterThan(0);
    const loaded = loadCampaign(s);
    expect(loaded.currentLevel).toBe(5);
    expect(loaded.checkpointLevel).toBe(5);
    expect(loaded.levelSeed).toBe(0xdeadbeef);
    expect(loaded.unlockedLevel).toBe(5);
    expect(loaded.totalScore).toBe(12345);
    expect(loaded.totalKills).toBe(99);
    expect(loaded.bossesDefeated).toBe(1);
    expect(loaded.bestLevelScores).toEqual({ '4': 3210, '5': 900 });
  });

  it('sanitizes corrupted and inconsistent campaign payloads', () => {
    const s = memoryStorage();
    s.setItem(STORAGE_KEYS.campaign, '{broken');
    expect(loadCampaign(s)).toEqual(createEmptyCampaign());
    s.setItem(STORAGE_KEYS.campaign, JSON.stringify({
      currentLevel: -3, checkpointLevel: 999, unlockedLevel: 3, levelSeed: -7,
      totalScore: 'x', totalKills: 4.9, bossesDefeated: -2,
      bestLevelScores: { '2': 100.7, bad: 55, '3': -1 },
    }));
    const loaded = loadCampaign(s);
    expect(loaded.currentLevel).toBe(3);
    expect(loaded.unlockedLevel).toBe(3);
    expect(loaded.checkpointLevel).toBe(3);
    expect(loaded.levelSeed).toBe(0);
    expect(loaded.totalScore).toBe(0);
    expect(loaded.totalKills).toBe(4);
    expect(loaded.bossesDefeated).toBe(0);
    expect(loaded.bestLevelScores).toEqual({ '2': 100 });
  });

  it('resets campaign to an empty checkpoint', () => {
    const s = memoryStorage();
    const c = createEmptyCampaign();
    c.currentLevel = 9;
    c.levelSeed = 42;
    saveCampaign(c, s);
    const fresh = resetCampaign(s);
    expect(fresh.currentLevel).toBe(1);
    expect(fresh.levelSeed).toBe(0);
    expect(loadCampaign(s).currentLevel).toBe(1);
  });
});

describe('weapon roster & level rules', () => {
  it('exposes three unlocked weapons with distinct mechanics', () => {
    expect(WEAPON_ORDER).toEqual(['assault', 'shotgun', 'sniper']);
    const { assault, shotgun, sniper } = WEAPONS;
    expect(assault.magazine).toBe(32);
    expect(assault.automatic).toBe(true);
    expect(assault.reloadTime).toBeGreaterThan(0);
    expect(shotgun.pellets).toBe(8);
    expect(shotgun.magazine).toBe(6);
    expect(shotgun.rechargeInterval).toBeGreaterThan(0);
    expect(sniper.pierce).toBeGreaterThanOrEqual(1);
    expect(sniper.aimFov).toBe(26);
    expect(sniper.magazine).toBe(5);
    expect(sniper.fireInterval).toBeCloseTo(1.05, 2);
    expect(sniper.critMult).toBeGreaterThan(assault.critMult);
    expect(new Set(WEAPON_ORDER.map((id) => WEAPONS[id].damage)).size).toBe(3);
    for (const id of WEAPON_ORDER) {
      expect(WEAPONS[id].id).toBe(id);
      expect(WEAPONS[id].name.length).toBeGreaterThan(0);
    }
  });

  it('cycles the four themes and awards boss levels every fourth level', () => {
    expect(getTheme(1).id).toBe('ember');
    expect(getTheme(2).id).toBe('frost');
    expect(getTheme(3).id).toBe('verdant');
    expect(getTheme(4).id).toBe('void');
    expect(getTheme(5).id).toBe('ember');
    expect(levelClearBonus(4)).toBe(1200);
    expect(levelClearBonus(3)).toBeGreaterThan(waveClearBonus(1));
  });
});
