import { describe, expect, it } from 'vitest';
import { assign, brokenIn, checkDay, checkPeriod, coverOptions, dropUnneeded } from '../src/rules/check';
import { postFor } from '../src/rules/facts';
import { PERIODS, type Day, type Period, type Plan, type School } from '../src/rules/types';
import { CHANGE_IDS, dayWith, type ChangeId } from '../src/school/day';
import { SCHOOL } from '../src/school/school';

const day = (...changes: ChangeId[]) => dayWith(new Set(changes));
const everyMix: ChangeId[][] = Array.from({ length: 16 }, (_, n) => CHANGE_IDS.filter((_, i) => n & (1 << i)));
const gapsIn = (d: Day, s: School = SCHOOL) => checkDay(s, d).filter((c) => !c.holds);
const ruleIds = (d: Day, id: string, p: Period, s: School = SCHOOL) =>
  checkPeriod(s, d, p).find((c) => c.student === id)!.gaps.map((g) => g.ruleId);

const editPlan = (id: string, edit: Partial<Plan>): School => ({
  ...SCHOOL,
  students: SCHOOL.students.map((s) => (s.id === id ? { ...s, plan: { ...s.plan!, ...edit } } : s)),
});

describe('the normal day', () => {
  it('has zero gaps in all seven periods', () => {
    expect(gapsIn(day())).toEqual([]);
    expect(checkDay(SCHOOL, day())).toHaveLength(8 * 7);
  });
});

describe('each change', () => {
  it.each(CHANGE_IDS)('%s breaks at least one plan, and only through rules', (id) => {
    const gaps = gapsIn(day(id));
    expect(gaps.length).toBeGreaterThan(0);
    for (const g of gaps) expect(g.gaps.length).toBeGreaterThan(0);
  });

  it.each(CHANGE_IDS)('%s can be fixed completely by assigning staff from the list', (id) => {
    let d = day(id);
    for (let i = 0; i < 60; i++) {
      const gap = gapsIn(d)[0];
      if (!gap) break;
      const option = coverOptions(SCHOOL, d, gap.student, gap.period)[0];
      expect(option, `${gap.student} in period ${gap.period}`).toBeDefined();
      d = assign(d, { student: gap.student, period: gap.period, staff: option!.staff.id });
    }
    expect(gapsIn(d)).toEqual([]);
  });

  it('breaks the plans we expect in third period', () => {
    expect(brokenIn(checkPeriod(SCHOOL, day('ortiz'), 3))).toEqual(['maya']);
    expect(brokenIn(checkPeriod(SCHOOL, day('stairwell'), 3))).toEqual(['dev']);
    expect(brokenIn(checkPeriod(SCHOOL, day('move'), 3))).toEqual(['lena', 'rosa']);
    expect(ruleIds(day('ortiz'), 'maya', 3)).toEqual(['HLP-2', 'SUB-1']);
    expect(ruleIds(day('stairwell'), 'dev', 3)).toEqual(['RTE-1']);
    expect(ruleIds(day('move'), 'rosa', 3)).toEqual(['HLP-1']);
    expect(ruleIds(day('move'), 'lena', 3)).toEqual(['ALT-1']);
    expect(ruleIds(day('crutches'), 'jordan', 2)).toEqual(['TMP-1', 'TMP-2']);
  });
});

describe('the same inputs give the same result', () => {
  it('for every mix of changes, run twice', () => {
    for (const mix of everyMix) expect(checkDay(SCHOOL, day(...mix))).toEqual(checkDay(SCHOOL, day(...mix)));
  });

  it('whatever order students and staff are stored in', () => {
    const flipped: School = { ...SCHOOL, students: [...SCHOOL.students].reverse(), staff: [...SCHOOL.staff].reverse() };
    const sorted = (s: School, d: Day) => gapsIn(d, s).map((c) => `${c.student}${c.period}:${c.gaps.map((g) => g.ruleId)}`).sort();
    for (const mix of everyMix) expect(sorted(flipped, day(...mix))).toEqual(sorted(SCHOOL, day(...mix)));
  });

  it('and checking never changes the school or the day', () => {
    const d = day('ortiz', 'move');
    const before = JSON.stringify([SCHOOL, d]);
    checkDay(SCHOOL, d);
    coverOptions(SCHOOL, d, 'maya', 3);
    expect(JSON.stringify([SCHOOL, d])).toBe(before);
  });
});

