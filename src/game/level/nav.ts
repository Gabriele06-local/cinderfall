import {
  CELL, WALL_HEIGHT, cellIndex, cellToWorldX, cellToWorldZ, inBounds, isWalkable, worldToCellX, worldToCellY,
} from './types';
import type { LevelCollider, LevelPlan } from './types';

export interface StaticHit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  kind: 'wall' | 'cover' | 'floor';
}

export interface FlowField {
  dist: Int32Array;
  targetCell: number;
}

type PlanGrid = Pick<LevelPlan, 'width' | 'height' | 'cellSize' | 'cells' | 'cover'>;

/** Push a circle out of masonry cells and prop colliders. Mutates pos.x / pos.z. */
export function resolveLevelCircle(plan: PlanGrid, pos: { x: number; z: number }, radius: number): void {
  const C = CELL;
  const walls = () => {
    const gx = Math.floor(pos.x / C + plan.width / 2);
    const gy = Math.floor(pos.z / C + plan.height / 2);
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = gx + ox;
        const cy = gy + oy;
        const blocked = !inBounds(plan, cx, cy) || plan.cells[cellIndex(plan, cx, cy)] === 0;
        if (!blocked) continue;
        const minX = (cx - plan.width / 2) * C;
        const maxX = minX + C;
        const minZ = (cy - plan.height / 2) * C;
        const maxZ = minZ + C;
        const qx = Math.max(minX, Math.min(pos.x, maxX));
        const qz = Math.max(minZ, Math.min(pos.z, maxZ));
        const dx = pos.x - qx;
        const dz = pos.z - qz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = radius - d + 0.0005;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          // Centre ended up inside the blocked cell: leave through the nearest face.
          const left = pos.x - minX;
          const right = maxX - pos.x;
          const top = pos.z - minZ;
          const bottom = maxZ - pos.z;
          const m = Math.min(left, right, top, bottom);
          if (m === left) pos.x = minX - radius;
          else if (m === right) pos.x = maxX + radius;
          else if (m === top) pos.z = minZ - radius;
          else pos.z = maxZ + radius;
        }
      }
    }
  };
  const colliders: LevelCollider[] = (plan as Partial<LevelPlan>).colliders ?? [];
  const props = () => {
    for (const c of colliders) {
      if (c.kind === 'circle') {
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const min = c.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = min - d + 0.0005;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          pos.x += min;
        }
      } else {
        const qx = Math.max(c.x - c.hx, Math.min(pos.x, c.x + c.hx));
        const qz = Math.max(c.z - c.hz, Math.min(pos.z, c.z + c.hz));
        const dx = pos.x - qx;
        const dz = pos.z - qz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = radius - d + 0.0005;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          // Centre inside the box: exit through the nearest side.
          const left = pos.x - (c.x - c.hx);
          const right = c.x + c.hx - pos.x;
          const top = pos.z - (c.z - c.hz);
          const bottom = c.z + c.hz - pos.z;
          const m = Math.min(left, right, top, bottom);
          if (m === left) pos.x = c.x - c.hx - radius;
          else if (m === right) pos.x = c.x + c.hx + radius;
          else if (m === top) pos.z = c.z - c.hz - radius;
          else pos.z = c.z + c.hz + radius;
        }
      }
    }
  };
  // Colliders may push into walls, so masonry always resolves last and several passes settle corners.
  for (let pass = 0; pass < 3; pass++) {
    props();
    walls();
  }
}

const NEIGHBORS8: Array<[number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

export function navOpen(plan: PlanGrid, gx: number, gy: number): boolean {
  if (!inBounds(plan, gx, gy)) return false;
  const c = cellIndex(plan, gx, gy);
  return plan.cells[c] > 0 && plan.cover[c] === 0;
}

/**
 * Breadth-first flow field toward the player's cell, computed on the enemy navigation grid
 * (masonry cells and cover cells are blocked). Returns -1 for blocked cells.
 */
export function computeFlowField(plan: PlanGrid, targetX: number, targetY: number): FlowField {
  const W = plan.width;
  const H = plan.height;
  const dist = new Int32Array(W * H).fill(-1);
  const targetCell = targetY * W + targetX;
  const q: number[] = [];
  if (navOpen(plan, targetX, targetY)) {
    dist[targetCell] = 0;
    q.push(targetCell);
  } else {
    // Player standing beside cover inside a blocked nav cell: seed the closest open neighbours.
    for (const [dx, dy] of NEIGHBORS8) {
      const nx = targetX + dx;
      const ny = targetY + dy;
      if (!navOpen(plan, nx, ny)) continue;
      const c = ny * W + nx;
      if (dist[c] === -1) { dist[c] = 0; q.push(c); }
    }
    dist[targetCell] = 0;
  }
  for (let head = 0; head < q.length; head++) {
    const c = q[head];
    const cx = c % W;
    const cy = Math.floor(c / W);
    const nd = dist[c] + 1;
    for (const [dx, dy] of NEIGHBORS8) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!navOpen(plan, nx, ny)) continue;
      if (dx !== 0 && dy !== 0) {
        if (!navOpen(plan, cx + dx, cy) || !navOpen(plan, cx, cy + dy)) continue;
      }
      const nc = ny * W + nx;
      if (dist[nc] !== -1) continue;
      dist[nc] = nd;
      q.push(nc);
    }
  }
  return { dist, targetCell };
}

