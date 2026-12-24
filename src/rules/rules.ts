import { factsFor, NEEDS_FREE_ADULT, NEEDS_TRAINING, stairFor, studentsHere, type Facts } from './facts';
import type { Gap, Help, Student } from './types';

/**
 * One function per rule ID, the same pattern as Emercity's rules.ts. Each one
 * reads the facts for one student in one period and returns a gap with a
 * plain reason, or null. They are pure: no clock, no storage, no randomness.
 *
 * SCOPE: getting out of the building in a fire. Lockdowns and shelter need
 * different rules.
 *
 * REVIEW STATUS: NOT REVIEWED by a nurse, an emergency manager or special
 * education staff.
 */
export type Rule = (f: Facts) => Gap | null;

const broken = (ruleId: string, reason: string): Gap => ({ ruleId, kind: 'broken', reason });
const notStated = (ruleId: string, reason: string): Gap => ({ ruleId, kind: 'not-stated', reason });

const TRAINING: Record<Help, string> = {
  chair: 'on the evacuation chair',
  seizure: 'in seizure first aid',
  guide: 'as a sighted guide',
  calm: 'in calming support',
  stairs: 'on the stairs',
  alert: 'to pass on the alarm',
};
export const trainedPhrase = (help: Help): string => `trained ${TRAINING[help]}`;

const roomName = (f: Facts): string => f.room?.name ?? 'an unknown room';

/** Other students today whose plan or assignment uses the same adult this period. */
function othersCountingOn(f: Facts, staffId: string): { student: Student; assigned: boolean }[] {
  return studentsHere(f.school, f.day)
    .filter((s) => s.id !== f.student.id)
    .map((s) => factsFor(f.school, f.day, s, f.period))
    .filter((o) => o.helper?.staff.id === staffId)
    .map((o) => ({ student: o.student, assigned: o.helper!.assigned }));
}

/** The named adult is at school and hasn't been moved to another student. */
function helperIsAvailable(f: Facts): boolean {
  if (!f.helper || f.helper.here !== true) return false;
  return f.helper.assigned || !othersCountingOn(f, f.helper.staff.id).some((o) => o.assigned);
}

// ───────── Plan and place ─────────

/** A plan is on file. A temporary injury is TMP-1's job. */
const PLN1: Rule = (f) =>
  f.student.plan === null && !f.student.injury ? notStated('PLN-1', `${f.student.name} has no confirmed plan on file.`) : null;

/** We know which room and floor the student is on. */
const LOC1: Rule = (f) => {
  if (!f.room) return notStated('LOC-1', `Nobody has said which room ${f.student.name} is in this period.`);
  return f.floor === null ? notStated('LOC-1', `Nobody has said which floor ${f.room.name} is on.`) : null;
};

/** A temporary injury has a plan too. Every floor 1 exit is step-free, so this is about upstairs. */
const TMP1: Rule = (f) =>
  f.student.injury && !f.student.plan && f.upstairs && !f.helper
    ? broken('TMP-1', `${f.student.name} is ${f.student.injury} and has no plan yet. Nobody is named to help ${f.student.name} down from ${roomName(f)}.`)
    : null;

/** We know whether an injured student can manage stairs. */
const TMP2: Rule = (f) =>
  f.student.injury && !f.student.plan && f.upstairs && !f.helper
    ? notStated('TMP-2', `Nobody has said if ${f.student.name} can use stairs, so the check counts it as no.`)
    : null;

// ───────── The adult ─────────

/** If the student needs an adult, one is named for this period. */
const HLP1: Rule = (f) => {
  const { plan, name } = f.student;
  if (!plan) return null;
  if (plan.adult === null) return notStated('HLP-1', `${name}'s plan doesn't say whether ${name} needs an adult.`);
  if (plan.adult === 'not-needed' || !f.needs.includes(plan.adult.help) || f.helper) return null;
  return f.movedFrom
    ? broken('HLP-1', `This class moved from ${f.movedFrom.name} up to ${roomName(f)}. ${name} needs an adult on the stairs, and the plan names nobody because the class was downstairs.`)
    : notStated('HLP-1', `${name} needs an adult this period, and the plan doesn't name one.`);
};

/** The named adult is in the building today. */
const HLP2: Rule = (f) => {
  if (!f.helper || f.helper.here === true) return null;
  const who = f.helper.staff.name;
  return f.helper.here === false
    ? broken('HLP-2', `${who} is the adult in ${f.student.name}'s plan, and ${who} is out today.`)
    : notStated('HLP-2', `Nobody has confirmed that ${who} is here today.`);
};

