/**
 * The building, in units of roughly a meter. x runs west to east, z runs north
 * to south, and f is the floor: 0 is floor 1, 1 is floor 2, and anything
 * between is on the stairs.
 *
 * Each floor is a ring of corridor around a courtyard, with classrooms along
 * the north and south sides and a stairwell at each end.
 */
import type { RoomId, StairId } from '../rules/types';

export interface Rect { x0: number; x1: number; z0: number; z1: number }
export interface Spot { x: number; z: number; f: number }

const rect = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0, x1, z0, z1 });
export const OUTLINE = rect(0, 60, 0, 40);
export const COURTYARD = rect(14, 46, 15, 25);
// Slightly north of the middle of each corridor, where the front walls don't hide people.
export const NORTH = 12.7;
export const SOUTH = 26.4;
export const WEST = 12;
export const EAST = 48;
export const DOOR = 2.2;

const north = (x0: number, x1: number, z0 = 0): Rect => rect(x0, x1, z0, 11);
const south = (x0: number, x1: number): Rect => rect(x0, x1, 29, 40);

export const ROOM_RECTS: Record<RoomId, Rect & { f: 0 | 1 }> = {
  '201': { ...north(0, 12), f: 1 }, '203': { ...north(12, 24), f: 1 }, '205': { ...north(24, 36), f: 1 }, '207': { ...north(36, 48), f: 1 }, '209': { ...north(48, 60), f: 1 },
  '202': { ...south(0, 12), f: 1 }, '204': { ...south(12, 24), f: 1 }, '206': { ...south(24, 36), f: 1 }, '208': { ...south(36, 48), f: 1 }, '210': { ...south(48, 60), f: 1 },
  '101': { ...north(0, 11), f: 0 }, '103': { ...north(11, 22), f: 0 }, cafeteria: { ...north(22, 38), f: 0 }, gym: { ...north(38, 60, -7), f: 0 },
  library: { ...south(0, 14), f: 0 }, '102': { ...south(14, 24), f: 0 }, office: { ...south(32, 41), f: 0 }, clinic: { ...south(41, 50), f: 0 }, '105': { ...south(50, 60), f: 0 },
};
export const ENTRANCE = south(24, 32);
export const STAIR_RECTS: Record<StairId, Rect> = { A: rect(0, 10, 15, 25), B: rect(50, 60, 15, 25) };

export const isHall = (id: RoomId): boolean => id.startsWith('hall');

/** Where a room's door opens onto the corridor. */
export function doorOf(id: RoomId): { x: number; wall: number; hall: number; f: number } {
  const r = ROOM_RECTS[id]!;
  const isNorth = r.z1 === 11;
  return { x: r.x1 - 2.4, wall: isNorth ? 11 : 29, hall: isNorth ? NORTH : SOUTH, f: r.f };
}

/** Standing places for people the page tracks, spaced so their names don't collide. */
export function personSpot(id: RoomId, i: number): Spot {
  if (isHall(id)) return { x: 32 + i * 5, z: SOUTH, f: id === 'hall2' ? 1 : 0 };
  const r = ROOM_RECTS[id]!;
  const w = r.x1 - r.x0;
  // Kept clear of the front wall, which hides the nearest strip of floor.
  const [u, back] = ([[0.22, 5.4], [0.74, 5.2], [0.5, 4.4], [0.92, 4.2], [0.08, 4.4], [0.6, 6.6]] as const)[i % 6]!;
  return { x: r.x0 + w * u, z: r.z1 - back, f: r.f };
}

/** Places for the rest of the class, along the far side of the room. */
export function classSpot(id: RoomId, i: number): Spot {
  const r = ROOM_RECTS[id]!;
  const w = r.x1 - r.x0;
  const across = Math.max(3, Math.floor(w / 2.9));
  const row = Math.floor(i / across);
  return { x: r.x0 + ((i % across) + 0.5) * (w / across), z: r.z0 + 1.7 + row * 2.1, f: r.f };
}

// ───────── Walking ─────────

type P = readonly [x: number, z: number];
const CORNERS: P[] = [[WEST, NORTH], [EAST, NORTH], [EAST, SOUTH], [WEST, SOUTH]];
const dist = (a: P, b: P): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;
/** Two corridor points can see each other if they're on the same side of the ring. */
const sameHall = (a: P, b: P): boolean =>
  (near(a[1], b[1]) && (near(a[1], NORTH) || near(a[1], SOUTH))) || (near(a[0], b[0]) && (near(a[0], WEST) || near(a[0], EAST)));

/** Shortest way round the ring between two corridor points, never through the courtyard. */
export function along(a: P, b: P): P[] {
  if (sameHall(a, b)) return [a, b];
  let best: P[] = [];
  let shortest = Infinity;
  const walk = (path: P[], length: number): void => {
    const at = path.at(-1)!;
    if (sameHall(at, b)) {
      const total = length + dist(at, b);
      if (total < shortest) { shortest = total; best = [...path, b]; }
      return;
    }
    for (const c of CORNERS) if (!path.includes(c) && sameHall(at, c)) walk([...path, c], length + dist(at, c));
  };
  walk([a], 0);
  return best;
}

const flat = (points: P[], f: number): Spot[] => points.map(([x, z]) => ({ x, z, f }));