/** Next navigation cell for an entity standing in (gx,gy) following the flow field. */
export function flowNextCell(plan: PlanGrid, flow: FlowField, gx: number, gy: number): { x: number; y: number; dist: number } | null {
  const W = plan.width;
  if (!inBounds(plan, gx, gy)) return null;
  const c = gy * W + gx;
  const cur = flow.dist[c];
  if (cur < 0) {
    // Entity is on a cover cell: find the best adjacent open cell.
    let best: { x: number; y: number; dist: number } | null = null;
    for (const [dx, dy] of NEIGHBORS8) {
      const nx = gx + dx; const ny = gy + dy;
      if (!navOpen(plan, nx, ny)) continue;
      const d = flow.dist[ny * W + nx];
      if (d >= 0 && (!best || d < best.dist)) best = { x: nx, y: ny, dist: d };
    }
    return best;
  }
  if (cur <= 1) return { x: flow.targetCell % W, y: Math.floor(flow.targetCell / W), dist: 0 };
  let best: { x: number; y: number; dist: number } | null = null;
  for (const [dx, dy] of NEIGHBORS8) {
    const nx = gx + dx; const ny = gy + dy;
    if (!navOpen(plan, nx, ny)) continue;
    if (dx !== 0 && dy !== 0) {
      if (!navOpen(plan, gx + dx, gy) || !navOpen(plan, gx, gy + dy)) continue;
    }
    const d = flow.dist[ny * W + nx];
    if (d >= 0 && d < cur && (!best || d < best.dist)) best = { x: nx, y: ny, dist: d };
  }
  return best;
}

/** Grid line of sight (masonry only; low covers do not block sight, only bullets/movement). */
export function hasGridLineOfSight(plan: PlanGrid, x0: number, z0: number, x1: number, z1: number): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.4) return true;
  const steps = Math.ceil(dist / (CELL * 0.22));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x0 + dx * t;
    const z = z0 + dz * t;
    if (!isWalkable(plan, worldToCellX(plan, x), worldToCellY(plan, z))) return false;
  }
  return true;
}

