import { describe, expect, it } from 'vitest';
import {
  EMPTY_RECORDS_DATA, loadRecords, loadSettings, nextQuality, saveRecords, saveSettings,
} from '../src/game/storage';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../src/game/config';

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
