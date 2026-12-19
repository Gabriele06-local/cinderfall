import { describe, expect, it } from 'vitest';
import { generateLevel, getLevelBudget, makeLevelSeed } from '../src/game/level/generator';
import { THEMES } from '../src/game/level/themes';
import {
  cellIndex, cellToWorldX, cellToWorldZ, isWalkable, worldToCellX, worldToCellY,
} from '../src/game/level/types';
import type { LevelPlan } from '../src/game/level/types';
import {
  computeFlowField, hasGridLineOfSight, navOpen, projectileBlockedAt, raycastLevel, resolveLevelCircle,
} from '../src/game/level/nav';

function bfsReach(plan: LevelPlan, useNav: boolean, from: number): Uint8Array {
  const W = plan.width;
  const seen = new Uint8Array(W * plan.height);
  const ok = (c: number) => plan.cells[c] > 0 && (!useNav || plan.cover[c] === 0);
  if (!ok(from)) return seen;
  const q = [from];
  seen[from] = 1;
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    const x = c % W; const y = Math.floor(c / W);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx; const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= plan.height) continue;
      const nc = ny * W + nx;
      if (seen[nc] || !ok(nc)) continue;
      seen[nc] = 1;
      q.push(nc);
    }
  }
  return seen;
}

describe('procedural level generator', () => {
  it('generates connected, valid and playable levels for many level numbers and seeds', () => {
    for (let level = 1; level <= 24; level++) {
      for (let s = 0; s < 4; s++) {
        const seed = makeLevelSeed(level, 1000 + s * 77);
        const plan = generateLevel(level, seed);
        const budget = getLevelBudget(level);
        const tag = `L${level}/s${s}`;
        const W = plan.width;
        // Rooms
        expect(plan.rooms.length, tag).toBeGreaterThanOrEqual(5);
        expect(plan.rooms[0].role, tag).toBe('start');
        expect(plan.rooms[1].role, tag).toBe('exit');
        const startCell = cellIndex(plan, plan.start.cx, plan.start.cy);
        const exitCell = cellIndex(plan, plan.exit.cx, plan.exit.cy);
        // Full floor connectivity from start
        const reach = bfsReach(plan, false, startCell);
        let floors = 0;
        for (let c = 0; c < plan.cells.length; c++) {
          if (plan.cells[c] > 0) {
            floors++;
            expect(reach[c], `${tag} floor cell ${c} unreachable`).toBe(1);
          }
        }
        expect(plan.floorTiles.length, tag).toBe(floors);
        expect(reach[exitCell], tag).toBe(1);
        // Navigation connectivity (covers blocked)
        const navReach = bfsReach(plan, true, startCell);
        expect(navReach[exitCell], `${tag} nav exit unreachable`).toBe(1);
        for (const r of plan.rooms) expect(navReach[cellIndex(plan, r.cx, r.cy)], `${tag} room ${r.id} nav unreachable`).toBe(1);
        // Covers: only in rooms, never on room centers / corridors / start room / exit pad
        for (const cv of plan.covers) {
          const cx = cv.cell % W; const cy = Math.floor(cv.cell / W);
          expect(plan.cells[cv.cell], tag).toBe(1);
          const room = plan.rooms.find((r) => cx >= r.x0 && cx <= r.x1 && cy >= r.y0 && cy <= r.y1);
          expect(room, `${tag} cover outside room`).toBeTruthy();
          expect(room!.role, tag).not.toBe('start');
          expect(cx === room!.cx && cy === room!.cy, `${tag} cover on room centre`).toBe(false);
          expect(Math.abs(cx - plan.exit.cx) + Math.abs(cy - plan.exit.cy), tag).toBeGreaterThan(1);
          if (room!.isBoss) expect(Math.max(Math.abs(cx - room!.cx), Math.abs(cy - room!.cy)), `${tag} boss centre blocked`).toBeGreaterThanOrEqual(2);
        }
        expect(plan.covers.length, tag).toBeGreaterThanOrEqual(3);
        // Walls surround every floor boundary and floors have no duplicate wall coords
        expect(plan.walls.length, tag).toBeGreaterThan(20);
        const wallKeys = new Set(plan.walls.map((w) => `${w.x.toFixed(2)},${w.z.toFixed(2)}`));
        expect(wallKeys.size, tag).toBe(plan.walls.length);
        // Structure
        expect(plan.posts.length, tag).toBeGreaterThanOrEqual(8);
        expect(plan.accentPoints.length, tag).toBeGreaterThanOrEqual(2);
        expect(plan.braziers.length, tag).toBeGreaterThanOrEqual(2);
        expect(plan.crystals.length, tag).toBeGreaterThanOrEqual(3);
        // Enemy budget & groups
        expect(plan.counts.stalkers, tag).toBe(budget.stalkers);
        expect(plan.counts.wardens, tag).toBe(budget.wardens);
        expect(plan.counts.colossi, tag).toBe(budget.colossi);
        expect(plan.totalEnemies, tag).toBe(budget.stalkers + budget.wardens + budget.colossi);
        expect(plan.hasBoss, tag).toBe(budget.bossLevel);
        expect(plan.spawnGroups.length, tag).toBeGreaterThanOrEqual(2);
        expect(plan.spawnGroups.length, tag).toBeLessThanOrEqual(6);
        let units = 0;
        let bosses = 0;
        for (const g of plan.spawnGroups) {
          expect(g.units.length, tag).toBeGreaterThan(0);
          expect(g.units.length, tag).toBeLessThanOrEqual(4);
          for (const u of g.units) {
            units++;
            if (u.boss) bosses++;
            const gx = worldToCellX(plan, u.x);
            const gy = worldToCellY(plan, u.z);
            expect(isWalkable(plan, gx, gy), `${tag} spawn outside floor`).toBe(true);
            const c = cellIndex(plan, gx, gy);
            expect(plan.cover[c], `${tag} spawn on cover`).toBe(0);
            expect(Math.hypot(u.x - plan.start.x, u.z - plan.start.z), `${tag} spawn too close to player`).toBeGreaterThan(7.5);
            // not inside the exit pad
            expect(Math.hypot(u.x - plan.exit.x, u.z - plan.exit.z), `${tag} spawn on exit`).toBeGreaterThan(2.2);
          }
        }
        expect(units, tag).toBe(plan.totalEnemies);
        expect(bosses, tag).toBe(budget.bossLevel ? 1 : 0);
        if (budget.bossLevel) {
          const boss = plan.spawnGroups.flatMap((g) => g.units).find((u) => u.boss)!;
          const room = plan.rooms.find((r) => r.isBoss)!;
          expect(boss.cell, tag).toBe(cellIndex(plan, room.cx, room.cy));
        }
        // Theme cycle
        expect(plan.themeIndex, tag).toBe((level - 1) % THEMES.length);
        expect(plan.theme.id, tag).toBe(THEMES[(level - 1) % THEMES.length].id);
        // Start always valid (not covered) and exit pad valid
        expect(plan.cover[startCell], tag).toBe(0);
        expect(plan.cover[exitCell], tag).toBe(0);
      }
    }
  });

  it('is deterministic for identical (level, seed) and varies with seed/level', () => {
    const a = generateLevel(3, 12345);
    const b = generateLevel(3, 12345);
    expect(a.walls).toEqual(b.walls);
    expect(a.covers).toEqual(b.covers);
    expect(a.spawnGroups).toEqual(b.spawnGroups);
    const c = generateLevel(3, 54321);
    expect(JSON.stringify(c.floorTiles) === JSON.stringify(a.floorTiles) && JSON.stringify(c.covers) === JSON.stringify(a.covers)).toBe(false);
  });

  it('scales budget and difficulty progressively', () => {
    let prevTotal = 0;
    for (let lv = 1; lv <= 30; lv++) {
      const b = getLevelBudget(lv);
      expect(b.stalkers + b.wardens + b.colossi).toBeGreaterThanOrEqual(prevTotal);
      expect(b.stalkers).toBeLessThanOrEqual(11);
      expect(b.wardens).toBeLessThanOrEqual(6);
      expect(b.colossi).toBeLessThanOrEqual(3);
      expect(b.bossLevel).toBe(lv >= 4 && lv % 4 === 0);
      prevTotal = b.stalkers + b.wardens + b.colossi;
    }
    const l1 = getLevelBudget(1);
    const l5 = getLevelBudget(5);
    const l12 = getLevelBudget(12);
    expect(l5.scaling.hpMult).toBeGreaterThan(l1.scaling.hpMult);
    expect(l12.scaling.hpMult).toBeGreaterThan(l5.scaling.hpMult);
    expect(l5.scaling.speedMult).toBeGreaterThan(l1.scaling.speedMult);
    expect(l5.scaling.damageMult).toBeGreaterThan(l1.scaling.damageMult);
  });
});

