import { describe, expect, it } from 'vitest';
import { computeLookDelta } from '../src/game/Input';
import type { LookSettings } from '../src/game/Input';

const base: LookSettings = { sensitivityX: 1, sensitivityY: 1, acceleration: false, invertY: false };

describe('look response model (horizontal/vertical sensitivity, acceleration, invert Y)', () => {
  it('is strictly linear and per-axis when acceleration is disabled', () => {
    const cfg: LookSettings = { sensitivityX: 2, sensitivityY: 0.5, acceleration: false, invertY: false };
    const out = computeLookDelta(100, 100, 0.0022, cfg, false);
    expect(out.dx).toBeCloseTo(0.44, 6);
    expect(out.dy).toBeCloseTo(0.11, 6);
    const out2 = computeLookDelta(-40, 25, 0.0022, cfg, false);
    expect(out2.dx).toBeCloseTo(-0.176, 6);
    expect(out2.dy).toBeCloseTo(0.0275, 6);
  });

  it('inverts the vertical axis only when requested', () => {
    const normal = computeLookDelta(10, 80, 0.0022, base, false);
    const inverted = computeLookDelta(10, 80, 0.0022, { ...base, invertY: true }, false);
    expect(inverted.dx).toBeCloseTo(normal.dx, 8);
    expect(inverted.dy).toBeCloseTo(-normal.dy, 8);
  });

  it('reduces look speed while aiming and scales touch with its own base factor', () => {
    const hip = computeLookDelta(50, 50, 0.0022, base, false);
    const aim = computeLookDelta(50, 50, 0.0022, base, true);
    expect(aim.dx).toBeCloseTo(hip.dx * 0.62, 8);
    expect(aim.dy).toBeCloseTo(hip.dy * 0.62, 8);
    const touch = computeLookDelta(50, 50, 0.0054, base, false);
    expect(touch.dx).toBeCloseTo(hip.dx * (0.0054 / 0.0022), 6);
  });

  it('adds extra travel for fast flicks when acceleration is enabled (and never slows small moves)', () => {
    const accel: LookSettings = { ...base, acceleration: true };
    const small = computeLookDelta(4, 0, 0.0022, accel, false);
    const smallLinear = computeLookDelta(4, 0, 0.0022, base, false);
    expect(small.dx).toBeGreaterThan(smallLinear.dx);
    expect(small.dx).toBeLessThan(smallLinear.dx * 1.12);
    const flick = computeLookDelta(120, 0, 0.0022, accel, false);
    const flickLinear = computeLookDelta(120, 0, 0.0022, base, false);
    expect(flick.dx).toBeGreaterThan(flickLinear.dx * 1.4);
    // Bounded boost: never more than +46%.
    expect(flick.dx).toBeLessThan(flickLinear.dx * 1.47);
  });

  it('clamps sensitivity to the supported range', () => {
    const extreme = computeLookDelta(10, 10, 0.0022, { sensitivityX: 99, sensitivityY: 0.001, acceleration: false, invertY: false }, false);
    expect(extreme.dx).toBeCloseTo(10 * 0.0022 * 3, 6);
    expect(extreme.dy).toBeCloseTo(10 * 0.0022 * 0.2, 6);
  });
});