/** The adult is trained for what this student needs. */
const HLP3: Rule = (f) => {
  if (!f.helper || f.helper.here !== true) return null;
  const { staff } = f.helper;
  const training = f.needs.filter((n) => NEEDS_TRAINING.includes(n));
  if (!training.length) return null;
  if (staff.training === null) return notStated('HLP-3', `There's no training record for ${staff.name}.`);
  const missing = training.find((t) => !staff.training!.includes(t));
  return missing ? broken('HLP-3', `${staff.name} isn't ${trainedPhrase(missing)}.`) : null;
};

/** The adult isn't promised to two students in the same period. */
const HLP4: Rule = (f) => {
  if (!f.helper || f.helper.here !== true) return null;
  const { staff, assigned } = f.helper;
  const rivals = othersCountingOn(f, staff.id);
  // Someone assigned today keeps their new student. The student they left has the gap.
  const clash = assigned ? rivals.find((r) => r.assigned) : (rivals.find((r) => r.assigned) ?? rivals[0]);
  if (!clash) return null;
  return !assigned && clash.assigned
    ? broken('HLP-4', `${staff.name} is the adult in ${f.student.name}'s plan, and ${staff.name} was just assigned to ${clash.student.name}.`)
    : broken('HLP-4', `${staff.name} is promised to both ${f.student.name} and ${clash.student.name} this period.`);
};

/** The adult is on the same floor and able to leave what they're doing. */
const HLP5: Rule = (f) => {
  if (!f.helper || f.helper.here !== true || !f.room) return null;
  const { staff, post } = f.helper;
  if (!post) return notStated('HLP-5', `Nobody has said where ${staff.name} is this period.`);
  const postRoom = f.school.rooms[post.room];
  if (!postRoom || postRoom.floor === null) return notStated('HLP-5', `Nobody has said which floor ${staff.name} is on.`);
  if (postRoom.floor !== f.floor) return broken('HLP-5', `${staff.name} is on floor ${postRoom.floor} this period, and ${f.student.name} is on floor ${f.floor}.`);
  if (!post.teaching) return null;
  if (post.room !== f.room.id) return broken('HLP-5', `${staff.name} is teaching in ${postRoom.name} and can't leave that class.`);
  return f.needs.some((n) => NEEDS_FREE_ADULT.includes(n))
    ? broken('HLP-5', `${staff.name} is teaching this class and has to lead everyone else out.`)
    : null;
};

/** A substitute for the named adult has been told about the plan. */
const SUB1: Rule = (f) => {
  if (!f.helper || f.helper.assigned || f.helper.here !== false) return null;
  const sub = f.day.substitutes.find((s) => s.covers === f.helper!.staff.id);
  if (!sub) return null;
  const name = f.school.staff.find((s) => s.id === sub.staff)?.name ?? 'The substitute';
  return sub.told === null
    ? notStated('SUB-1', `Nobody has said if ${name}, the substitute, knows about ${f.student.name}'s plan.`)
    : broken('SUB-1', `${name}, the substitute, hasn't been told about ${f.student.name}'s plan.`);
};

// ───────── The way out ─────────

/** The planned route is open, or the student can use the other one. */
const RTE1: Rule = (f) => {
  const { plan, name } = f.student;
  if (!plan) {
    return f.student.injury && f.upstairs && f.helper && stairFor(f.day, f.student, true) === null
      ? broken('RTE-1', `There's no open stairwell for ${name}.`)
      : null;
  }
  if (plan.route === null) return notStated('RTE-1', `${name}'s plan doesn't say which stairwell to use.`);
  if (plan.route.knowsOther === null) return notStated('RTE-1', `${name}'s plan doesn't say if ${name} has practiced the other stairwell.`);
  if (!f.upstairs || stairFor(f.day, f.student, f.helper !== null) !== null) return null;
  const { usual } = plan.route;
  const backup = usual === 'A' ? 'B' : 'A';
  if (f.day.stairsOpen[backup] !== true) return broken('RTE-1', `Neither stairwell is confirmed open for ${name}.`);
  return f.day.stairsOpen[usual] === null
    ? notStated('RTE-1', `Nobody has confirmed that Stairwell ${usual} is open.`)
    : broken('RTE-1', `Stairwell ${usual} is closed. It's the only way down ${name} has practiced.`);
};

