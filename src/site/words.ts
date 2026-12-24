import { factsFor, NEEDS_TRAINING, postFor, stairFor } from '../rules/facts';
import { trainedPhrase } from '../rules/rules';
import type { Check, Day, Floor, Help, Period, StaffId, StudentId } from '../rules/types';
import { SCHOOL } from '../school/school';

export const curl = (s: string): string => s.replaceAll("'", '’');
export const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
export const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
export const studentOf = (id: StudentId) => SCHOOL.students.find((s) => s.id === id)!;
export const staffOf = (id: StaffId) => SCHOOL.staff.find((s) => s.id === id)!;
export const roomName = (id: string | null): string => (id ? SCHOOL.rooms[id]!.name : 'an unknown room');

/** Why a plan that holds is holding, item by item. */
export function whyItHolds(day: Day, id: StudentId, period: Period): [string, string][] {
  const f = factsFor(SCHOOL, day, studentOf(id), period);
  const { student: s, helper, needs, floor } = f;
  const stair = floor === 2 ? stairFor(day, s, helper !== null) : null;
  const training = needs.find((n) => NEEDS_TRAINING.includes(n));
  const rows: [string, string][] = [
    ['Adult', helper ? `${helper.staff.name}, here today${training ? ` and ${trainedPhrase(training)}` : ''}` : s.plan?.adult === 'not-needed' ? 'Not needed' : 'Not needed on floor 1'],
    ['Way out', stair ? `Stairwell ${stair}, open` : 'Straight out from floor 1'],
  ];
  if (needs.includes('chair')) rows.push(['Equipment', `Evacuation chair on floor ${floor}`]);
  const medicine = s.plan?.medicine;
  if (medicine && medicine !== 'not-needed') rows.push(['Medicine', medicine.keptWith === 'adult' ? `With ${helper!.staff.name}` : `${staffOf(SCHOOL.nurse).name} takes it outside`]);
  rows.push(['Alarm', s.plan?.alert === 'flashing-light' ? (needs.includes('alert') ? `${helper!.staff.name} passes it on` : `Flashing alarm in ${roomName(f.room!.id)}`) : 'Hears the bell']);
  return rows;
}

const JOBS: Record<Help, string> = { chair: 'helps with the evacuation chair', stairs: 'walks down the stairs with', seizure: 'is the seizure first aid adult for', guide: 'guides', calm: 'stays with', alert: 'passes the alarm on to' };

/** Which plans name this adult, and when. */
export function countingOn(id: StaffId): string[] {
  const out = SCHOOL.students.flatMap((s) => {
    const adult = s.plan?.adult;
    if (!adult || adult === 'not-needed') return [];
    const periods = Object.entries(adult.byPeriod).filter(([, who]) => who === id).map(([p]) => p);
    if (!periods.length) return [];
    const job = adult.help === 'chair' ? `takes ${s.name} down in the evacuation chair` : `${JOBS[adult.help]} ${s.name}`;
    return [`${capital(job)} in ${periods.length === 1 ? 'period' : 'periods'} ${list(periods)}.`];
  });
  if (id === SCHOOL.nurse) out.push(`Takes ${SCHOOL.students.filter((s) => s.plan?.medicine && s.plan.medicine !== 'not-needed' && s.plan.medicine.keptWith === 'clinic').map((s) => s.name).join(', ')}'s allergy medicine outside, every period.`);
  return out;
}

/** The model in words, for screen readers and for anyone who would rather read it. */
export function roomsInWords(day: Day, period: Period, checks: readonly Check[]): { floor: Floor; lines: string[] }[] {
  return ([2, 1] as Floor[]).map((floor) => ({
    floor,
    lines: Object.values(SCHOOL.rooms).filter((r) => r.floor === floor).flatMap((r) => {
      const students = checks.filter((c) => c.room === r.id).map((c) => `${studentOf(c.student).name}${c.holds ? '' : ' (plan broken)'}`);
      const staff = SCHOOL.staff.filter((s) => {
        if (day.staffHere[s.id] !== true) return false;
        const job = day.assignments.find((a) => a.staff === s.id && a.period === period);
        const room = job ? checks.find((c) => c.student === job.student)?.room : postFor(SCHOOL, day, s, period)?.room;
        return room === r.id;
      }).map((s) => s.name);
      return students.length + staff.length ? [`${capital(r.name)}: ${[...students, ...staff].join(', ')}`] : [];
    }),
  }));
}