describe('missing data always creates a gap', () => {
  const planned = SCHOOL.students.filter((s) => s.plan).map((s) => s.id);
  const fields: (keyof Plan)[] = ['stairs', 'adult', 'route', 'medicine', 'alert'];

  it.each(planned)('any blank item in %s\'s plan is a gap in every period', (id) => {
    for (const field of fields) {
      const checks = checkDay(editPlan(id, { [field]: null }), day()).filter((c) => c.student === id);
      for (const c of checks) {
        expect(c.holds, `${field}, period ${c.period}`).toBe(false);
        expect(c.gaps.some((g) => g.kind === 'not-stated')).toBe(true);
      }
    }
  });

  it('no plan at all, an unknown room, and an unpracticed-or-unknown second route', () => {
    const edit = (change: object): School => ({ ...SCHOOL, students: SCHOOL.students.map((s) => (s.id === 'amira' ? { ...s, ...change } : s)) });
    const amira = SCHOOL.students.find((s) => s.id === 'amira')!;
    expect(ruleIds(day(), 'amira', 1, edit({ plan: null }))).toContain('PLN-1');
    expect(ruleIds(day(), 'amira', 1, edit({ rooms: { ...amira.rooms, 1: null } }))).toContain('LOC-1');
    expect(ruleIds(day(), 'dev', 1, editPlan('dev', { route: { usual: 'B', knowsOther: null } }))).toContain('RTE-1');
  });

  it('a plan that needs an adult and names nobody', () => {
    const s = editPlan('theo', { adult: { help: 'seizure', when: 'always', byPeriod: {} } });
    for (const p of PERIODS) expect(ruleIds(day(), 'theo', p, s)).toContain('HLP-1');
  });

  it('blank staff records', () => {
    const edit = (change: object): School => ({ ...SCHOOL, staff: SCHOOL.staff.map((s) => (s.id === 'ortiz' ? { ...s, ...change } : s)) });
    expect(ruleIds(day(), 'maya', 3, edit({ training: null }))).toEqual(['HLP-3']);
    expect(ruleIds(day(), 'maya', 3, edit({ posts: { ...SCHOOL.staff[0]!.posts, 3: null } }))).toEqual(['HLP-5']);
    expect(ruleIds({ ...day(), staffHere: { ...day().staffHere, ortiz: null } }, 'maya', 3)).toEqual(['HLP-2']);
  });

  it('blank building records', () => {
    const roomEdit = (id: string, change: object): School => ({ ...SCHOOL, rooms: { ...SCHOOL.rooms, [id]: { ...SCHOOL.rooms[id]!, ...change } } });
    expect(ruleIds(day(), 'maya', 3, roomEdit('204', { floor: null }))).toContain('LOC-1');
    expect(ruleIds(day(), 'lena', 2, roomEdit('206', { flashingAlarm: null }))).toEqual(['ALT-1']);
    expect(ruleIds(day(), 'maya', 3, { ...SCHOOL, chairs: [1, null] })).toEqual(['EQP-1']);
    expect(ruleIds(day(), 'amira', 1, roomEdit('clinic', { floor: null }))).toContain('MED-1');
  });

  it('an unknown fact about the day breaks exactly the plans its worst case would', () => {
    const same = (unknown: Day, worst: Day) => expect(gapsIn(unknown).map((c) => c.student + c.period)).toEqual(gapsIn(worst).map((c) => c.student + c.period));
    for (const stair of ['A', 'B'] as const) {
      const set = (v: boolean | null): Day => ({ ...day(), stairsOpen: { ...day().stairsOpen, [stair]: v } });
      same(set(null), set(false));
    }
    for (const s of SCHOOL.staff) {
      const set = (v: boolean | null): Day => ({ ...day(), staffHere: { ...day().staffHere, [s.id]: v } });
      same(set(null), set(false));
    }
    const sub = (told: boolean | null): Day => ({ ...day('ortiz'), substitutes: [{ staff: 'gray', covers: 'ortiz', told }] });
    same(sub(null), sub(false));
  });
});

