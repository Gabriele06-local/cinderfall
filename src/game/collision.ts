import { ARENA } from './config';
import { resolveCircleCollisions, rayVerticalCylinder } from './math';
import type { LevelPlan } from './level/types';
import {
  ensurePickupInWalkable, projectileBlockedAt, raycastLevel, resolveLevelCircle,
} from './level/nav';

export interface StaticHit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  kind: 'wall' | 'cover' | 'floor';
}

export interface CollisionWorld {
  readonly mode: 'arena' | 'level';
  resolvePlayer(pos: { x: number; z: number }, radius: number): void;
  resolveEnemy(pos: { x: number; z: number }, radius: number): void;
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): StaticHit | null;
  projectileBlocked(x: number, y: number, z: number, radius: number): boolean;
  pickupClamp(pos: { x: number; z: number }): void;
}

export class ArenaCollision implements CollisionWorld {
  readonly mode = 'arena' as const;

  resolvePlayer(pos: { x: number; z: number }, radius: number): void {
    resolveCircleCollisions(pos, radius, ARENA.obstacles, ARENA.playRadius);
  }

  resolveEnemy(pos: { x: number; z: number }, radius: number): void {
    resolveCircleCollisions(pos, radius, ARENA.obstacles, ARENA.enemyRadius - radius * 0.43);
  }

  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): StaticHit | null {
    let bestT = maxT;
    let hit: StaticHit | null = null;
    for (const c of ARENA.obstacles) {
      const t = rayVerticalCylinder(ox, oy, oz, dx, dy, dz, c.x, c.z, c.r * 0.96, 0, c.h);
      if (t !== null && t > 0.05 && t < bestT) {
        bestT = t;
        const hx = ox + dx * t; const hz = oz + dz * t;
        let nx = hx - c.x; let nz = hz - c.z;
        const len = Math.hypot(nx, nz) || 1;
        nx /= len; nz /= len;
        hit = { t, nx, ny: 0.05, nz, kind: 'wall' };
      }
    }
    if (dy < -0.0001) {
      const tf = -oy / dy;
      if (tf > 0.05 && tf < bestT) {
        const fx = ox + dx * tf; const fz = oz + dz * tf;
        if (fx * fx + fz * fz <= 21.2 * 21.2) {
          bestT = tf;
          hit = { t: tf, nx: 0, ny: 1, nz: 0, kind: 'floor' };
        }
      }
    }
    return hit;
  }

  projectileBlocked(x: number, y: number, z: number, radius: number): boolean {
    if (y < 0.12) return true;
    for (const c of ARENA.obstacles) {
      if (y > c.h + 0.2) continue;
      const dx = x - c.x; const dz = z - c.z;
      if (dx * dx + dz * dz < (c.r * 0.94 + radius * 0.4) ** 2) return true;
    }
    return Math.hypot(x, z) > 21.2;
  }

  pickupClamp(pos: { x: number; z: number }): void {
    const rad = Math.hypot(pos.x, pos.z);
    if (rad > 18.4) { pos.x *= 18.4 / rad; pos.z *= 18.4 / rad; }
  }
}

export class LevelCollision implements CollisionWorld {
  readonly mode = 'level' as const;
  constructor(readonly plan: LevelPlan) {}

  resolvePlayer(pos: { x: number; z: number }, radius: number): void {
    resolveLevelCircle(this.plan, pos, radius);
  }

  resolveEnemy(pos: { x: number; z: number }, radius: number): void {
    resolveLevelCircle(this.plan, pos, radius);
  }

  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): StaticHit | null {
    return raycastLevel(this.plan, ox, oy, oz, dx, dy, dz, maxT);
  }

  projectileBlocked(x: number, y: number, z: number, radius: number): boolean {
    return projectileBlockedAt(this.plan, x, y, z, radius);
  }

  pickupClamp(pos: { x: number; z: number }): void {
    ensurePickupInWalkable(this.plan, pos);
  }
}

/** Enemy footprint radius used for navigation/collision (slightly tighter than hit spheres so they fit corridors). */
export function enemyCollisionRadius(kind: 'stalker' | 'warden' | 'colossus', hitRadius: number): number {
  return hitRadius * (kind === 'colossus' ? 0.66 : 0.8);
}
