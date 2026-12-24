/**
 * Sorrel Run High School and everyone in it are made up. A web search in
 * December 2026 found no real school with this name.
 */
import type { Floor, Help, Period, Plan, Post, Room, RoomId, School, Staff, Stated, Student } from '../rules/types';

export const SCHOOL_NAME = 'Sorrel Run High School';

export const BELLS: Record<Period, { start: string; end: string }> = {
  1: { start: '7:20', end: '8:10' },
  2: { start: '8:15', end: '9:05' },
  3: { start: '9:10', end: '10:00' },
  4: { start: '10:05', end: '10:55' },
  5: { start: '11:00', end: '11:50' },
  6: { start: '11:55', end: '12:45' },
  7: { start: '12:50', end: '1:40' },
};

const room = (id: RoomId, floor: Floor, name = `Room ${id}`, label = id, flashingAlarm = true): Room => ({ id, floor, name, label, flashingAlarm });

const ROOMS: Room[] = [
  room('201', 2), room('202', 2), room('203', 2), room('204', 2), room('205', 2),
  room('206', 2), room('207', 2), room('208', 2),
  room('209', 2, 'Room 209', '209', false),
  room('210', 2, 'Room 210', '210', false),
  room('hall2', 2, 'the floor 2 hall', 'Hall'),
  room('101', 1), room('102', 1), room('103', 1), room('105', 1),
  room('library', 1, 'the library', 'Library'),
  room('cafeteria', 1, 'the cafeteria', 'Cafeteria'),
  room('gym', 1, 'the gym', 'Gym'),
  room('clinic', 1, 'the clinic', 'Clinic'),
  room('office', 1, 'the main office', 'Office'),
  room('hall1', 1, 'the floor 1 hall', 'Hall'),
];

/** Seven room IDs in period order. */
function byPeriod(list: string): Record<Period, RoomId> {
  const r = list.split(' ');
  return { 1: r[0]!, 2: r[1]!, 3: r[2]!, 4: r[3]!, 5: r[4]!, 6: r[5]!, 7: r[6]! };
}

/** Seven posts in period order. A * marks a class the person is teaching. */
function posts(list: string): Record<Period, Stated<Post>> {
  const at = byPeriod(list);
  const post = (p: Period): Post => ({ room: at[p].replace('*', ''), teaching: at[p].endsWith('*') });
  return { 1: post(1), 2: post(2), 3: post(3), 4: post(4), 5: post(5), 6: post(6), 7: post(7) };
}

const person = (id: string, name: string, role: string, training: Help[], where: string): Staff => ({
  id, name, short: name.split(' ')[1]!, role, training, posts: posts(where),
});

const ORTIZ_DAY = '101 207 204 office 206 209 gym';

const STAFF: Staff[] = [
  person('ortiz', 'Ms. Ortiz', 'instructional aide', ['chair'], ORTIZ_DAY),
  person('abara', 'Mr. Abara', 'assistant principal', ['chair', 'seizure'], 'office hall2 hall2 cafeteria cafeteria office hall1'),
  person('bell', 'Mr. Bell', 'PE teacher', ['chair'], 'gym* gym* gym* hall2 office gym* gym*'),
  person('kaur', 'Ms. Kaur', 'special education teacher', ['chair', 'seizure', 'calm'], '202 205 201 208* 201 210 library'),
  person('novak', 'Mr. Novak', 'science teacher', ['seizure'], '208* 208 210 103* 208* 208* 207*'),
  person('tran', 'Ms. Tran', 'math teacher', ['guide'], '205* 101* 202 202* 202 204* 202'),
  person('petrov', 'Ms. Petrov', 'counselor', ['calm', 'guide'], 'office 102 208 library cafeteria office 103'),
  person('dunn', 'Ms. Dunn', 'English teacher', ['calm'], '203* 204* 105* 201 203* 205* 206'),
  person('cole', 'Mr. Cole', 'librarian', ['guide'], 'library library library library library library library'),
  person('adeyemi', 'Nurse Adeyemi', 'school nurse', ['seizure'], 'clinic clinic clinic clinic clinic clinic clinic'),
  person('gray', 'Mr. Gray', 'substitute', [], ORTIZ_DAY),
];