describe('level navigation & collision', () => {
  const plan = generateLevel(2, makeLevelSeed(2, 4242));

  it('computes a flow field that reaches the exit from the player start', () => {
    const flow = computeFlowField(plan, plan.start.cx, plan.start.cy);
    const exitC = cellIndex(plan, plan.exit.cx, plan.exit.cy);
    expect(flow.dist[exitC]).toBeGreaterThan(0);
    const fromExit = computeFlowField(plan, plan.exit.cx, plan.exit.cy);
    const startC = cellIndex(plan, plan.start.cx, plan.start.cy);
    expect(fromExit.dist[startC]).toBeGreaterThan(0);
    // All open nav cells are reachable in the flow.
    let open = 0; let reached = 0;
    for (let y = 0; y < plan.height; y++) for (let x = 0; x < plan.width; x++) {
      if (!navOpen(plan, x, y)) continue;
      open++;
      if (flow.dist[cellIndex(plan, x, y)] >= 0) reached++;
    }
    expect(reached).toBe(open);
  });

  it('has line of sight inside a room and blocks it through masonry', () => {
    expect(hasGridLineOfSight(plan, plan.start.x, plan.start.z, plan.start.x + 0.5, plan.start.z + 0.2)).toBe(true);
    // Find a void cell and test a line from start far beyond the map.
    expect(hasGridLineOfSight(plan, plan.start.x, plan.start.z, plan.exit.x, plan.exit.z)).toBe(false);
  });

  it('pushes circles out of walls and covers', () => {
    const pos = { x: plan.start.x, z: plan.start.z };
    // Shove into the first cover collider (if any) and ensure no overlap remains.
    const cover = plan.colliders.find((c) => c.kind === 'box');
    if (cover && cover.kind === 'box') {
      pos.x = cover.x; pos.z = cover.z;
      resolveLevelCircle(plan, pos, 0.45);
      const dx = Math.max(Math.abs(pos.x - cover.x) - cover.hx, 0);
      const dz = Math.max(Math.abs(pos.z - cover.z) - cover.hz, 0);
      expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(0.44);
    }
    // Shove into a blocked neighbour from a room corner cell and ensure the circle is pushed back onto the floor.
    const probes: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const corner = { cx: plan.rooms[0].x0, cy: plan.rooms[0].y0 };
    let tested = 0;
    for (const [dx, dy] of probes) {
      const nx = corner.cx + dx; const ny = corner.cy + dy;
      if (isWalkable(plan, nx, ny)) continue;
      const bx = (cellToWorldX(plan, corner.cx) + cellToWorldX(plan, nx)) / 2;
      const bz = (cellToWorldZ(plan, corner.cy) + cellToWorldZ(plan, ny)) / 2;
      const wallPos = { x: bx + dx * 0.1, z: bz + dy * 0.1 };
      resolveLevelCircle(plan, wallPos, 0.45);
      expect(isWalkable(plan, worldToCellX(plan, wallPos.x), worldToCellY(plan, wallPos.z))).toBe(true);
      tested++;
    }
    expect(tested).toBeGreaterThan(0);
  });

  it('raycasts masonry, covers and floors', () => {
    const x = plan.start.x; const z = plan.start.z;
    // Shoot towards a blocked direction: find one from the start cell.
    let hitWall = false;
    for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]] as const) {
      for (let dist = 0.5; dist < 6; dist += 0.25) {
        const hit = raycastLevel(plan, x, 1.6, z, dx, 0, dz, 40);
        if (hit && hit.kind === 'wall') { hitWall = true; break; }
      }
      if (hitWall) break;
    }
    expect(hitWall).toBe(true);
    const floorHit = raycastLevel(plan, x, 1.6, z, 0, -1, 0.001, 20);
    expect(floorHit?.kind).toBe('floor');
    expect(floorHit!.t).toBeCloseTo(1.6, 2);
    const cover = plan.colliders.find((c) => c.kind === 'box');
    if (cover) {
      const down = raycastLevel(plan, cover.x, 4, cover.z, 0, -1, 0.0001, 20);
      expect(down?.kind).toBe('cover');
      expect(down!.ny).toBe(1);
    }
  });

  it('blocks projectiles at walls, covers and the floor', () => {
    expect(projectileBlockedAt(plan, plan.start.x, 0.05, plan.start.z, 0.4)).toBe(true);
    for (const c of plan.colliders) {
      expect(projectileBlockedAt(plan, c.x, Math.min(0.8, c.h * 0.5), c.z, 0.45)).toBe(true);
    }
    // centre of start room is clear at torso height
    expect(projectileBlockedAt(plan, plan.start.x, 1.4, plan.start.z, 0.4)).toBe(false);
  });

  it('computes world/cell coordinates consistently', () => {
    expect(worldToCellX(plan, cellToWorldX(plan, 0))).toBe(0);
    expect(worldToCellY(plan, cellToWorldZ(plan, 5))).toBe(5);
    expect(worldToCellX(plan, cellToWorldX(plan, 3) + 1.4)).toBe(3);
  });
});
