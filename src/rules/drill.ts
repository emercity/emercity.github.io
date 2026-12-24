import { checkPeriod } from './check';
import { factsFor, stairFor } from './facts';
import type { Day, Period, School, StaffId, StairId, Stated, StudentId } from './types';

export interface DrillStep {
  student: StudentId;
  /** Exactly the students whose plans hold get out. The drill has no rules of its own. */
  out: boolean;
  /** The adult who goes with them. */
  adult: Stated<StaffId>;
  stair: Stated<StairId>;
  /** Where a student whose plan is broken ends up: their room, or the closed stairwell they walked to. */
  stopsAt: 'room' | StairId;
  why: string;
}

/** What a practice drill shows for each student in one period. */
export function drill(school: School, day: Day, period: Period): DrillStep[] {
  return checkPeriod(school, day, period).map((check) => {
    const student = school.students.find((s) => s.id === check.student)!;
    const f = factsFor(school, day, student, period);
    const usual = student.plan?.route?.usual ?? null;
    const walkedToClosedStair = !check.holds && check.gaps.every((g) => g.ruleId === 'RTE-1') && usual !== null;
    return {
      student: student.id,
      out: check.holds,
      adult: check.holds && f.helper ? f.helper.staff.id : null,
      stair: check.holds && f.upstairs ? stairFor(day, student, f.helper !== null) : null,
      stopsAt: walkedToClosedStair ? usual : 'room',
      why: check.gaps[0]?.reason ?? '',
    };
  });
}
