import { describe, expect, it } from 'vitest';
import {
  comboMultiplier, getWavePlan, killScore, seededRandom, waveClearBonus,
} from '../src/game/balance';

describe('wave pacing', () => {
  it('starts gently and scales enemy variety', () => {
    const w1 = getWavePlan(1);
    expect(w1.stalkers).toBe(5);
    expect(w1.wardens).toBe(0);
    expect(w1.colossi).toBe(0);
    expect(w1.hasBoss).toBe(false);
    expect(w1.total).toBe(5);

    const w2 = getWavePlan(2);
    expect(w2.wardens).toBe(1);
    expect(w2.hasBoss).toBe(false);

    const w4 = getWavePlan(4);
    expect(w4.colossi).toBe(1);
    expect(w4.hasBoss).toBe(false);

    const w5 = getWavePlan(5);
    expect(w5.hasBoss).toBe(true);
    expect(w5.colossi).toBe(2);
  });

  it('every wave queue matches its declared composition', () => {
    for (let w = 1; w <= 15; w++) {
      const plan = getWavePlan(w);
      const st = plan.queue.filter((s) => s.kind === 'stalker').length;
      const wa = plan.queue.filter((s) => s.kind === 'warden').length;
      const co = plan.queue.filter((s) => s.kind === 'colossus').length;
      expect(st).toBe(plan.stalkers);
      expect(wa).toBe(plan.wardens);
      expect(co).toBe(plan.colossi);
      expect(plan.total).toBe(st + wa + co);
      expect(plan.queue.length).toBe(plan.total);
      expect(plan.queue.filter((s) => s.boss).length).toBe(plan.hasBoss ? 1 : 0);
      expect(plan.queue[0].kind).toBe('stalker');
    }
  });

  it('is deterministic for the same wave index', () => {
    expect(JSON.stringify(getWavePlan(7))).toBe(JSON.stringify(getWavePlan(7)));
  });

  it('scales hp, speed and damage monotonically with caps', () => {
    let prevHp = 0;
    let prevSpeed = 0;
    let prevDamage = 0;
    for (let w = 1; w <= 40; w++) {
      const plan = getWavePlan(w);
      expect(plan.hpMult).toBeGreaterThanOrEqual(prevHp);
      expect(plan.speedMult).toBeGreaterThanOrEqual(prevSpeed);
      expect(plan.damageMult).toBeGreaterThanOrEqual(prevDamage);
      expect(plan.speedMult).toBeLessThanOrEqual(1.32 + 1e-9);
      expect(plan.damageMult).toBeLessThanOrEqual(1.5 + 1e-9);
      expect(plan.total).toBeLessThanOrEqual(18 + 11 + 5);
      prevHp = plan.hpMult;
      prevSpeed = plan.speedMult;
      prevDamage = plan.damageMult;
    }
  });

  it('compact mode slows spawns and lowers the alive cap for mobile', () => {
    const desktop = getWavePlan(8, false);
    const compact = getWavePlan(8, true);
    expect(compact.spawnInterval).toBeGreaterThan(desktop.spawnInterval);
    expect(compact.maxAlive).toBeLessThanOrEqual(desktop.maxAlive);
    expect(compact.total).toBe(desktop.total);
  });

  it('seeded RNG is stable and within [0, 1)', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    for (let i = 0; i < 20; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('combo and scoring', () => {
  it('grows the multiplier every two kills and caps at x8', () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(2)).toBe(2);
    expect(comboMultiplier(3)).toBe(2);
    expect(comboMultiplier(4)).toBe(3);
    expect(comboMultiplier(14)).toBe(8);
    expect(comboMultiplier(999)).toBe(8);
  });

  it('applies combo and critical bonuses to kill score', () => {
    expect(killScore(100, 1, false)).toBe(100);
    expect(killScore(100, 2, false)).toBe(200);
    expect(killScore(100, 2, true)).toBe(250);
    expect(killScore(900, 14, false)).toBe(7200);
  });

  it('wave clear bonus scales linearly', () => {
    expect(waveClearBonus(1)).toBe(250);
    expect(waveClearBonus(6)).toBe(1500);
  });
});
