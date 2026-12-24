import { PERIODS, type Period, type RoomId } from '../rules/types';
import { ROOM_RECTS } from './plan';

/** Rooms with no class each period. A class can move into one of these. */
export const EMPTY: Record<Period, readonly RoomId[]> = {
  1: ['204', '210'], 2: ['203', '210'], 3: ['207', '209', '202', '210'], 4: ['207', '101'], 5: ['205', '209'], 6: ['201', '206'], 7: ['204', '208'],
};
const SIZE: Record<string, number> = { cafeteria: 15, gym: 13, library: 5, office: 0, clinic: 0 };

/** Small repeatable random numbers, so the crowd is the same on every visit. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Classmate { seat: Record<Period, { room: RoomId; index: number }>; sway: number; dx: number; dz: number }

/** Everyone else at school. They have no names and no plans, and no rule reads them. */
export function makeCrowd(count = 112): Classmate[] {
  const random = seeded(2026);
  const people: Classmate[] = Array.from({ length: count }, () => ({
    seat: {} as Classmate['seat'], sway: random(), dx: (random() - 0.5) * 1.5, dz: (random() - 0.5) * 1.5,
  }));
  for (const p of PERIODS) {
    const seats = Object.keys(ROOM_RECTS)
      .filter((id) => !EMPTY[p].includes(id))
      .flatMap((room) => Array.from({ length: SIZE[room] ?? 7 }, (_, index) => ({ room, index })));
    // Fill every room evenly, first seats first, then deal the seats out at random.
    seats.sort((a, b) => a.index - b.index);
    const taken = seats.slice(0, count);
    for (let i = taken.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [taken[i], taken[j]] = [taken[j]!, taken[i]!];
    }
    people.forEach((person, i) => { person.seat[p] = taken[i % taken.length]!; });
  }
  return people;
}
