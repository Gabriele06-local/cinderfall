import { seededRandom } from '../balance';
import type { EnemyKind } from '../config';
import { THEMES, getTheme } from './themes';
import type { ThemeDef } from './themes';
import {
  CELL, COVER_HALF, COVER_LOW_HEIGHT, COVER_TALL_HEIGHT,
  cellToWorldX, cellToWorldZ, inBounds,
} from './types';
import type {
  AccentPoint, BoxCollider, CircleCollider, CoverPlacement, GridPos, InlayPlacement, LevelCollider,
  LevelPlan, LevelRoom, LevelScaling, PropPlacement, SpawnGroup, UnitSpawn, WallPlacement,
} from './types';

interface Rng {
  next: () => number;
  int: (min: number, max: number) => number;
  pick: <T>(arr: T[]) => T;
  chance: (p: number) => boolean;
  shuffle: <T>(arr: T[]) => T[];
}

function makeRng(seed: number): Rng {
  const next = seededRandom(seed >>> 0);
  return {
    next,
    int: (min, max) => Math.floor(next() * (max - min + 1)) + min,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    shuffle: (arr) => {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
}

function hashSeed(level: number, seed: number): number {
  let h = (seed >>> 0) ^ Math.imul(level, 0x9e3779b1);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Public seed helper so a new attempt gives a genuinely different map. */
export function makeLevelSeed(level: number, salt: number): number {
  return hashSeed(level, salt + 0x51ed270b);
}

/** Enemy & difficulty budget for a level (pure, testable). */
export function getLevelBudget(level: number): {
  stalkers: number; wardens: number; colossi: number; bossLevel: boolean; scaling: LevelScaling;
} {
  const lv = Math.max(1, Math.floor(level));
  const stalkers = Math.min(3 + Math.round(1.35 * lv), 11);
  const wardens = lv >= 2 ? Math.min(1 + Math.floor((lv - 2) * 0.85), 6) : 0;
  const colossi = lv >= 4 ? Math.min(1 + Math.floor((lv - 4) / 3), 3) : 0;
  const bossLevel = lv >= 4 && lv % 4 === 0;
  const scaling: LevelScaling = {
    hpMult: 1 + 0.115 * (lv - 1) + 0.03 * Math.max(0, lv - 4),
    speedMult: 1 + Math.min(0.3, 0.02 * (lv - 1)),
    damageMult: 1 + Math.min(0.5, 0.024 * (lv - 1)),
  };
  return { stalkers, wardens, colossi, bossLevel, scaling };
}

/**
 * Procedurally generates a complete, validated level plan.
 * High-level rules:
 *  - non-overlapping rooms with at least one cell of masonry between them
 *  - MST corridor skeleton + extra loop corridors for tactical flanking routes
 *  - rule-based cover patterns inside rooms (never on doors, spawn pads or the boss arena centre)
 *  - all floor cells & navigation cells validated by BFS; covers that would break connectivity are removed
 *  - grouped enemy encounters placed only in valid, reachable, non-cover cells outside the start room
 */
export function generateLevel(level: number, seed: number): LevelPlan {
  const lv = Math.max(1, Math.floor(level));
  const themeIndex = (lv - 1) % THEMES.length;
  const theme = getTheme(lv);
  const rng = makeRng(hashSeed(lv, seed));
  const budget = getLevelBudget(lv);

  // ------------------------------------------------------------ grid size
  let W: number;
  let H: number;
  if (budget.bossLevel) {
    W = 17; H = 17;
  } else {
    W = 15; H = 15;
  }
  const cells = new Uint8Array(W * H);
  const cover = new Uint8Array(W * H);

  const idx = (x: number, y: number) => y * W + x;
  const rectCells = (r: { x0: number; y0: number; x1: number; y1: number }): number[] => {
    const out: number[] = [];
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) out.push(idx(x, y));
    return out;
  };
  const overlaps = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }, margin = 1): boolean =>
    a.x0 - margin <= b.x1 && a.x1 + margin >= b.x0 && a.y0 - margin <= b.y1 && a.y1 + margin >= b.y0;

  // ------------------------------------------------------------ rooms
  const rooms: LevelRoom[] = [];
  const addRoom = (x0: number, y0: number, w: number, h: number, role: LevelRoom['role'], isBoss = false): LevelRoom => {
    const x1 = x0 + w - 1;
    const y1 = y0 + h - 1;
    const room: LevelRoom = {
      id: rooms.length, x0, y0, x1, y1, w, h,
      cx: Math.floor((x0 + x1) / 2), cy: Math.floor((y0 + y1) / 2),
      role, isBoss, doorCells: [],
    };
    rooms.push(room);
    return room;
  };

  const fits = (x0: number, y0: number, w: number, h: number, margin = 1): boolean => {
    if (x0 < 1 || y0 < 1 || x0 + w - 1 > W - 2 || y0 + h - 1 > H - 2) return false;
    const r = { x0, y0, x1: x0 + w - 1, y1: y0 + h - 1 };
    for (const o of rooms) if (overlaps(r, o, margin)) return false;
    return true;
  };

  // Start (top) and exit (bottom) rooms, always on opposite horizontal sides.
  // We try several deterministic layouts and keep the richest valid one (prevents unlucky room packing).
  const coreCombat = W >= 17 ? 5 : 4;
  const desiredCombat = coreCombat + 2;
  const compactPool: Array<[number, number]> = [[3, 3], [3, 3], [4, 3], [3, 4]];
  const largePool: Array<[number, number]> = [[4, 4], [4, 4], [5, 4], [4, 5]];
  let bestLayout: LevelRoom[] | null = null;
  const targetMinCombat = coreCombat;
  for (let layoutTry = 0; layoutTry < 16; layoutTry++) {
    rooms.length = 0;
    let startX = rng.int(1, 4);
    if (W <= 15) startX = Math.min(startX, 3);
    let exitX = W - 4 - startX;
    if (startX === exitX) exitX = Math.min(W - 5, exitX + 1);
    addRoom(startX, 1, 4, 3, 'start');
    addRoom(exitX, H - 4, 4, 3, 'exit');

    // Boss arena first (large, open).
    if (budget.bossLevel) {
      const bossSizes: Array<[number, number]> = [[5, 5], [5, 4], [4, 5], [4, 4]];
      let placed = false;
      for (const [bw, bh] of bossSizes) {
        for (let attempt = 0; attempt < 70 && !placed; attempt++) {
          const x0 = rng.int(1, W - bw - 2);
          const y0 = rng.int(1, H - bh - 2);
          if (fits(x0, y0, bw, bh, 1)) { addRoom(x0, y0, bw, bh, 'boss', true); placed = true; }
        }
        if (placed) break;
      }
    }
    // Phase A: compact combat rooms.
    let guard = 0;
    while (rooms.filter((r) => r.role === 'combat').length < coreCombat && guard < 150) {
      guard++;
      const size = rng.pick(compactPool);
      const x0 = rng.int(1, W - size[0] - 2);
      const y0 = rng.int(1, H - size[1] - 2);
      if (fits(x0, y0, size[0], size[1], 1)) addRoom(x0, y0, size[0], size[1], 'combat');
    }
    // Phase B: larger halls and extras while space allows.
    guard = 0;
    while (rooms.filter((r) => r.role === 'combat').length < desiredCombat && guard < 130) {
      guard++;
      const size = rng.pick(rng.chance(0.62) ? largePool : compactPool);
      const x0 = rng.int(1, W - size[0] - 2);
      const y0 = rng.int(1, H - size[1] - 2);
      if (fits(x0, y0, size[0], size[1], 1)) addRoom(x0, y0, size[0], size[1], 'combat');
    }
    const combatCount = rooms.filter((r) => r.role === 'combat').length;
    if (!bestLayout || rooms.length > bestLayout.length) {
      bestLayout = rooms.map((r) => ({ ...r, doorCells: [] }));
    }
    if (combatCount >= desiredCombat) break;
  }
  rooms.length = 0;
  for (const r of bestLayout ?? []) { r.id = rooms.length; rooms.push(r); }
  // Emergency fallback: compact 3x3 rooms when a seed is unusually tight.
  let fallbackBossPlaced = rooms.some((r) => r.isBoss);
  if (budget.bossLevel && !fallbackBossPlaced) {
    for (let attempt = 0; attempt < 160 && !fallbackBossPlaced; attempt++) {
      const x0 = rng.int(1, W - 6);
      const y0 = rng.int(1, H - 6);
      const r = { x0, y0, x1: x0 + 3, y1: y0 + 3 };
      if (!rooms.some((o) => overlaps(r, o, 1))) { addRoom(x0, y0, 4, 4, 'boss', true); fallbackBossPlaced = true; }
    }
  }
  let guardFb = 0;
  while (rooms.filter((r) => r.role === 'combat').length < targetMinCombat && guardFb < 600) {
    guardFb++;
    const x0 = rng.int(1, W - 4);
    const y0 = rng.int(1, H - 4);
    if (fits(x0, y0, 3, 3, 1)) addRoom(x0, y0, 3, 3, 'combat');
  }
  const startRoom = rooms[0];
  const exitRoomRef = rooms[1];
  const roomAt = new Int16Array(W * H).fill(-1);
  for (const r of rooms) for (const c of rectCells(r)) {
    cells[c] = 1;
    roomAt[c] = r.id;
  }

  // ------------------------------------------------------------ corridor skeleton
  const n = rooms.length;
  const centerOf = (r: LevelRoom): GridPos => ({ x: r.cx, y: r.cy });
  const edges: Array<[number, number]> = [];
  const edgeKeys = new Set<string>();
  const addEdge = (a: number, b: number) => {
    if (a === b) return;
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (edgeKeys.has(k)) return;
    edgeKeys.add(k);
    edges.push([a, b]);
  };
  // Prim's MST over Manhattan room-centre distances.
  const inTree = new Array<boolean>(n).fill(false);
  inTree[0] = true;
  while (inTree.filter(Boolean).length < n) {
    let best: { a: number; b: number; d: number } | null = null;
    for (let a = 0; a < n; a++) {
      if (!inTree[a]) continue;
      for (let b = 0; b < n; b++) {
        if (inTree[b]) continue;
        const d = Math.abs(rooms[a].cx - rooms[b].cx) + Math.abs(rooms[a].cy - rooms[b].cy);
        if (!best || d < best.d) best = { a, b, d };
      }
    }
    if (!best) break;
    inTree[best.b] = true;
    addEdge(best.a, best.b);
  }
  // Extra loops: shortest non-tree pairs (tactical flank routes).
  const loopCandidates: Array<{ a: number; b: number; d: number }> = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const k = `${a}-${b}`;
    if (edgeKeys.has(k)) continue;
    const d = Math.abs(rooms[a].cx - rooms[b].cx) + Math.abs(rooms[a].cy - rooms[b].cy);
    loopCandidates.push({ a, b, d });
  }
  loopCandidates.sort((p, q) => p.d - q.d || p.a - q.a || p.b - q.b);
  const maxLoops = Math.min(loopCandidates.length, lv >= 5 ? 3 : lv >= 3 ? 2 : 1);
  for (let i = 0; i < maxLoops; i++) {
    const e = loopCandidates[Math.floor(rng.next() * Math.min(loopCandidates.length, Math.max(i + 1, Math.min(5, loopCandidates.length))))];
    if (e) addEdge(e.a, e.b);
  }

  const carveCorridor = (a: GridPos, b: GridPos) => {
    const carveCell = (x: number, y: number) => {
      if (!inBounds({ width: W, height: H }, x, y)) return;
      const c = idx(x, y);
      if (cells[c] === 0) cells[c] = 2;
      roomAt[c] = -1;
    };
    const horizontalFirst = rng.chance(0.5);
    const carveH = (y: number, xa: number, xb: number) => {
      const [lo, hi] = xa < xb ? [xa, xb] : [xb, xa];
      for (let x = lo; x <= hi; x++) carveCell(x, y);
    };
    const carveV = (x: number, ya: number, yb: number) => {
      const [lo, hi] = ya < yb ? [ya, yb] : [yb, ya];
      for (let y = lo; y <= hi; y++) carveCell(x, y);
    };
    if (horizontalFirst) {
      carveH(a.y, a.x, b.x);
      carveV(b.x, a.y, b.y);
    } else {
      carveV(a.x, a.y, b.y);
      carveH(b.y, a.x, b.x);
    }
  };
  // Carve longer corridors first so short links can reuse them; choose centre lines.
  const sortedEdges = edges.slice().sort((e1, e2) => {
    const d1 = Math.abs(rooms[e1[0]].cx - rooms[e1[1]].cx) + Math.abs(rooms[e1[0]].cy - rooms[e1[1]].cy);
    const d2 = Math.abs(rooms[e2[0]].cx - rooms[e2[1]].cx) + Math.abs(rooms[e2[0]].cy - rooms[e2[1]].cy);
    return d2 - d1;
  });
  for (const [a, b] of sortedEdges) carveCorridor(centerOf(rooms[a]), centerOf(rooms[b]));

  // ------------------------------------------------------------ doors & buffers
  const doorCellsAll = new Set<number>();
  const doorBuffer = new Set<number>();
  const dirs4: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const r of rooms) {
    const doors: number[] = [];
    for (const c of rectCells(r)) {
      const x = c % W;
      const y = Math.floor(c / W);
      let isDoor = false;
      for (const [dx, dy] of dirs4) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds({ width: W, height: H }, nx, ny)) continue;
        const nc = idx(nx, ny);
        if (cells[nc] === 2 && roomAt[nc] === -1) {
          isDoor = true;
          doorBuffer.add(nc);
        }
      }
      if (isDoor) {
        doors.push(c);
        doorCellsAll.add(c);
        doorBuffer.add(c);
      }
    }
    r.doorCells = doors;
    // Inner buffer: cells of the room touching a door cell keep a clear apron.
    for (const c of doors) {
      const x = c % W;
      const y = Math.floor(c / W);
      for (const [dx, dy] of dirs4) {
        const nx = x + dx;
        const ny = y + dy;
        if (inBounds({ width: W, height: H }, nx, ny) && roomAt[idx(nx, ny)] === r.id) doorBuffer.add(idx(nx, ny));
      }
    }
  }

  const isWalk = (x: number, y: number): boolean => inBounds({ width: W, height: H }, x, y) && cells[idx(x, y)] > 0;
  const walkable = (c: number): boolean => cells[c] > 0;

  // ------------------------------------------------------------ start / exit / BFS faces
  const start = startRoom;
  const startWorldX = cellToWorldX({ width: W, cellSize: CELL }, start.cx);
  const startWorldZ = cellToWorldZ({ height: H, cellSize: CELL }, start.cy);
  const exitWorldX = cellToWorldX({ width: W, cellSize: CELL }, exitRoomRef.cx);
  const exitWorldZ = cellToWorldZ({ height: H, cellSize: CELL }, exitRoomRef.cy);

  // Distance from exit to all floor cells (gives start facing + spawn-distance rules).
  const distFromExit = new Int32Array(W * H).fill(-1);
  {
    const q: number[] = [idx(exitRoomRef.cx, exitRoomRef.cy)];
    distFromExit[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      const x = c % W;
      const y = Math.floor(c / W);
      for (const [dx, dy] of dirs4) {
        const nx = x + dx;
        const ny = y + dy;
        if (!isWalk(nx, ny)) continue;
        const nc = idx(nx, ny);
        if (distFromExit[nc] !== -1) continue;
        distFromExit[nc] = distFromExit[c] + 1;
        q.push(nc);
      }
    }
  }
  // Start yaw: face the doorway of the start room along the shortest path to the exit.
  let startYaw = 0;
  {
    const sc = idx(start.cx, start.cy);
    const ec = idx(exitRoomRef.cx, exitRoomRef.cy);
    const parent = new Int32Array(W * H).fill(-1);
    parent[sc] = sc;
    const q: number[] = [sc];
    for (let h = 0; h < q.length && parent[ec] === -1; h++) {
      const c = q[h];
      const x = c % W;
      const y = Math.floor(c / W);
      for (const [dx, dy] of dirs4) {
        const nx = x + dx; const ny = y + dy;
        if (!isWalk(nx, ny)) continue;
        const nc = idx(nx, ny);
        if (parent[nc] !== -1) continue;
        parent[nc] = c;
        q.push(nc);
      }
    }
    if (parent[ec] !== -1) {
      const path: number[] = [];
      for (let c = ec; c !== sc; c = parent[c]) path.push(c);
      path.push(sc);
      path.reverse();
      // Last path cell still inside the start room is the doorway cell.
      let doorCell = sc;
      for (const c of path) {
        const cx = c % W; const cy = Math.floor(c / W);
        if (cx >= start.x0 && cx <= start.x1 && cy >= start.y0 && cy <= start.y1) doorCell = c;
        else break;
      }
      const dx = (doorCell % W) - start.cx;
      const dy = Math.floor(doorCell / W) - start.cy;
      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy);
        startYaw = Math.atan2(-dx / len, -dy / len);
      }
    }
  }
  // Distance from start (used for spawn placement).
  const distFromStart = new Int32Array(W * H).fill(-1);
  {
    const q: number[] = [idx(start.cx, start.cy)];
    distFromStart[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      const x = c % W;
      const y = Math.floor(c / W);
      for (const [dx, dy] of dirs4) {
        const nx = x + dx; const ny = y + dy;
        if (!isWalk(nx, ny)) continue;
        const nc = idx(nx, ny);
        if (distFromStart[nc] !== -1) continue;
        distFromStart[nc] = distFromStart[c] + 1;
        q.push(nc);
      }
    }
  }

  // Exit gateway direction: choose a cardinal direction (deterministic per seed).
  const outDirs: Array<[number, number]> = [[0, -1], [0, 1], [1, 0], [-1, 0]];
  const out = rng.pick(outDirs);
  const outX = out[0];
  const outZ = out[1];
  const gateX = exitWorldX + outX * 1.04;
  const gateZ = exitWorldZ + outZ * 1.04;
  const gateRot = Math.atan2(-outX, -outZ);

  // ------------------------------------------------------------ covers (rule-based patterns)
  const forbiddenCover = new Set<number>();
  const exitIdx = idx(exitRoomRef.cx, exitRoomRef.cy);
  const startIdx = idx(start.cx, start.cy);
  void exitIdx; void startIdx;
  for (const r of rooms) {
    for (const c of rectCells(r)) {
      const x = c % W; const y = Math.floor(c / W);
      if (r.role === 'start') forbiddenCover.add(c);
      if (c === idx(r.cx, r.cy) || doorBuffer.has(c) || doorCellsAll.has(c)) forbiddenCover.add(c);
      if (r.role === 'exit') {
        if (Math.abs(x - exitRoomRef.cx) + Math.abs(y - exitRoomRef.cy) <= 1) forbiddenCover.add(c);
      }
      if (r.isBoss) {
        if (Math.abs(x - r.cx) <= 1 && Math.abs(y - r.cy) <= 1) forbiddenCover.add(c);
      }
    }
  }
  const covers: CoverPlacement[] = [];
  const coverOccupied = new Set<number>();
  const validCoverCell = (r: LevelRoom, x: number, y: number): boolean => {
    if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) return false;
    const c = idx(x, y);
    if (forbiddenCover.has(c) || coverOccupied.has(c) || cover[c]) return false;
    return true;
  };
  const placeCover = (r: LevelRoom, x: number, y: number, forceLow = false) => {
    const c = idx(x, y);
    cover[c] = 1;
    coverOccupied.add(c);
    let type: 'low' | 'tall' = 'low';
    if (!forceLow && !r.isBoss && r.role !== 'exit' && lv >= 3 && r.w * r.h >= 12 && rng.chance(0.3)) type = 'tall';
    // Never allow two tall covers to turn a small room into a maze.
    if (type === 'tall' && covers.filter((cv) => Math.floor(cv.cell / W) >= r.y0 && Math.floor(cv.cell / W) <= r.y1 && (cv.cell % W) >= r.x0 && (cv.cell % W) <= r.x1 && cv.type === 'tall').length >= 1) type = 'low';
    covers.push({
      x: cellToWorldX({ width: W, cellSize: CELL }, x),
      z: cellToWorldZ({ height: H, cellSize: CELL }, y),
      type, cell: c, rot: 0,
    });
  };

  for (const r of rooms) {
    if (r.role === 'start') continue;
    const area = r.w * r.h;
    let target: number;
    if (r.role === 'exit') target = 1;
    else if (r.isBoss) target = r.w >= 5 && r.h >= 5 ? 3 : 2;
    else target = Math.max(1, Math.min(3, Math.floor(area / 8)));
    if (lv <= 1) target = Math.min(target, area >= 16 ? 2 : 1);
    if (r.isBoss) target = Math.min(target, 3);

    const ox = r.cx; const oy = r.cy;
    const pairPatterns: Array<Array<[number, number]>> = [];
    const singlePatterns: Array<[number, number]> = [];
    if (r.isBoss) {
      const ring: Array<[number, number]> = [[-2, -1], [2, 1], [-2, 1], [2, -1], [-1, -2], [1, 2], [-1, 2], [1, -2], [0, -2], [0, 2], [-2, 0], [2, 0]];
      pairPatterns.push([[-2, -1], [2, 1]], [[-2, 1], [2, -1]], [[-1, -2], [1, 2]], [[-1, 2], [1, -2]], [[-2, 0], [2, 0]], [[0, -2], [0, 2]]);
      singlePatterns.push(...ring);
    } else {
      if (r.w >= 4) pairPatterns.push([[-1, 0], [1, 0]]);
      if (r.h >= 4) pairPatterns.push([[0, -1], [0, 1]]);
      if (r.w >= 4 && r.h >= 4) {
        pairPatterns.push([[-1, -1], [1, 1]], [[-1, 1], [1, -1]]);
      }
      if (r.w >= 5) pairPatterns.push([[-2, 0], [2, 0]]);
      if (r.h >= 5) pairPatterns.push([[0, -2], [0, 2]]);
      if (r.w >= 4 && r.h >= 4) pairPatterns.push([[-1, 0], [0, 1]], [[1, 0], [0, -1]], [[-1, 0], [0, -1]], [[1, 0], [0, 1]]);
      singlePatterns.push([-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1], [-2, 0], [2, 0], [0, -2], [0, 2]);
    }
    let placed = 0;
    const chosenOffsets: Array<[number, number]> = [];
    const shuffledPairs = rng.shuffle(pairPatterns);
    for (const pair of shuffledPairs) {
      if (placed >= target - 1) break;
      const ok = pair.every(([dx, dy]) => validCoverCell(r, ox + dx, oy + dy) && !chosenOffsets.some(([cx2, cy2]) => Math.abs(cx2 - dx) + Math.abs(cy2 - dy) === 0));
      if (ok) {
        for (const [dx, dy] of pair) {
          placeCover(r, ox + dx, oy + dy);
          chosenOffsets.push([dx, dy]);
          placed++;
        }
      }
    }
    if (placed < target) {
      for (const [dx, dy] of rng.shuffle(singlePatterns)) {
        if (placed >= target) break;
        if (!validCoverCell(r, ox + dx, oy + dy)) continue;
        if (chosenOffsets.some(([cx2, cy2]) => cx2 === dx && cy2 === dy)) continue;
        if (chosenOffsets.some(([cx2, cy2]) => Math.abs(cx2 - dx) + Math.abs(cy2 - dy) <= 1)) continue;
        // In the boss room keep the outer ring clean and never block the centre cross.
        if (r.isBoss && Math.max(Math.abs(dx), Math.abs(dy)) < 2) continue;
        placeCover(r, ox + dx, oy + dy);
        chosenOffsets.push([dx, dy]);
        placed++;
      }
    }
  }

  // Cover validation loop: the nav grid treats cover cells as blocked for enemies.
  const navConnected = (): boolean => {
    const seen = new Uint8Array(W * H);
    const s = idx(start.cx, start.cy);
    if (cover[s]) return false;
    const q: number[] = [s];
    seen[s] = 1;
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      const x = c % W; const y = Math.floor(c / W);
      for (const [dx, dy] of dirs4) {
        const nx = x + dx; const ny = y + dy;
        if (!isWalk(nx, ny)) continue;
        const nc = idx(nx, ny);
        if (seen[nc] || cover[nc]) continue;
        seen[nc] = 1;
        q.push(nc);
      }
    }
    for (const r of rooms) if (!seen[idx(r.cx, r.cy)]) return false;
    return !!seen[idx(exitRoomRef.cx, exitRoomRef.cy)];
  };
  let safety = 0;
  while (!navConnected() && covers.length > 0 && safety < 80) {
    safety++;
    const removed = covers.pop();
    if (removed) { cover[removed.cell] = 0; coverOccupied.delete(removed.cell); }
  }

  // ------------------------------------------------------------ walls, glows, posts
  const walls: WallPlacement[] = [];
  const wallGlows: WallPlacement[] = [];
  let glowCursor = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!walkable(idx(x, y))) continue;
      const wx = cellToWorldX({ width: W, cellSize: CELL }, x);
      const wz = cellToWorldZ({ height: H, cellSize: CELL }, y);
      for (const [dx, dy] of dirs4) {
        if (isWalk(x + dx, y + dy)) continue;
        const px = wx + dx * CELL * 0.5;
        const pz = wz + dy * CELL * 0.5;
        const rot = dx !== 0 ? Math.PI / 2 : 0;
        walls.push({ x: px, z: pz, rot });
        glowCursor++;
        // Regular accent rhythm; deterministic on level/seed so layouts stay readable.
        const wantGlow = (glowCursor % 4 === 0 && rng.chance(0.8)) || (glowCursor % 9 === 0);
        if (wantGlow) {
          wallGlows.push({ x: wx + dx * (CELL * 0.5 - 0.01), z: wz + dy * (CELL * 0.5 - 0.01), rot: Math.atan2(-dx, -dy) });
        }
      }
    }
  }

  const posts: Array<{ x: number; z: number; rot: number; scale: number }> = [];
  for (const r of rooms) {
    const corners: Array<{ ox: number; oy: number; sx: number; sy: number }> = [
      { ox: r.x0, oy: r.y0, sx: -1, sy: -1 },
      { ox: r.x1, oy: r.y0, sx: 1, sy: -1 },
      { ox: r.x0, oy: r.y1, sx: -1, sy: 1 },
      { ox: r.x1, oy: r.y1, sx: 1, sy: 1 },
    ];
    for (const cn of corners) {
      // Only when both outward neighbours and the outer diagonal are masonry (so corridors are never blocked).
      const ax = cn.ox + cn.sx; const ay = cn.oy;
      const bx = cn.ox; const by = cn.oy + cn.sy;
      const cx = cn.ox + cn.sx; const cy = cn.oy + cn.sy;
      if (isWalk(ax, ay) || isWalk(bx, by) || isWalk(cx, cy)) continue;
      const wx = cellToWorldX({ width: W, cellSize: CELL }, cn.ox) + cn.sx * (CELL * 0.5 - 0.24);
      const wz = cellToWorldZ({ height: H, cellSize: CELL }, cn.oy) + cn.sy * (CELL * 0.5 - 0.24);
      posts.push({ x: wx, z: wz, rot: 0, scale: 1 });
    }
  }

  // ------------------------------------------------------------ decorative props, braziers, inlays
  const usedPropCells = new Set<number>(doorBuffer);
  covers.forEach((c) => usedPropCells.add(c.cell));
  const crystals: PropPlacement[] = [];
  const braziers: PropPlacement[] = [];
  const rubble: PropPlacement[] = [];
  const inlays: InlayPlacement[] = [];
  const colliders: LevelCollider[] = [];
  const accentPoints: AccentPoint[] = [];

  covers.forEach((c) => {
    const boxCol: BoxCollider = {
      kind: 'box', x: c.x, z: c.z, hx: COVER_HALF, hz: COVER_HALF,
      h: c.type === 'low' ? COVER_LOW_HEIGHT : COVER_TALL_HEIGHT, tag: 'cover', coverType: c.type, cell: c.cell,
    };
    colliders.push(boxCol);
  });

  const boundaryProps = (r: LevelRoom): Array<{ cell: number; x: number; z: number; dx: number; dy: number }> => {
    const out: Array<{ cell: number; x: number; z: number; dx: number; dy: number }> = [];
    for (const c of rectCells(r)) {
      if (usedPropCells.has(c) || cover[c]) continue;
      const x = c % W; const y = Math.floor(c / W);
      if (c === idx(r.cx, r.cy)) continue;
      // keep pads and gates clear
      if (r.role === 'exit' && Math.abs(x - exitRoomRef.cx) + Math.abs(y - exitRoomRef.cy) <= 1) continue;
      if (r.role === 'start' && Math.abs(x - start.cx) + Math.abs(y - start.cy) <= 1) continue;
      const blockedDirs = dirs4.filter(([dx, dy]) => !isWalk(x + dx, y + dy));
      if (!blockedDirs.length) continue;
      const [dx, dy] = rng.pick(blockedDirs);
      const wx = cellToWorldX({ width: W, cellSize: CELL }, x) + dx * 1.02;
      const wz = cellToWorldZ({ height: H, cellSize: CELL }, y) + dy * 1.02;
      // avoid pads/gate frames
      if (Math.hypot(wx - startWorldX, wz - startWorldZ) < 1.85) continue;
      if (Math.hypot(wx - exitWorldX, wz - exitWorldZ) < 1.75) continue;
      if (Math.hypot(wx - gateX, wz - gateZ) < 1.45 && r.role === 'exit') continue;
      out.push({ cell: c, x: wx, z: wz, dx, dy });
    }
    return rng.shuffle(out);
  };

  // Floor inlays in combat room centres (boss room gets a larger sigil).
  for (const r of rooms) {
    if (r.role === 'combat' || r.isBoss) {
      const c = idx(r.cx, r.cy);
      if (!cover[c]) {
        inlays.push({
          x: cellToWorldX({ width: W, cellSize: CELL }, r.cx),
          z: cellToWorldZ({ height: H, cellSize: CELL }, r.cy),
          rot: rng.int(0, 3) * Math.PI / 2,
          scale: r.isBoss ? 1.65 : r.w * r.h >= 20 ? 1.25 : 1.0,
        });
      }
    }
  }
  // Start & exit room small inlays as secondary accents
  for (const r of [startRoom, exitRoomRef]) {
    const p = boundaryProps(r)[0];
    if (p) {
      inlays.push({ x: p.x - p.dx * 0.25, z: p.z - p.dy * 0.25, rot: 0.4, scale: 0.62 });
    }
  }

  // Braziers: one per priority room up to 4, used as light anchors + fire emitters.
  const brazierRoomOrder = [startRoom, exitRoomRef, ...rooms.filter((r) => r.role === 'combat').sort((a, b) => b.w * b.h - a.w * a.h || a.id - b.id)].concat(rooms.filter((r) => r.isBoss));
  const uniqueBrazierRooms: LevelRoom[] = [];
  for (const r of brazierRoomOrder) if (!uniqueBrazierRooms.includes(r)) uniqueBrazierRooms.push(r);
  for (const r of uniqueBrazierRooms) {
    if (braziers.length >= 4) break;
    const candidates = boundaryProps(r);
    const spot = candidates.find((p) => !usedPropCells.has(p.cell) && !crystals.some((cr) => cr.cell === p.cell) && !braziers.some((b) => b.cell === p.cell));
    if (!spot) continue;
    // keep a little distance from other braziers
    if (braziers.some((b) => Math.hypot(b.x - spot.x, b.z - spot.z) < 3.4)) continue;
    const scale = rng.int(0, 2) === 0 ? 1.08 : 1.0;
    const placement: PropPlacement = { x: spot.x, z: spot.z, rot: rng.int(0, 3) * Math.PI / 2, scale, cell: spot.cell };
    braziers.push(placement);
    usedPropCells.add(spot.cell);
    accentPoints.push({ x: spot.x, z: spot.z, y: 1.86 * scale });
    const circle: CircleCollider = { kind: 'circle', x: spot.x, z: spot.z, r: 0.56 * scale, h: 1.6, tag: 'brazier' };
    colliders.push(circle);
  }
  // Guarantee at least two accent lights even on unlucky tight layouts.
  if (braziers.length < 2) {
    for (const r of [startRoom, exitRoomRef, ...rooms]) {
      if (braziers.length >= 2) break;
      const spot = boundaryProps(r).find((p) => !braziers.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 2.0));
      if (!spot) continue;
      const placement: PropPlacement = { x: spot.x, z: spot.z, rot: 0, scale: 1, cell: spot.cell };
      braziers.push(placement);
      usedPropCells.add(spot.cell);
      accentPoints.push({ x: placement.x, z: placement.z, y: 1.86 });
      colliders.push({ kind: 'circle', x: placement.x, z: placement.z, r: 0.56, h: 1.6, tag: 'brazier' });
    }
  }

  // Crystals: 1-2 per room, along walls, with a small collider.
  let crystalCount = 0;
  for (const r of rooms) {
    if (crystalCount >= 10) break;
    const want = r.isBoss ? 2 : 1;
    let placedC = 0;
    for (const spot of boundaryProps(r)) {
      if (placedC >= want || crystalCount >= 10) break;
      if (usedPropCells.has(spot.cell)) continue;
      if (crystals.some((cr) => Math.hypot(cr.x - spot.x, cr.z - spot.z) < 2.2)) continue;
      if (braziers.some((b) => Math.hypot(b.x - spot.x, b.z - spot.z) < 2.6)) continue;
      const scale = rng.int(75, 120) / 100;
      crystals.push({ x: spot.x, z: spot.z, rot: rng.int(0, 7) * Math.PI / 4, scale, cell: spot.cell });
      usedPropCells.add(spot.cell);
      crystalCount++;
      placedC++;
      const circle: CircleCollider = { kind: 'circle', x: spot.x, z: spot.z, r: 0.38 * scale, h: 1.5 * scale, tag: 'crystal' };
      colliders.push(circle);
    }
  }

  // Rubble (purely decorative, no collision) along the walls.
  for (const r of rooms) {
    let placedR = 0;
    for (const spot of boundaryProps(r)) {
      if (placedR >= 2) break;
      if (rng.chance(0.35)) continue;
      if (usedPropCells.has(spot.cell) || rubble.some((rb) => rb.cell === spot.cell)) continue;
      const scale = rng.int(70, 115) / 100;
      rubble.push({ x: spot.x, z: spot.z, rot: rng.int(0, 3) * Math.PI / 2 + 0.2, scale, cell: spot.cell });
      placedR++;
    }
  }

  // ------------------------------------------------------------ enemies & encounter groups
  const { stalkers, wardens, colossi, bossLevel, scaling } = budget;
  const hasBoss = bossLevel && colossi > 0;
  const total = stalkers + wardens + colossi;
  const numGroups = Math.min(6, Math.max(2, Math.round(total / 3.6)));
  const groupKinds: Array<Array<{ kind: EnemyKind; boss: boolean }>> = Array.from({ length: numGroups }, () => []);

  // Colossi go to the last groups (boss in the final group).
  for (let i = 0; i < colossi; i++) {
    const isBoss = hasBoss && i === 0;
    const targetGroup = numGroups - 1 - (i % numGroups);
    groupKinds[Math.max(0, targetGroup)].push({ kind: 'colossus', boss: isBoss });
  }
  // Wardens spread across groups.
  for (let i = 0; i < wardens; i++) {
    let gi = i % numGroups;
    for (let tries = 0; tries < numGroups && groupKinds[gi].length >= 4; tries++) gi = (gi + 1) % numGroups;
    groupKinds[gi].push({ kind: 'warden', boss: false });
  }
  // Stalkers fill from the first group onward (front-loaded pressure early, casters later).
  let sg = 0;
  for (let i = 0; i < stalkers; i++) {
    let tries = 0;
    while (groupKinds[sg].length >= 4 && tries < numGroups * 2) { sg = (sg + 1) % numGroups; tries++; }
    if (groupKinds[sg].length >= 4) {
      // Should not happen with the chosen caps; fall back to the group with the fewest units.
      let best = 0;
      for (let g = 1; g < numGroups; g++) if (groupKinds[g].length < groupKinds[best].length) best = g;
      groupKinds[best].push({ kind: 'stalker', boss: false });
    } else {
      groupKinds[sg].push({ kind: 'stalker', boss: false });
      sg = (sg + 1) % numGroups;
    }
  }
  // Boss must be in the last group and last group not empty.
  let bossIdxGroup = -1;
  for (let g = 0; g < groupKinds.length; g++) if (groupKinds[g].some((u) => u.boss)) bossIdxGroup = g;
  if (hasBoss && bossIdxGroup >= 0 && bossIdxGroup !== numGroups - 1) {
    [groupKinds[bossIdxGroup], groupKinds[numGroups - 1]] = [groupKinds[numGroups - 1], groupKinds[bossIdxGroup]];
  }

  // Rooms eligible for spawning (boss room only for the boss group; exit room allowed).
  const bossRoom = rooms.find((r) => r.isBoss) ?? null;
  const spawnRooms = rooms.filter((r) => r.role !== 'start' && !r.isBoss);
  const combatRooms = spawnRooms.filter((r) => r.role === 'combat');
  const regularRoomPool = (combatRooms.length ? combatRooms : spawnRooms).slice();
  const shuffledRooms = rng.shuffle(regularRoomPool.length ? regularRoomPool : rooms.filter((r) => r.role !== 'start' && !r.isBoss));

  const usedSpawnCells = new Set<number>();
  const spawnCandidates: Array<{ x: number; z: number; cell: number }> = [];
  const cellAllowedForSpawn = (c: number, forBoss = false): boolean => {
    if (!walkable(c) || cover[c] || doorBuffer.has(c) || doorCellsAll.has(c) || usedSpawnCells.has(c)) return false;
    const x = c % W; const y = Math.floor(c / W);
    if (x === exitRoomRef.cx && y === exitRoomRef.cy) return false;
    if (Math.abs(x - exitRoomRef.cx) + Math.abs(y - exitRoomRef.cy) <= 1) return false;
    const dStart = distFromStart[c];
    if (dStart < 0) return false;
    if (!forBoss && dStart < 4) return false;
    if (forBoss && x === bossRoom?.cx && y === bossRoom?.cy) return true;
    return true;
  };
  const allOpenSpawnCells: number[] = [];
  for (let c = 0; c < W * H; c++) if (cellAllowedForSpawn(c)) allOpenSpawnCells.push(c);

  const spawnGroups: SpawnGroup[] = [];
  const counts = { stalkers: 0, wardens: 0, colossi: 0 };
  for (let g = 0; g < groupKinds.length; g++) {
    const units = groupKinds[g].filter(Boolean);
    if (!units.length) continue;
    const isBossGroup = units.some((u) => u.boss);
    let room: LevelRoom | undefined;
    if (isBossGroup) room = bossRoom ?? shuffledRooms[0] ?? exitRoomRef;
    else {
      // choose a non-boss room with free cells, cycling through the shuffled pool
      for (let tries = 0; tries < shuffledRooms.length; tries++) {
        const cand = shuffledRooms[(g + tries) % shuffledRooms.length];
        if (cand.isBoss) continue;
        const free = rectCells(cand).filter((c) => cellAllowedForSpawn(c));
        if (free.length >= units.length) { room = cand; break; }
      }
      if (!room) room = shuffledRooms.find((r) => !r.isBoss) ?? exitRoomRef;
    }
    const roomCells = rectCells(room);
    let pool = roomCells.filter((c) => cellAllowedForSpawn(c) && !(c === idx(room!.cx, room!.cy)));
    if (isBossGroup && bossRoom) {
      pool = rectCells(bossRoom).filter((c) => cellAllowedForSpawn(c));
    }
    // Prefer cells farther from the start for regular groups.
    pool.sort((a, b) => distFromStart[b] - distFromStart[a]);
    const nonBossPool = rng.shuffle(pool);
    const placedUnits: UnitSpawn[] = [];
    for (const u of units) {
      let cell = -1;
      if (u.boss && bossRoom) {
        cell = idx(bossRoom.cx, bossRoom.cy);
      } else if (isBossGroup && bossRoom && room === bossRoom) {
        cell = nonBossPool.find((c) => c !== idx(bossRoom.cx, bossRoom.cy)) ?? -1;
        if (cell >= 0) { nonBossPool.splice(nonBossPool.indexOf(cell), 1); }
      } else {
        cell = nonBossPool.pop() ?? -1;
      }
      if (cell < 0) {
        // fallback: any open cell in the level far from the used ones
        cell = allOpenSpawnCells.find((c) => !usedSpawnCells.has(c)) ?? idx(room!.cx, room!.cy);
      }
      usedSpawnCells.add(cell);
      const cx = cell % W; const cy = Math.floor(cell / W);
      let x = cellToWorldX({ width: W, cellSize: CELL }, cx);
      let z = cellToWorldZ({ height: H, cellSize: CELL }, cy);
      if (!u.boss) {
        x += (rng.next() - 0.5) * 0.5;
        z += (rng.next() - 0.5) * 0.5;
      }
      placedUnits.push({ kind: u.kind, boss: u.boss, x, z, cell });
      if (u.kind === 'stalker') counts.stalkers++;
      else if (u.kind === 'warden') counts.wardens++;
      else counts.colossi++;
    }
    spawnGroups.push({ units: placedUnits, roomId: room.id });
  }
  // If any group failed to receive a cell and we somehow had fewer units, counts reflect actual.
  const actualTotal = counts.stalkers + counts.wardens + counts.colossi;

  for (const c of allOpenSpawnCells) {
    if (usedSpawnCells.has(c)) continue;
    const cx = c % W; const cy = Math.floor(c / W);
    spawnCandidates.push({ x: cellToWorldX({ width: W, cellSize: CELL }, cx), z: cellToWorldZ({ height: H, cellSize: CELL }, cy), cell: c });
  }

  // ------------------------------------------------------------ floors & final assembly
  const floorTiles: Array<{ x: number; z: number; variant: number }> = [];
  let floorCells = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!walkable(idx(x, y))) continue;
      floorCells++;
      const h = (Math.imul(x + 17, 73856093) ^ Math.imul(y + 31, 19349663) ^ Math.imul(lv, 83492791)) >>> 0;
      floorTiles.push({
        x: cellToWorldX({ width: W, cellSize: CELL }, x),
        z: cellToWorldZ({ height: H, cellSize: CELL }, y),
        variant: h % 3,
      });
    }
  }

  const plan: LevelPlan = {
    level: lv,
    seed: seed >>> 0,
    theme,
    themeIndex,
    width: W,
    height: H,
    cellSize: CELL,
    cells,
    cover,
    rooms,
    start: { cx: start.cx, cy: start.cy, x: startWorldX, z: startWorldZ, yaw: startYaw },
    exit: {
      cx: exitRoomRef.cx, cy: exitRoomRef.cy, x: exitWorldX, z: exitWorldZ,
      outX, outZ, gateX, gateZ, gateRot,
    },
    colliders,
    floorTiles,
    walls,
    wallGlows,
    posts,
    covers,
    crystals,
    braziers,
    rubble,
    inlays,
    accentPoints,
    spawnGroups,
    spawnCandidates,
    totalEnemies: actualTotal,
    hasBoss,
    bossLevel,
    scaling,
    counts: {
      stalkers: counts.stalkers, wardens: counts.wardens, colossi: counts.colossi,
      covers: covers.length, rooms: rooms.length, floorCells,
    },
  };
  return plan;
}

export type { ThemeDef };
