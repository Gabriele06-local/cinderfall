export const TAU = Math.PI * 2;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Frame-rate independent exponential smoothing. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function dampVec(current: { x: number; z: number }, tx: number, tz: number, lambda: number, dt: number): void {
  const k = 1 - Math.exp(-lambda * dt);
  current.x += (tx - current.x) * k;
  current.z += (tz - current.z) * k;
}

export function randRange(min: number, max: number, rng: () => number = Math.random): number {
  return min + (max - min) * rng();
}

export function angleDelta(from: number, to: number): number {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + angleDelta(current, target) * (1 - Math.exp(-lambda * dt));
}

/** Ray-sphere intersection. Returns entry distance (>= 0) or null. */
export function raySphere(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, cy: number, cz: number,
  radius: number,
): number | null {
  const mx = ox - cx;
  const my = oy - cy;
  const mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - radius * radius;
  if (c > 0 && b > 0) return null;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t = -b - sq;
  if (t < 0) t = -b + sq;
  return t >= 0 ? t : null;
}

/** Ray-circle (XZ) with vertical slab [yMin, yMax]; returns entry t or null. */
export function rayVerticalCylinder(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, cz: number, radius: number, yMin: number, yMax: number,
): number | null {
  const a = dx * dx + dz * dz;
  if (a < 1e-8) return null;
  const mx = ox - cx;
  const mz = oz - cz;
  const b = mx * dx + mz * dz;
  const c = mx * mx + mz * mz - radius * radius;
  if (c > 0 && b > 0) return null;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / a;
  if (t < 0) t = (-b + sq) / a;
  if (t < 0) return null;
  const y = oy + dy * t;
  if (y < yMin || y > yMax) {
    // test the other intersection if the entry is above/below the slab
    const t2 = (-b + sq) / a;
    const y2 = oy + dy * t2;
    if (t2 >= 0 && y2 >= yMin && y2 <= yMax) return t2;
    return null;
  }
  return t;
}

/** Push a circle out of a static circle collider and the arena boundary. Mutates p.x/p.z. */
export function resolveCircleCollisions(
  p: { x: number; z: number },
  radius: number,
  colliders: ReadonlyArray<{ x: number; z: number; r: number }>,
  boundary: number,
): void {
  for (const c of colliders) {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const min = c.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 0.0001;
      const push = min - d;
      p.x += (dx / d) * push;
      p.z += (dz / d) * push;
    }
  }
  const fromCenter = Math.hypot(p.x, p.z);
  if (fromCenter > boundary) {
    const k = boundary / fromCenter;
    p.x *= k;
    p.z *= k;
  }
}

export function formatScore(n: number): string {
  return Math.round(n).toLocaleString('it-IT');
}

export function randomUnitVector(rng: () => number = Math.random): [number, number, number] {
  const z = rng() * 2 - 1;
  const a = rng() * TAU;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return [Math.cos(a) * r, z, Math.sin(a) * r];
}
