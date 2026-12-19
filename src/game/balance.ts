import { WAVE } from './config';
import type { EnemyKind } from './config';

export interface SpawnSpec {
  kind: EnemyKind;
  boss: boolean;
}

export interface WavePlan {
  wave: number;
  stalkers: number;
  wardens: number;
  colossi: number;
  total: number;
  hasBoss: boolean;
  hpMult: number;
  speedMult: number;
  damageMult: number;
  spawnInterval: number;
  maxAlive: number;
  queue: SpawnSpec[];
}

/** Small deterministic PRNG (mulberry32) used for reproducible wave queues. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Wave composition and difficulty scaling.
 * Counts are strictly derived from the wave index so the pacing is testable and predictable.
 */
export function getWavePlan(wave: number, compact = false): WavePlan {
  const w = Math.max(1, Math.floor(wave));
  const stalkers = Math.min(5 + Math.floor((w - 1) * 1.55), 18);
  const wardens = w < 2 ? 0 : Math.min(1 + Math.floor((w - 2) * 1.3) + (w >= 6 ? 1 : 0), 11);
  const hasBoss = w >= 5 && w % 5 === 0;
  const colossi = w < 4 ? 0 : Math.min(1 + Math.floor((w - 4) / 2) + (hasBoss ? 1 : 0), 5);

  // Evenly interleave wardens between stalker waves.
  const base: EnemyKind[] = [];
  let s = stalkers;
  let wa = wardens;
  let step = 0;
  while (s > 0 || wa > 0) {
    const wantWarden = wa > 0 && (s === 0 || (step % 2 === 1 && wa / (s + wa) > 0.18));
    if (wantWarden) {
      base.push('warden');
      wa--;
    } else {
      base.push('stalker');
      s--;
    }
    step++;
  }

  // Insert colossi spread through the second half of the wave. The first colossus of a boss wave is the Alpha.
  const queue: SpawnSpec[] = base.map((kind) => ({ kind, boss: false }));
  if (colossi > 0) {
    let bossAssigned = false;
    for (let c = 0; c < colossi; c++) {
      const fraction = 0.38 + (0.62 * c) / Math.max(1, colossi);
      let idx = Math.floor(queue.length * fraction);
      idx = Math.max(1, Math.min(queue.length, idx + c));
      const spec: SpawnSpec = { kind: 'colossus', boss: hasBoss && !bossAssigned };
      if (spec.boss) bossAssigned = true;
      queue.splice(idx, 0, spec);
    }
  }

  const hpMult = 1 + 0.13 * (w - 1) + 0.035 * Math.max(0, w - 5);
  const speedMult = 1 + Math.min(0.32, 0.022 * (w - 1));
  const damageMult = 1 + Math.min(0.5, 0.03 * (w - 1));
  const spawnInterval = Math.max(0.34, 0.98 - (w - 1) * 0.048) * (compact ? 1.15 : 1);
  const maxAlive = Math.min(9 + Math.floor(w / 2), compact ? 12 : 15);

  return {
    wave: w,
    stalkers,
    wardens,
    colossi,
    total: stalkers + wardens + colossi,
    hasBoss,
    hpMult,
    speedMult,
    damageMult,
    spawnInterval,
    maxAlive,
    queue,
  };
}

export function comboMultiplier(kills: number): number {
  if (kills <= 0) return 1;
  return Math.min(8, 1 + Math.floor(kills / 2));
}

export function comboProgress(kills: number): number {
  // Progress (0..1) to the next multiplier. Multiplier caps at 8.
  if (kills >= 14) return 1;
  return (kills % 2) / 2;
}

export function killScore(base: number, kills: number, crit: boolean): number {
  return Math.round(base * (crit ? 1.25 : 1) * comboMultiplier(kills));
}

export function waveClearBonus(wave: number): number {
  return 250 * wave;
}

/** Score bonus granted when the exit portal is reached in a procedural campaign level. */
export function levelClearBonus(level: number): number {
  return 300 * Math.max(1, Math.floor(level));
}

export function waveFromScore(_score: number, fallbackWave: number): number {
  return Math.max(1, fallbackWave);
}

export const COMBO_WINDOW = WAVE.comboWindow;