const alone: Pick<Plan, 'stairs' | 'adult'> = { stairs: 'alone', adult: 'not-needed' };

const STUDENTS: Student[] = [
  {
    id: 'maya', name: 'Maya', about: 'uses a wheelchair',
    rooms: byPeriod('101 library 204 cafeteria 206 103 gym'),
    plan: {
      stairs: 'chair',
      adult: { help: 'chair', when: 'upstairs', byPeriod: { 3: 'ortiz', 5: 'ortiz' } },
      route: { usual: 'A', knowsOther: true }, medicine: 'not-needed', alert: 'hears-alarm',
    },
  },
  {
    id: 'theo', name: 'Theo', about: 'has epilepsy',
    rooms: byPeriod('202 205 201 103 cafeteria 208 library'),
    plan: {
      stairs: 'alone',
      adult: { help: 'seizure', when: 'always', byPeriod: { 1: 'kaur', 2: 'kaur', 3: 'kaur', 4: 'novak', 5: 'abara', 6: 'novak', 7: 'kaur' } },
      route: { usual: 'A', knowsOther: true }, medicine: { name: 'seizure medicine', keptWith: 'adult' }, alert: 'hears-alarm',
    },
  },
  {
    id: 'dev', name: 'Dev', about: 'has low vision',
    rooms: byPeriod('205 101 206 cafeteria library gym 210'),
    plan: { ...alone, route: { usual: 'B', knowsOther: false }, medicine: 'not-needed', alert: 'hears-alarm' },
  },
  {
    id: 'lena', name: 'Lena', about: 'is deaf',
    rooms: byPeriod('103 206 105 202 cafeteria 204 101'),
    plan: { ...alone, route: { usual: 'A', knowsOther: true }, medicine: 'not-needed', alert: 'flashing-light' },
  },
  {
    id: 'rosa', name: 'Rosa', about: 'has a heart condition and takes stairs slowly',
    rooms: byPeriod('102 gym 105 cafeteria 103 library 102'),
    plan: {
      stairs: 'adult',
      // Every class is downstairs, so the plan names no adult for the stairs.
      adult: { help: 'stairs', when: 'upstairs', byPeriod: {} },
      route: { usual: 'A', knowsOther: true }, medicine: 'not-needed', alert: 'hears-alarm',
    },
  },
  {
    id: 'sam', name: 'Sam', about: 'is autistic, and alarms can be overwhelming',
    rooms: byPeriod('203 102 208 library cafeteria 205 103'),
    plan: {
      stairs: 'alone',
      adult: { help: 'calm', when: 'always', byPeriod: { 1: 'dunn', 2: 'petrov', 3: 'petrov', 4: 'petrov', 5: 'petrov', 6: 'dunn', 7: 'petrov' } },
      route: { usual: 'B', knowsOther: true }, medicine: 'not-needed', alert: 'hears-alarm',
    },
  },
  {
    id: 'nico', name: 'Nico', about: 'walks with a cane',
    rooms: byPeriod('library 207 103 cafeteria 102 209 105'),
    plan: {
      stairs: 'adult',
      adult: { help: 'stairs', when: 'upstairs', byPeriod: { 2: 'ortiz', 6: 'ortiz' } },
      route: { usual: 'B', knowsOther: true }, medicine: 'not-needed', alert: 'hears-alarm',
    },
  },
  {
    id: 'amira', name: 'Amira', about: 'has a severe food allergy',
    rooms: byPeriod('105 103 102 cafeteria 101 102 102'),
    plan: { ...alone, route: { usual: 'A', knowsOther: true }, medicine: { name: 'allergy medicine', keptWith: 'clinic' }, alert: 'hears-alarm' },
  },
  {
    id: 'jordan', name: 'Jordan', about: 'is back at school with a broken ankle', injury: 'on crutches',
    rooms: byPeriod('101 202 101 205 cafeteria 203 101'),
    plan: null,
  },
];

export const SCHOOL: School = {
  rooms: Object.fromEntries(ROOMS.map((r) => [r.id, r])),
  students: STUDENTS,
  staff: STAFF,
  chairs: [1, 2],
  nurse: 'adeyemi',
  clinic: 'clinic',
};
