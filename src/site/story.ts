import type { Assignment, Period } from '../rules/types';
import { NO_CHANGES, setOut, type Changes } from '../school/day';

/** The steps of the story, in the order they're read. The last one hands the school to the visitor. */
export type Beat = 'open' | 'plan' | 'sick' | 'alarm' | 'check' | 'cover' | 'try';

/** What the model shows during a step. It sets facts; the rules still decide what breaks. */
export interface Scene {
  changes: Changes;
  assignments: readonly Assignment[];
  period: Period;
  /** The student whose sign and route are shown. */
  student: string | null;
  /** Whose names appear. */
  cast: readonly string[];
  /** True before the morning check has run: the plan is broken and nobody can see it yet. */
  unseen?: boolean;
  /** Whether the bell schedule and the room sign are on screen. */
  results?: boolean;
  drill?: boolean;
}

const OUT = setOut(NO_CHANGES, 'ortiz', true);
const COVER: Assignment = { student: 'maya', period: 3, staff: 'abara' };
const scene = (s: Partial<Scene>): Scene => ({ changes: NO_CHANGES, assignments: [], period: 3, student: null, cast: [], ...s });

export const SCENES: Record<Exclude<Beat, 'try'>, Scene> = {
  // Maya's name is the invitation: on this screen it reads "Click Maya".
  open: scene({ cast: ['maya'] }),
  plan: scene({ student: 'maya', cast: ['maya', 'ortiz'] }),
  sick: scene({ changes: OUT, cast: ['maya', 'ortiz', 'gray'], unseen: true }),
  alarm: scene({ changes: OUT, cast: ['maya'], drill: true }),
  check: scene({ changes: OUT, student: 'maya', cast: ['maya'], results: true }),
  cover: scene({ changes: OUT, assignments: [COVER], student: 'maya', cast: ['maya', 'abara'], results: true }),
};