export const FLIGHTS = 6;
/** Turning points down a switchback stairwell, from the floor 2 door to the bottom step. */
export function stairPath(id: StairId): Spot[] {
  const r = STAIR_RECTS[id];
  const inner = id === 'A' ? r.x1 - 2.6 : r.x0 + 2.6;
  const outer = id === 'A' ? r.x0 + 2.6 : r.x1 - 2.6;
  const points: Spot[] = [{ x: inner, z: 20, f: 1 }, { x: inner, z: r.z1 - 1.5, f: 1 }];
  for (let i = 0; i < FLIGHTS; i++) {
    const x = i % 2 ? outer : inner;
    const end = i % 2 ? r.z1 - 1.5 : r.z0 + 1.5;
    if (i) points.push({ x, z: points.at(-1)!.z, f: 1 - i / FLIGHTS });
    points.push({ x, z: end, f: 1 - (i + 1) / FLIGHTS });
  }
  return points;
}

const stairHall = (id: StairId): P => [id === 'A' ? WEST : EAST, 20];

export type Exit = 'main' | StairId;
/** Where people gather, in front of the school. */
export const fieldSpot = (i: number): Spot => ({ x: 7 + (i % 24) * 2, z: 48.5 + Math.floor(i / 24) * 2.2, f: 0 });
export const planSpotOutside = (i: number): Spot => ({ x: 8 + i * 5.4, z: 45.2, f: 0 });

const leave = (exit: Exit, to: Spot): Spot[] => {
  if (exit === 'main') return [{ x: 28, z: 29, f: 0 }, { x: 28, z: 42, f: 0 }, to];
  const side = exit === 'A' ? -3.5 : 63.5;
  return [{ x: exit === 'A' ? 1 : 59, z: 20, f: 0 }, { x: side, z: 20, f: 0 }, { x: side, z: 43, f: 0 }, to];
};

/** Hall point for a spot: its room's door, or itself if it's already in a corridor. */
const hallPoint = (s: Spot, room: RoomId | null): P => {
  if (room === null || isHall(room)) {
    if ((near(s.x, WEST) || near(s.x, EAST)) && s.z >= NORTH && s.z <= SOUTH) return [s.x, s.z];
    return [s.x, Math.abs(s.z - NORTH) < Math.abs(s.z - SOUTH) ? NORTH : SOUTH];
  }
  const d = doorOf(room);
  return [d.x, d.hall];
};
const outOf = (s: Spot, room: RoomId | null): Spot[] => {
  if (room === null || isHall(room)) return [s];
  const d = doorOf(room);
  return [s, { x: d.x, z: d.wall + (d.hall === NORTH ? -1.2 : 1.2), f: s.f }];
};

export interface Place { spot: Spot; room: RoomId | null }

/** Walks between two rooms, using the nearer open stairwell when the floors differ. */
export function walk(from: Place, to: Place, open: readonly StairId[]): Spot[] {
  const a = hallPoint(from.spot, from.room);
  const b = hallPoint(to.spot, to.room);
  const start = outOf(from.spot, from.room);
  const end = outOf(to.spot, to.room).reverse();
  if (from.spot.f === to.spot.f) return [...start, ...flat(along(a, b), from.spot.f), ...end];
  // With both stairwells shut the model still has to put people somewhere, so they use A.
  const choices = (open.length ? open : (['A'] as const)).map((id) => {
    const hall = stairHall(id);
    const up = flat(along(a, hall), from.spot.f);
    const down = flat(along(hall, b), to.spot.f);
    const steps = stairPath(id);
    return [...start, ...up, ...(from.spot.f === 1 ? steps : [...steps].reverse()), ...down, ...end];
  });
  return choices.reduce((x, y) => (length(y) < length(x) ? y : x));
}

/** The way outside from a room. Upstairs that means a stairwell; downstairs, the nearest door. */
export function wayOut(from: Place, to: Spot, open: readonly StairId[], stair: StairId | null = null): Spot[] {
  const a = hallPoint(from.spot, from.room);
  const start = outOf(from.spot, from.room);
  if (from.spot.f === 1) {
    const choices = stair ? [stair] : open.length ? open : (['A'] as const);
    return choices
      .map((id) => [...start, ...flat(along(a, stairHall(id)), 1), ...stairPath(id), ...leave(id, to)])
      .reduce((x, y) => (length(y) < length(x) ? y : x));
  }
  const main = [...start, ...flat(along(a, [28, SOUTH]), 0), ...leave('main', to)];
  const ends = open.map((id) => [...start, ...flat(along(a, stairHall(id)), 0), ...leave(id, to)]);
  return [main, ...ends].reduce((x, y) => (length(y) < length(x) ? y : x));
}

/** True for a corridor point on either floor, where someone can turn round and go somewhere else. */
export const onRing = (s: Spot): boolean =>
  near(s.f % 1, 0) && ((near(s.z, NORTH) || near(s.z, SOUTH)) || ((near(s.x, WEST) || near(s.x, EAST)) && s.z > NORTH && s.z < SOUTH));

/** Beyond the edge of the model, where people who aren't at school are. */
export const STREET: Spot = { x: 28, z: 66, f: 0 };

/** From a room to the door of a stairwell on the same floor. */
export function toStairDoor(from: Place, id: StairId): Spot[] {
  const [x, z] = stairHall(id);
  return [...outOf(from.spot, from.room), ...flat(along(hallPoint(from.spot, from.room), [x, z]), from.spot.f)];
}

/** Floor distance plus a little extra for climbing. */
export const STAIR_COST = 26;
export function length(path: readonly Spot[]): number {
  let sum = 0;
  for (let i = 1; i < path.length; i++) {
    const [p, q] = [path[i - 1]!, path[i]!];
    sum += Math.hypot(p.x - q.x, p.z - q.z, (p.f - q.f) * STAIR_COST);
  }
  return sum;
}