/** The plan says how the student gets down stairs. */
const RTE2: Rule = (f) =>
  f.student.plan && f.student.plan.stairs === null
    ? notStated('RTE-2', `${f.student.name}'s plan doesn't say how ${f.student.name} gets down stairs.`)
    : null;

// ───────── Equipment ─────────

const chairsOn = (f: Facts): number => f.school.chairs.filter((c) => c !== null && c === f.floor).length;

/** The evacuation chair is on the student's floor. */
const EQP1: Rule = (f) => {
  if (!f.needs.includes('chair') || f.floor === null || chairsOn(f) > 0) return null;
  return f.school.chairs.some((c) => c === null)
    ? notStated('EQP-1', `Nobody has confirmed which floor the evacuation chair is on.`)
    : broken('EQP-1', `There's no evacuation chair on floor ${f.floor}.`);
};

/** The chair isn't promised to two students in the same period. */
const EQP2: Rule = (f) => {
  if (!f.needs.includes('chair') || f.floor === null || chairsOn(f) === 0) return null;
  const rivals = studentsHere(f.school, f.day)
    .filter((s) => s.id !== f.student.id)
    .map((s) => factsFor(f.school, f.day, s, f.period))
    .filter((o) => o.floor === f.floor && o.needs.includes('chair'));
  if (rivals.length + 1 <= chairsOn(f)) return null;
  return broken('EQP-2', `Floor ${f.floor} has one evacuation chair, and ${rivals[0]!.student.name} needs it this period too.`);
};

/** Rescue medicine can reach the student and leaves the building with them. */
const MED1: Rule = (f) => {
  const { plan, name } = f.student;
  if (!plan) return null;
  if (plan.medicine === null) return notStated('MED-1', `${name}'s plan doesn't say whether ${name} needs rescue medicine.`);
  if (plan.medicine === 'not-needed' || plan.medicine.keptWith === 'student') return null;
  const { name: medicine, keptWith } = plan.medicine;
  if (keptWith === 'adult') {
    if (helperIsAvailable(f)) return null;
    return broken('MED-1', f.helper ? `${name}'s ${medicine} is with ${f.helper.staff.name}.` : `Nobody is carrying ${name}'s ${medicine}.`);
  }
  const { nurse, clinic, rooms, staff } = f.school;
  const nurseName = staff.find((s) => s.id === nurse)?.name ?? 'The nurse';
  if (f.day.staffHere[nurse] === null || f.day.staffHere[nurse] === undefined) return notStated('MED-1', `Nobody has confirmed that ${nurseName} is here to carry ${name}'s ${medicine}.`);
  if (f.day.staffHere[nurse] === false) return broken('MED-1', `${nurseName} is out, so nobody takes ${name}'s ${medicine} outside.`);
  const busy = othersCountingOn(f, nurse)[0];
  if (busy) return broken('MED-1', `${nurseName} takes ${name}'s ${medicine} outside, and ${nurseName} is with ${busy.student.name} this period.`);
  const clinicFloor = rooms[clinic]?.floor ?? null;
  if (clinicFloor === null) return notStated('MED-1', `Nobody has said which floor the clinic is on.`);
  return clinicFloor === f.floor ? null : broken('MED-1', `${name}'s ${medicine} is in the clinic on floor ${clinicFloor}, and ${name} isn't on that floor.`);
};

// ───────── The alarm ─────────

/** The student finds out about the alarm in a way that works for them. */
const ALT1: Rule = (f) => {
  const { plan, name } = f.student;
  if (!plan) return null;
  if (plan.alert === null) return notStated('ALT-1', `${name}'s plan doesn't say how ${name} finds out about an alarm.`);
  if (!f.room || !f.needs.includes('alert') || f.helper) return null;
  if (plan.alert === 'adult') return broken('ALT-1', `Nobody is named to tell ${name} about the alarm.`);
  return f.room.flashingAlarm === null
    ? notStated('ALT-1', `Nobody has said if ${f.room.name} has a flashing alarm, and ${name} can't hear the bell.`)
    : broken('ALT-1', `${f.room.name} has no flashing alarm. ${name} can't hear the bell, and nobody is named to pass it on.`);
};

export const RULES: readonly Rule[] = [PLN1, LOC1, TMP1, TMP2, HLP1, HLP2, SUB1, HLP3, HLP4, HLP5, RTE1, RTE2, EQP1, EQP2, MED1, ALT1];
