/**
 * Shapes the rules read. Every fact that a document or a person has to supply
 * can be null, which means "nobody has said". The rules count null as a gap.
 */
export type Stated<T> = T | null;

export type Period = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const PERIODS: readonly Period[] = [1, 2, 3, 4, 5, 6, 7];

export type Floor = 1 | 2;
export type StairId = 'A' | 'B';
export type RoomId = string;
export type StaffId = string;
export type StudentId = string;

/** What an adult does for a student on the way out. */
export type Help = 'chair' | 'stairs' | 'seizure' | 'guide' | 'calm' | 'alert';

export interface Room {
  id: RoomId;
  /** How a sentence refers to it: "Room 204", "the gym". */
  name: string;
  /** How the map and the schedule label it: "204", "Gym". */
  label: string;
  floor: Stated<Floor>;
  flashingAlarm: Stated<boolean>;
}

export interface Post {
  room: RoomId;
  /** In charge of a class, so they can't leave it. */
  teaching: boolean;
}

export interface Staff {
  id: StaffId;
  name: string;
  /** Name on the map. */
  short: string;
  role: string;
  training: Stated<readonly Help[]>;
  posts: Record<Period, Stated<Post>>;
}

export interface Plan {
  /** How the student gets down from the second floor. */
  stairs: Stated<'alone' | 'adult' | 'chair'>;
  adult: Stated<
    | 'not-needed'
    | { help: Help; when: 'upstairs' | 'always'; byPeriod: Partial<Record<Period, StaffId>> }
  >;
  route: Stated<{ usual: StairId; knowsOther: Stated<boolean> }>;
  medicine: Stated<'not-needed' | { name: string; keptWith: 'student' | 'adult' | 'clinic' }>;
  alert: Stated<'hears-alarm' | 'flashing-light' | 'adult'>;
}

export interface Student {
  id: StudentId;
  name: string;
  /** Finishes the sentence "Maya ...". */
  about: string;
  rooms: Record<Period, Stated<RoomId>>;
  /** Only items a nurse or case manager confirmed. null = no plan on file. */
  plan: Stated<Plan>;
  /** A temporary injury, such as "on crutches". */
  injury?: string;
}

export interface School {
  rooms: Record<RoomId, Room>;
  students: readonly Student[];
  staff: readonly Staff[];
  /** The floor each evacuation chair is on. */
  chairs: readonly Stated<Floor>[];
  /** Who takes clinic medicine outside, and where the clinic is. */
  nurse: StaffId;
  clinic: RoomId;
}

export interface Assignment {
  student: StudentId;
  period: Period;
  staff: StaffId;
}

/** Everything that can differ from one school day to the next. */
export interface Day {
  staffHere: Record<StaffId, Stated<boolean>>;
  studentsAway: readonly StudentId[];
  stairsOpen: Record<StairId, Stated<boolean>>;
  moves: readonly { period: Period; from: RoomId; to: RoomId }[];
  substitutes: readonly { staff: StaffId; covers: StaffId; told: Stated<boolean> }[];
  /** Cover that a person decided today. It replaces the adult named in the plan. */
  assignments: readonly Assignment[];
}

export interface Gap {
  ruleId: string;
  /** broken: we know it fails. not-stated: nobody has said, so it can't be counted on. */
  kind: 'broken' | 'not-stated';
  reason: string;
}

export interface Check {
  student: StudentId;
  period: Period;
  room: Stated<RoomId>;
  holds: boolean;
  gaps: readonly Gap[];
}
