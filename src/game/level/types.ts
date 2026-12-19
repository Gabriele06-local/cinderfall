import type { EnemyKind } from '../config';
import type { ThemeDef } from './themes';

export const CELL = 3.0;
export const WALL_HEIGHT = 3.2;
export const COVER_LOW_HEIGHT = 1.22;
export const COVER_TALL_HEIGHT = 2.75;
export const COVER_HALF = 0.68;

export type RoomRole = 'start' | 'exit' | 'combat' | 'boss';

export interface GridPos {
  x: number;
  y: number;
}

export interface LevelRoom {
  id: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  role: RoomRole;
  isBoss: boolean;
  doorCells: number[];
}

export interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  r: number;
  h: number;
  tag: 'crystal' | 'brazier';
}

export interface BoxCollider {
  kind: 'box';
  x: number;
  z: number;
  hx: number;
  hz: number;
  h: number;
  tag: 'cover';
  coverType: 'low' | 'tall';
  cell: number;
}

export type LevelCollider = CircleCollider | BoxCollider;

export interface WallPlacement {
  x: number;
  z: number;
  rot: number;
}

export interface CoverPlacement {
  x: number;
  z: number;
  type: 'low' | 'tall';
  cell: number;
  rot: number;
}

export interface PropPlacement {
  x: number;
  z: number;
  rot: number;
  scale: number;
  cell: number;
}

export interface InlayPlacement {
  x: number;
  z: number;
  rot: number;
  scale: number;
}

export interface AccentPoint {
  x: number;
  y: number;
  z: number;
}

export interface UnitSpawn {
  kind: EnemyKind;
  boss: boolean;
  x: number;
  z: number;
  cell: number;
}

export interface SpawnGroup {
  units: UnitSpawn[];
  roomId: number;
}

export interface LevelScaling {
  hpMult: number;
  speedMult: number;
  damageMult: number;
}

export interface LevelPlan {
  level: number;
  seed: number;
  theme: ThemeDef;
  themeIndex: number;
  width: number;
  height: number;
  cellSize: number;
  /** 0 = void, 1 = room, 2 = corridor (floor everywhere > 0). */
  cells: Uint8Array;
  /** 1 where a cover block sits inside a room. */
  cover: Uint8Array;
  rooms: LevelRoom[];
  start: { cx: number; cy: number; x: number; z: number; yaw: number };
  exit: {
    cx: number;
    cy: number;
    x: number;
    z: number;
    outX: number;
    outZ: number;
    gateX: number;
    gateZ: number;
    gateRot: number;
  };
  colliders: LevelCollider[];
  floorTiles: Array<{ x: number; z: number; variant: number }>;
  walls: WallPlacement[];
  wallGlows: WallPlacement[];
  posts: Array<{ x: number; z: number; rot: number; scale: number }>;
  covers: CoverPlacement[];
  crystals: PropPlacement[];
  braziers: PropPlacement[];
  rubble: PropPlacement[];
  inlays: InlayPlacement[];
  accentPoints: AccentPoint[];
  spawnGroups: SpawnGroup[];
  spawnCandidates: Array<{ x: number; z: number; cell: number }>;
  totalEnemies: number;
  hasBoss: boolean;
  bossLevel: boolean;
  scaling: LevelScaling;
  counts: { stalkers: number; wardens: number; colossi: number; covers: number; rooms: number; floorCells: number };
}

export type TerrainKind = 'void' | 'floor' | 'cover';

export function cellIndex(plan: Pick<LevelPlan, 'width'>, gx: number, gy: number): number {
  return gy * plan.width + gx;
}

export function inBounds(plan: Pick<LevelPlan, 'width' | 'height'>, gx: number, gy: number): boolean {
  return gx >= 0 && gy >= 0 && gx < plan.width && gy < plan.height;
}

export function cellToWorldX(plan: Pick<LevelPlan, 'width' | 'cellSize'>, gx: number): number {
  return (gx - (plan.width - 1) / 2) * plan.cellSize;
}

export function cellToWorldZ(plan: Pick<LevelPlan, 'height' | 'cellSize'>, gy: number): number {
  return (gy - (plan.height - 1) / 2) * plan.cellSize;
}

export function worldToCellX(plan: Pick<LevelPlan, 'width' | 'cellSize'>, x: number): number {
  return Math.floor(x / plan.cellSize + (plan.width - 1) / 2 + 0.5);
}

export function worldToCellY(plan: Pick<LevelPlan, 'height' | 'cellSize'>, z: number): number {
  return Math.floor(z / plan.cellSize + (plan.height - 1) / 2 + 0.5);
}

export function isWalkable(plan: Pick<LevelPlan, 'cells' | 'width' | 'height'>, gx: number, gy: number): boolean {
  if (!inBounds(plan, gx, gy)) return false;
  return plan.cells[gy * plan.width + gx] > 0;
}

export function dwell(plan: Pick<LevelPlan, 'cells' | 'width' | 'height'>, gx: number, gy: number): boolean {
  if (!inBounds(plan, gx, gy)) return true;
  return plan.cells[gy * plan.width + gx] === 0;
}