describe('substitutes', () => {
  const told: Day = { ...day('ortiz'), substitutes: [{ staff: 'gray', covers: 'ortiz', told: true }] };
  it('telling an untrained substitute is enough for a job that takes no training', () => {
    expect(ruleIds(told, 'nico', 2)).toEqual([]);
  });
  it('and not enough for the evacuation chair', () => {
    expect(ruleIds(told, 'maya', 3)).toEqual(['HLP-3']);
  });
});

describe('cover', () => {
  it('only offers people the rules accept', () => {
    for (const mix of everyMix) {
      const d = day(...mix);
      for (const gap of gapsIn(d)) {
        for (const o of coverOptions(SCHOOL, d, gap.student, gap.period)) {
          const after = brokenIn(checkPeriod(SCHOOL, assign(d, { student: gap.student, period: gap.period, staff: o.staff.id }), gap.period));
          expect(after).not.toContain(gap.student);
        }
      }
    }
  });

  it('can break someone else\'s plan, and that can be fixed in turn', () => {
    const options = coverOptions(SCHOOL, day('ortiz'), 'maya', 3);
    expect(options.map((o) => [o.staff.id, o.breaks])).toEqual([['abara', []], ['kaur', ['theo']]]);
    const d = assign(day('ortiz'), { student: 'maya', period: 3, staff: 'kaur' });
    expect(brokenIn(checkPeriod(SCHOOL, d, 3))).toEqual(['theo']);
    expect(ruleIds(d, 'theo', 3)).toEqual(['HLP-4', 'MED-1']);
    const next = coverOptions(SCHOOL, d, 'theo', 3).find((o) => o.breaks.length === 0)!;
    expect(brokenIn(checkPeriod(SCHOOL, assign(d, { student: 'theo', period: 3, staff: next.staff.id }), 3))).toEqual([]);
  });

  it('never offers the same person to two students at once', () => {
    const d = assign(day('ortiz', 'move'), { student: 'maya', period: 3, staff: 'abara' });
    expect(coverOptions(SCHOOL, d, 'rosa', 3).map((o) => o.staff.id)).not.toContain('abara');
  });

  it('offers nobody when the problem is one chair for two students', () => {
    const s: School = { ...SCHOOL, students: SCHOOL.students.map((x) => (x.id === 'jordan' ? { ...x, rooms: { ...x.rooms, 3: '202' } } : x)) };
    expect(brokenIn(checkPeriod(s, day('crutches'), 3))).toEqual(['maya', 'jordan']);
    expect(coverOptions(s, day('crutches'), 'jordan', 3)).toEqual([]);
  });

  it('moving the nurse to a student leaves clinic medicine behind', () => {
    const d = assign(day(), { student: 'theo', period: 4, staff: 'adeyemi' });
    expect(ruleIds(d, 'amira', 4)).toEqual(['MED-1']);
  });

  it('drops assignments once the plan works without them', () => {
    let d = assign(day('ortiz'), { student: 'maya', period: 3, staff: 'kaur' });
    d = assign(d, { student: 'theo', period: 3, staff: 'novak' });
    expect(dropUnneeded(SCHOOL, d).assignments).toHaveLength(2);
    expect(dropUnneeded(SCHOOL, { ...d, staffHere: day().staffHere, substitutes: [] }).assignments).toEqual([]);
  });
});

describe('the building', () => {
  it('uses only rooms that exist, with at most three people in a room (six in the cafeteria)', () => {
    for (const mix of everyMix) {
      const d = day(...mix);
      for (const p of PERIODS) {
        const count = new Map<string, number>();
        const add = (id: string) => {
          expect(SCHOOL.rooms[id], id).toBeDefined();
          count.set(id, (count.get(id) ?? 0) + 1);
        };
        for (const c of checkPeriod(SCHOOL, d, p)) add(c.room!);
        for (const s of SCHOOL.staff) if (d.staffHere[s.id]) add(postFor(SCHOOL, d, s, p)!.room);
        for (const [id, n] of count) expect(n, `${id} in period ${p}`).toBeLessThanOrEqual(id === 'cafeteria' ? 6 : 3);
      }
    }
  });
});
