import { describe, expect, it } from 'vitest';
import {
  EMPTY_RECORDS_DATA, createEmptyCampaign, loadCampaign, loadLayout, loadRecords, loadSettings, nextQuality,
  resetCampaign, resetStoredLayout, saveCampaign, saveLayout, saveRecords, saveSettings,
} from '../src/game/storage';
import { DEFAULT_SETTINGS, STORAGE_KEYS, WEAPONS, WEAPON_ORDER } from '../src/game/config';
import { levelClearBonus, waveClearBonus } from '../src/game/balance';
import { getTheme } from '../src/game/level/themes';
import {
  CONTROL_GEOMETRY, LAYOUT_PRESETS, TOUCH_CONTROL_IDS, applyPreset, controlSize, createLayout, sanitizeLayout,
} from '../src/game/layout';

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

  it('roundtrips settings and clamps every numeric field', () => {
    const s = memoryStorage();
    const custom = {
      ...DEFAULT_SETTINGS,
      quality: 'ultra' as const,
      muted: true,
      masterVolume: 0.6,
      musicVolume: 0.4,
      sfxVolume: 0.8,
      sensitivityX: 1.6,
      sensitivityY: 0.75,
      acceleration: true,
      invertY: true,
      crosshairShape: 'chevron' as const,
      crosshairColor: '#6FE9FF',
      crosshairSize: 1.4,
      crosshairOpacity: 0.8,
      hitMarkers: false,
      damageNumbers: false,
      killFeed: false,
      haptics: false,
      tutorialDone: true,
      showFps: true,
    };
    saveSettings(custom, s);
    expect(loadSettings(s)).toEqual({ ...custom, crosshairColor: '#6fe9ff' });
    s.setItem(STORAGE_KEYS.settings, JSON.stringify({
      quality: 'insane', masterVolume: 4, musicVolume: -2, sfxVolume: 'x',
      sensitivityX: 99, sensitivityY: 0.01, crosshairShape: 'triangle', crosshairColor: 'red',
      crosshairSize: 9, crosshairOpacity: 0, haptics: 'yes',
    }));
    const clamped = loadSettings(s);
    expect(clamped.quality).toBe('auto');
    expect(clamped.masterVolume).toBe(1);
    expect(clamped.musicVolume).toBe(0);
    expect(clamped.sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
    expect(clamped.sensitivityX).toBe(3);
    expect(clamped.sensitivityY).toBe(0.2);
    expect(clamped.crosshairShape).toBe('cross');
    expect(clamped.crosshairColor).toBe(DEFAULT_SETTINGS.crosshairColor);
    expect(clamped.crosshairSize).toBe(1.8);
    expect(clamped.crosshairOpacity).toBe(0.25);
    expect(clamped.haptics).toBe(true);
  });

  it('migrates legacy v1 settings into per-axis sensitivity', () => {
    const s = memoryStorage();
    s.setItem(STORAGE_KEYS.legacySettings, JSON.stringify({ quality: 'low', muted: true, sensitivity: 1.5 }));
    const migrated = loadSettings(s);
    expect(migrated.quality).toBe('low');
    expect(migrated.muted).toBe(true);
    expect(migrated.sensitivityX).toBe(1.5);
    expect(migrated.sensitivityY).toBe(1.5);
    expect(migrated.tutorialDone).toBe(false);
    // Written back under the new key.
    expect(s.getItem(STORAGE_KEYS.settings)).toContain('"version":2');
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

  it('cycles through all five quality modes including ultra', () => {
    expect(nextQuality('auto')).toBe('low');
    expect(nextQuality('low')).toBe('medium');
    expect(nextQuality('medium')).toBe('high');
    expect(nextQuality('high')).toBe('ultra');
    expect(nextQuality('ultra')).toBe('auto');
  });
});

describe('touch layout persistence & presets', () => {
  it('defaults to the Default preset with every control present and valid', () => {
    const s = memoryStorage();
    const layout = loadLayout(s);
    expect(layout.preset).toBe('default');
    expect(Object.keys(layout.items).sort()).toEqual([...TOUCH_CONTROL_IDS].sort());
    for (const id of TOUCH_CONTROL_IDS) {
      const it = layout.items[id];
      expect(it.x).toBeGreaterThanOrEqual(0);
      expect(it.x).toBeLessThanOrEqual(1);
      expect(it.y).toBeGreaterThanOrEqual(0);
      expect(it.y).toBeLessThanOrEqual(1);
      expect(it.scale).toBeGreaterThanOrEqual(0.6);
      expect(it.opacity).toBeGreaterThanOrEqual(0.25);
    }
    expect(TOUCH_CONTROL_IDS).toEqual(['fire', 'aim', 'dash', 'switch', 'jump', 'reload', 'stick']);
  });

  it('roundtrips custom layouts and persists presets independently', () => {
    const s = memoryStorage();
    const layout = createLayout('claw');
    layout.items.fire.x = 0.5;
    layout.items.fire.y = 0.42;
    layout.items.fire.scale = 1.25;
    layout.items.fire.opacity = 0.7;
    layout.items.jump.hidden = true;
    layout.preset = 'custom';
    expect(saveLayout(layout, s)).toBe(true);
    const loaded = loadLayout(s);
    expect(loaded).toEqual(layout);
    expect(loaded.items.fire).toEqual({ x: 0.5, y: 0.42, scale: 1.25, opacity: 0.7, hidden: false });
    expect(loaded.items.jump.hidden).toBe(true);
    const reset = resetStoredLayout(s);
    expect(reset.preset).toBe('default');
    expect(reset.items).toEqual(LAYOUT_PRESETS.default);
    expect(loadLayout(s)).toEqual(reset);
  });

  it('sanitizes corrupted layout payloads and out-of-range values', () => {
    const s = memoryStorage();
    s.setItem(STORAGE_KEYS.layout, '{oops');
    expect(loadLayout(s)).toEqual(createLayout('default'));
    s.setItem(STORAGE_KEYS.layout, JSON.stringify({
      preset: 'weird',
      items: {
        fire: { x: 3, y: -1, scale: 9, opacity: 0, hidden: 'no' },
        aim: { x: 'a', y: 0.4, scale: 0.2, opacity: 2, hidden: true },
        ghost: { x: 0.5, y: 0.5 },
      },
    }));
    const loaded = loadLayout(s);
    expect(loaded.preset).toBe('custom');
    expect(loaded.items.fire).toEqual({ x: 1, y: 0, scale: 1.6, opacity: 0.25, hidden: false });
    expect(loaded.items.aim.x).toBe(LAYOUT_PRESETS.default.aim.x);
    expect(loaded.items.aim.y).toBe(0.4);
    expect(loaded.items.aim.scale).toBe(0.6);
    expect(loaded.items.aim.opacity).toBe(1);
    expect(loaded.items.aim.hidden).toBe(true);
    expect(Object.keys(loaded.items).sort()).toEqual([...TOUCH_CONTROL_IDS].sort());
    expect(sanitizeLayout(null)).toEqual(createLayout('default'));
  });

  it('applies presets distinctly (Claw, Minimal hides secondary buttons)', () => {
    const layout = createLayout('default');
    const defaultFire = { ...layout.items.fire };
    applyPreset(layout, 'claw');
    expect(layout.preset).toBe('claw');
    expect(layout.items.fire).not.toEqual(defaultFire);
    applyPreset(layout, 'minimal');
    expect(layout.preset).toBe('minimal');
    expect(layout.items.aim.hidden).toBe(true);
    expect(layout.items.switch.hidden).toBe(true);
    expect(layout.items.jump.hidden).toBe(true);
    expect(layout.items.reload.hidden).toBe(true);
    expect(layout.items.fire.hidden).toBe(false);
    expect(layout.items.stick.hidden).toBe(false);
  });

  it('computes responsive control sizes clamped for small phones and tablets', () => {
    const small = controlSize('fire', 568, 320, 1);
    const large = controlSize('fire', 1180, 820, 1);
    expect(small.h).toBeGreaterThanOrEqual(CONTROL_GEOMETRY.fire.min);
    expect(large.h).toBeLessThanOrEqual(CONTROL_GEOMETRY.fire.max);
    expect(controlSize('switch', 915, 412, 1).w).toBeGreaterThan(controlSize('switch', 915, 412, 1).h);
    expect(controlSize('fire', 915, 412, 1.5).h).toBeCloseTo(controlSize('fire', 915, 412, 1).h * 1.5, 5);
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
