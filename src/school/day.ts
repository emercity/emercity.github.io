import type { Assignment, Day, Period, RoomId, StaffId, StairId } from '../rules/types';
import { SCHOOL } from './school';

/** What a visitor has changed about the day. Any adult, stairwell or class can change. */
export interface Changes {
  out: readonly StaffId[];
  closed: readonly StairId[];
  moves: readonly { period: Period; from: RoomId; to: RoomId }[];
  crutches: boolean;
}
export const NO_CHANGES: Changes = { out: [], closed: [], moves: [], crutches: false };

/** Ready-made changes for visitors who want somewhere to start. */
export const CHANGES = {
  ortiz: 'Ms. Ortiz is out sick',
  stairwell: 'Stairwell B is closed',
  move: 'Third period moves upstairs',
  crutches: 'A student comes back on crutches',
} as const;
export type ChangeId = keyof typeof CHANGES;
export const CHANGE_IDS = Object.keys(CHANGES) as ChangeId[];

const THIRD_PERIOD = { period: 3, from: '105', to: '209' } as const;

export function isOn(c: Changes, id: ChangeId): boolean {
  if (id === 'ortiz') return c.out.includes('ortiz');
  if (id === 'stairwell') return c.closed.includes('B');
  if (id === 'move') return c.moves.some((m) => m.period === 3 && m.from === '105');
  return c.crutches;
}

export function turn(c: Changes, id: ChangeId, on: boolean): Changes {
  if (id === 'ortiz') return setOut(c, 'ortiz', on);
  if (id === 'stairwell') return setClosed(c, 'B', on);
  if (id === 'crutches') return { ...c, crutches: on };
  const rest = c.moves.filter((m) => !(m.period === 3 && m.from === '105'));
  return { ...c, moves: on ? [...rest, THIRD_PERIOD] : rest };
}

export const setOut = (c: Changes, id: StaffId, on: boolean): Changes => ({ ...c, out: [...c.out.filter((x) => x !== id), ...(on ? [id] : [])] });
export const setClosed = (c: Changes, id: StairId, on: boolean): Changes => ({ ...c, closed: [...c.closed.filter((x) => x !== id), ...(on ? [id] : [])] });

/**
 * The day's facts for a set of changes. Changes only edit facts. Nothing here
 * says whose plan breaks: that comes from the rules.
 */
export function dayFrom(c: Changes, assignments: readonly Assignment[] = []): Day {
  const ortizOut = c.out.includes('ortiz');
  const here = Object.fromEntries(SCHOOL.staff.map((s) => [s.id, !c.out.includes(s.id)]));
  return {
    // Mr. Gray only comes in when Ms. Ortiz is out.
    staffHere: { ...here, gray: ortizOut && !c.out.includes('gray') },
    studentsAway: c.crutches ? [] : ['jordan'],
    stairsOpen: { A: !c.closed.includes('A'), B: !c.closed.includes('B') },
    moves: c.moves,
    substitutes: ortizOut ? [{ staff: 'gray', covers: 'ortiz', told: false }] : [],
    assignments,
  };
}

export const dayWith = (ids: ReadonlySet<ChangeId>, assignments: readonly Assignment[] = []): Day =>
  dayFrom([...ids].reduce((c, id) => turn(c, id, true), NO_CHANGES), assignments);
