import { describe, expect, it } from 'vitest';
import {
  angleDelta, clamp, damp, lerp, raySphere, rayVerticalCylinder, resolveCircleCollisions,
} from '../src/game/math';

describe('math helpers', () => {
  it('clamps and interpolates', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-2, 0, 3)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });

  it('damp converges toward the target independent of large steps', () => {
    let v = 0;
    for (let i = 0; i < 60; i++) v = damp(v, 10, 8, 1 / 60);
    expect(v).toBeGreaterThan(9.9);
    expect(v).toBeLessThanOrEqual(10);
  });

  it('computes shortest angle deltas', () => {
    expect(angleDelta(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDelta(3.1, -3.1)).toBeCloseTo(0.0831853, 4);
  });

  it('ray-sphere returns entry distance and rejects misses', () => {
    const hit = raySphere(0, 0, 0, 0, 0, -1, 0, 0, -5, 1);
    expect(hit).toBeCloseTo(4);
    const miss = raySphere(0, 0, 0, 0, 0, -1, 2, 0, -5, 1);
    expect(miss).toBeNull();
    const behind = raySphere(0, 0, 0, 0, 0, -1, 0, 0, 5, 1);
    expect(behind).toBeNull();
  });

  it('ray-cylinder respects the vertical slab', () => {
    const hit = rayVerticalCylinder(0, 1, 5, 0, 0, -1, 0, 0, 1, 0, 2);
    expect(hit).toBeCloseTo(4);
    const tooHigh = rayVerticalCylinder(0, 5, 5, 0, 0, -1, 0, 0, 1, 0, 2);
    expect(tooHigh).toBeNull();
  });

  it('pushes circles out of obstacles and arena bounds', () => {
    const p = { x: 0.2, z: 0 };
    resolveCircleCollisions(p, 0.5, [{ x: 0, z: 0, r: 1 }], 10);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(1.5, 5);
    const far = { x: 12, z: 0 };
    resolveCircleCollisions(far, 0.5, [], 10);
    expect(far.x).toBeCloseTo(10, 5);
  });
});
