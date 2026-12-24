import type { Day, Floor, Help, Period, Post, Room, RoomId, School, Staff, StairId, Stated, Student } from './types';

/** Help that takes training. Any adult can walk beside a student or pass on an alarm. */
export const NEEDS_TRAINING: readonly Help[] = ['chair', 'seizure', 'guide', 'calm'];
/** Help that ties up an adult, so a teacher can't do it while leading a class out. */
export const NEEDS_FREE_ADULT: readonly Help[] = ['chair', 'stairs'];

export interface Helper {
  staff: Staff;
  /** true when a person assigned them today, false when the plan names them. */
  assigned: boolean;
  here: Stated<boolean>;
  post: Stated<Post>;
}

/** Everything the rules need to know about one student in one period. */
export interface Facts {
  school: School;
  day: Day;
  period: Period;
  student: Student;
  room: Stated<Room>;
  floor: Stated<Floor>;
  /** An unknown floor counts as upstairs. */
  upstairs: boolean;
  movedFrom: Stated<Room>;
  needs: readonly Help[];
  helper: Stated<Helper>;
}

export const staffById = (school: School, id: string): Staff | undefined => school.staff.find((s) => s.id === id);

export function roomFor(school: School, day: Day, student: Student, period: Period): { room: Stated<Room>; movedFrom: Stated<Room> } {
  const planned: Stated<RoomId> = student.rooms[period];
  if (planned === null) return { room: null, movedFrom: null };
  const move = day.moves.find((m) => m.period === period && m.from === planned);
  return {
    room: school.rooms[move ? move.to : planned] ?? null,
    movedFrom: move ? (school.rooms[planned] ?? null) : null,
  };
}

/** Where a staff member's own schedule puts them, following any class that moved. A substitute works the absent person's schedule. */
export function postFor(school: School, day: Day, staff: Staff, period: Period): Stated<Post> {
  const covering = day.substitutes.find((s) => s.staff === staff.id);
  const source = covering ? staffById(school, covering.covers) : staff;
  const post = source?.posts[period] ?? null;
  if (!post) return null;
  const move = post.teaching ? day.moves.find((m) => m.period === period && m.from === post.room) : undefined;
  return move ? { ...post, room: move.to } : post;
}

const other = (stair: StairId): StairId => (stair === 'A' ? 'B' : 'A');

/** The stairwell this student can use, or null if there isn't one yet. */
export function stairFor(day: Day, student: Student, hasHelper: boolean): Stated<StairId> {
  const route = student.plan?.route ?? null;
  if (!route) {
    // A student with a new injury has no route on file, so any open stairwell will do once an adult is with them.
    if (!student.injury || !hasHelper) return null;
    return day.stairsOpen.A === true ? 'A' : day.stairsOpen.B === true ? 'B' : null;
  }
  if (day.stairsOpen[route.usual] === true) return route.usual;
  const backup = other(route.usual);
  if (day.stairsOpen[backup] !== true) return null;
  return route.knowsOther === true || hasHelper ? backup : null;
}

function needsOf(day: Day, student: Student, room: Stated<Room>, upstairs: boolean): Help[] {
  const needs: Help[] = [];
  const plan = student.plan;
  if (!plan) {
    // Nobody has said whether an injured student can manage stairs, so count it as no.
    return student.injury && upstairs ? ['chair'] : [];
  }
  if (plan.adult && plan.adult !== 'not-needed' && (plan.adult.when === 'always' || upstairs)) needs.push(plan.adult.help);
  if (upstairs && plan.route && stairFor(day, student, false) === null && stairFor(day, student, true) !== null) needs.push('guide');
  if (plan.alert === 'flashing-light' && room?.flashingAlarm !== true) needs.push('alert');
  if (plan.alert === 'adult' && needs.length === 0) needs.push('alert');
  return needs;
}

function helperOf(school: School, day: Day, student: Student, period: Period): Stated<Helper> {
  const build = (id: string, assigned: boolean): Stated<Helper> => {
    const staff = staffById(school, id);
    return staff ? { staff, assigned, here: day.staffHere[id] ?? null, post: postFor(school, day, staff, period) } : null;
  };
  const assignment = day.assignments.find((a) => a.student === student.id && a.period === period);
  if (assignment) return build(assignment.staff, true);

  const adult = student.plan?.adult;
  const named = adult && adult !== 'not-needed' ? adult.byPeriod[period] : undefined;
  if (!named) return null;
  // A substitute takes over only once someone has told them.
  const sub = day.staffHere[named] === false ? day.substitutes.find((s) => s.covers === named && s.told === true) : undefined;
  return build(sub ? sub.staff : named, false);
}

export function factsFor(school: School, day: Day, student: Student, period: Period): Facts {
  const { room, movedFrom } = roomFor(school, day, student, period);
  const floor = room?.floor ?? null;
  const upstairs = floor !== 1;
  const needs = needsOf(day, student, room, upstairs);
  const helper = needs.length ? helperOf(school, day, student, period) : null;
  return { school, day, period, student, room, floor, upstairs, movedFrom, needs, helper };
}

/** Every student who is at school today. */
export const studentsHere = (school: School, day: Day): Student[] => school.students.filter((s) => !day.studentsAway.includes(s.id));