/** DDA over masonry cells. Only solid cells below WALL_HEIGHT block the ray. */
export function raycastGridWalls(
  plan: PlanGrid, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number,
): StaticHit | null {
  const C = CELL;
  const W = plan.width; const H = plan.height;
  let cx = worldToCellX(plan, ox);
  let cy = worldToCellY(plan, oz);
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dz > 0 ? 1 : dz < 0 ? -1 : 0;
  const tDeltaX = stepX !== 0 ? Math.abs(C / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(C / dz) : Infinity;
  const boundaryX = (cx - W / 2 + (stepX > 0 ? 1 : 0)) * C;
  const boundaryY = (cy - H / 2 + (stepY > 0 ? 1 : 0)) * C;
  let tMaxX = stepX !== 0 ? (boundaryX - ox) / dx : Infinity;
  let tMaxY = stepY !== 0 ? (boundaryY - oz) / dz : Infinity;
  const maxSteps = 4 * (W + H) + 16;
  for (let i = 0; i < maxSteps; i++) {
    const t = Math.min(tMaxX, tMaxY);
    if (t > maxT) return null;
    let axis: 'x' | 'z';
    if (tMaxX < tMaxY) {
      cx += stepX;
      tMaxX += tDeltaX;
      axis = 'x';
    } else {
      cy += stepY;
      tMaxY += tDeltaY;
      axis = 'z';
    }
    const blocked = !inBounds(plan, cx, cy) || plan.cells[cellIndex(plan, cx, cy)] === 0;
    if (!blocked) continue;
    const y = oy + dy * t;
    if (y > WALL_HEIGHT) continue;
    if (y < 0) return null;
    return axis === 'x'
      ? { t, nx: -stepX, ny: 0, nz: 0, kind: 'wall' }
      : { t, nx: 0, ny: 0, nz: -stepY, kind: 'wall' };
  }
  return null;
}

/** 3D ray vs axis-aligned box [cx±hx]×[0..h]×[cz±hz], returning entry t & face normal. */
function rayBox(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number,
  cx: number, cz: number, hx: number, hz: number, h: number,
): { t: number; nx: number; ny: number; nz: number } | null {
  let tmin = 0;
  let tmax = maxT;
  let nx = 0; let ny = 0; let nz = 0;
  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (ox < cx - hx || ox > cx + hx) return null;
  } else {
    let t1 = (cx - hx - ox) / dx;
    let t2 = (cx + hx - ox) / dx;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = sign; ny = 0; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  // Y slab (0..h)
  if (Math.abs(dy) < 1e-8) {
    if (oy < 0 || oy > h) return null;
  } else {
    let t1 = (0 - oy) / dy;
    let t2 = (h - oy) / dy;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = sign; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (oz < cz - hz || oz > cz + hz) return null;
  } else {
    let t1 = (cz - hz - oz) / dz;
    let t2 = (cz + hz - oz) / dz;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = sign; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmin < 0.0001 || tmin > maxT) return null;
  return { t: tmin, nx, ny, nz };
}

/** Nearest static hit for a hitscan ray: masonry walls, cover boxes and walkable floors. */
export function raycastLevel(
  plan: LevelPlan, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number,
): StaticHit | null {
  let best: StaticHit | null = null;
  const wall = raycastGridWalls(plan, ox, oy, oz, dx, dy, dz, maxT);
  if (wall) best = wall;
  const limit = best ? best.t : maxT;
  for (const c of plan.colliders) {
    if (c.kind !== 'box') continue;
    const hit = rayBox(ox, oy, oz, dx, dy, dz, limit, c.x, c.z, c.hx, c.hz, c.h);
    if (hit && (!best || hit.t < best.t)) {
      best = { t: hit.t, nx: hit.nx, ny: hit.ny, nz: hit.nz, kind: 'cover' };
    }
  }
  if (dy < -1e-5) {
    const tf = -oy / dy;
    if (tf > 0.0001 && tf < (best ? best.t : maxT)) {
      const fx = ox + dx * tf;
      const fz = oz + dz * tf;
      if (isWalkable(plan, worldToCellX(plan, fx), worldToCellY(plan, fz))) {
        best = { t: tf, nx: 0, ny: 1, nz: 0, kind: 'floor' };
      }
    }
  }
  return best;
}

/** Fast projectile collision test against masonry, covers and the floor. */
export function projectileBlockedAt(plan: LevelPlan, x: number, y: number, z: number, radius: number): boolean {
  if (y < 0.12) return true;
  if (y <= WALL_HEIGHT + 0.22) {
    const gx = worldToCellX(plan, x);
    const gy = worldToCellY(plan, z);
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const nx = gx + ox; const ny = gy + oy;
        const blocked = !inBounds(plan, nx, ny) || plan.cells[cellIndex(plan, nx, ny)] === 0;
        if (!blocked) continue;
        const minX = (nx - plan.width / 2) * CELL;
        const maxX = minX + CELL;
        const minZ = (ny - plan.height / 2) * CELL;
        const maxZ = minZ + CELL;
        const qx = Math.max(minX, Math.min(x, maxX));
        const qz = Math.max(minZ, Math.min(z, maxZ));
        const ddx = x - qx; const ddz = z - qz;
        if (ddx * ddx + ddz * ddz < radius * radius) return true;
      }
    }
  }
  for (const c of plan.colliders) {
    if (y > c.h + 0.18) continue;
    if (c.kind === 'box') {
      const ex = c.hx + radius * 0.6;
      const ez = c.hz + radius * 0.6;
      if (Math.abs(x - c.x) < ex && Math.abs(z - c.z) < ez) return true;
    } else {
      const r = c.r + radius * 0.7;
      const dx = x - c.x; const dz = z - c.z;
      if (dx * dx + dz * dz < r * r) return true;
    }
  }
  return false;
}

export function ensurePickupInWalkable(plan: PlanGrid, pos: { x: number; z: number }): void {
  const gx = worldToCellX(plan, pos.x);
  const gy = worldToCellY(plan, pos.z);
  if (isWalkable(plan, gx, gy)) return;
  // Slide back toward the room centre along the nearest open cell.
  let bestD = Infinity;
  let bx = pos.x; let bz = pos.z;
  for (let y = Math.max(0, gy - 2); y <= Math.min(plan.height - 1, gy + 2); y++) {
    for (let x = Math.max(0, gx - 2); x <= Math.min(plan.width - 1, gx + 2); x++) {
      if (!isWalkable(plan, x, y)) continue;
      const cx = cellToWorldX(plan as LevelPlan, x);
      const cz = cellToWorldZ(plan as LevelPlan, y);
      const d = (cx - pos.x) ** 2 + (cz - pos.z) ** 2;
      if (d < bestD) { bestD = d; bx = cx; bz = cz; }
    }
  }
  pos.x = bx; pos.z = bz;
}
