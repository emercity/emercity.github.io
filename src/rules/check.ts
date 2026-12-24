import { factsFor, postFor, roomFor, studentsHere } from './facts';
import { RULES } from './rules';
import { PERIODS, type Assignment, type Check, type Day, type Gap, type Period, type School, type Staff, type StudentId } from './types';

/** Runs every rule for every student at school in one period. */
export function checkPeriod(school: School, day: Day, period: Period): Check[] {
  return studentsHere(school, day).map((student) => {
    const f = factsFor(school, day, student, period);
    const gaps = RULES.map((rule) => rule(f)).filter((g): g is Gap => g !== null);
    return { student: student.id, period, room: f.room?.id ?? null, holds: gaps.length === 0, gaps };
  });
}

export const checkDay = (school: School, day: Day): Check[] => PERIODS.flatMap((p) => checkPeriod(school, day, p));

export const brokenIn = (checks: readonly Check[]): StudentId[] => checks.filter((c) => !c.holds).map((c) => c.student);

export function assign(day: Day, next: Assignment): Day {
  const rest = day.assignments.filter((a) => !(a.student === next.student && a.period === next.period));
  return { ...day, assignments: [...rest, next] };
}

export interface CoverOption {
  staff: Staff;
  /** Students whose plans hold now and wouldn't after this assignment. */
  breaks: StudentId[];
}

/**
 * Staff who would fix this student's plan. It doesn't have its own idea of
 * who counts: it tries each person and runs the same rules again, so the list
 * can never disagree with the check. People who break nobody else's plan come
 * first, then anyone already in the room. A person still makes the assignment.
 */
export function coverOptions(school: School, day: Day, student: StudentId, period: Period): CoverOption[] {
  const before = brokenIn(checkPeriod(school, day, period));
  const where = school.students.find((s) => s.id === student);
  const room = where ? roomFor(school, day, where, period).room?.id : undefined;
  const inRoom = (staff: Staff) => room !== undefined && postFor(school, day, staff, period)?.room === room;
  return school.staff
    .map((staff) => ({ staff, after: brokenIn(checkPeriod(school, assign(day, { student, period, staff: staff.id }), period)) }))
    .filter(({ after }) => !after.includes(student))
    .map(({ staff, after }) => ({ staff, breaks: after.filter((id) => !before.includes(id)) }))
    .sort((a, b) => a.breaks.length - b.breaks.length || Number(inRoom(b.staff)) - Number(inRoom(a.staff)));
}

/** Drops assignments nobody needs any more, for example after the adult in the plan comes back. */
export function dropUnneeded(school: School, day: Day): Day {
  for (const a of day.assignments) {
    const without = { ...day, assignments: day.assignments.filter((x) => x !== a) };
    if (!brokenIn(checkPeriod(school, without, a.period)).includes(a.student)) return dropUnneeded(school, without);
  }
  return day;
}
