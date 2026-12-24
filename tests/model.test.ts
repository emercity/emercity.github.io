import { describe, expect, it } from 'vitest';
import { makeCrowd, EMPTY } from '../src/model/crowd';
import { COURTYARD, isHall, personSpot, planSpotOutside, ROOM_RECTS, STAIR_RECTS, walk, wayOut, type Place, type Spot } from '../src/model/plan';
import { checkPeriod } from '../src/rules/check';
import { drill } from '../src/rules/drill';
import { postFor } from '../src/rules/facts';
import { PERIODS } from '../src/rules/types';
import { CHANGE_IDS, dayFrom, dayWith, NO_CHANGES, setClosed, setOut } from '../src/school/day';
import { SCHOOL } from '../src/school/school';

const rooms = Object.keys(SCHOOL.rooms);
const place = (room: string): Place => ({ room, spot: personSpot(room, 0) });
const inCourtyard = (s: Spot) => s.x > COURTYARD.x0 && s.x < COURTYARD.x1 && s.z > COURTYARD.z0 && s.z < COURTYARD.z1;

/** Samples a path finely enough to notice someone crossing the courtyard or changing floors off the stairs. */
function samples(path: Spot[]): Spot[] {
  return path.slice(1).flatMap((b, i) => {
    const a = path[i]!;
    return Array.from({ length: 20 }, (_, n) => ({ x: a.x + ((b.x - a.x) * n) / 20, z: a.z + ((b.z - a.z) * n) / 20, f: a.f + ((b.f - a.f) * n) / 20 }));
  });
}

describe('the model building', () => {
  it('has a place for every room the rules know, on the same floor', () => {
    for (const id of rooms) if (!isHall(id)) expect(ROOM_RECTS[id]!.f + 1, id).toBe(SCHOOL.rooms[id]!.floor);
  });

  it('never walks anyone through the courtyard, and only changes floors in an open stairwell', () => {
    for (const a of rooms) for (const b of rooms) for (const open of [['A', 'B'], ['A'], ['B']] as const) {
      for (const s of samples(walk(place(a), place(b), open))) {
        expect(inCourtyard(s), `${a} to ${b}`).toBe(false);
        if (s.f > 0.01 && s.f < 0.99) expect(open.some((id) => s.x >= STAIR_RECTS[id].x0 && s.x <= STAIR_RECTS[id].x1), `${a} to ${b}`).toBe(true);
      }
    }
  });

  it('gets outside from every room', () => {
    for (const a of rooms) {
      const end = wayOut(place(a), planSpotOutside(0), ['A']).at(-1)!;
      expect([end.f, end.z > 40]).toEqual([0, true]);
    }
  });

  it('keeps classes out of the rooms it calls empty, and no plan student or teacher starts there', () => {
    const crowd = makeCrowd();
    for (const p of PERIODS) {
      for (const c of crowd) expect(EMPTY[p]).not.toContain(c.seat[p].room);
      for (const s of SCHOOL.students) expect(EMPTY[p].filter((r) => !['202', '210'].includes(r))).not.toContain(s.rooms[p]);
      for (const s of SCHOOL.staff) if (s.posts[p]!.teaching) expect(EMPTY[p]).not.toContain(s.posts[p]!.room);
    }
  });
});

describe('the drill', () => {
  it('gets out exactly the students whose plans hold, for every mix of changes', () => {
    for (let n = 0; n < 16; n++) {
      const day = dayWith(new Set(CHANGE_IDS.filter((_, i) => n & (1 << i))));
      for (const p of PERIODS) {
        const holds = new Map(checkPeriod(SCHOOL, day, p).map((c) => [c.student, c.holds]));
        for (const step of drill(SCHOOL, day, p)) expect(step.out).toBe(holds.get(step.student));
      }
    }
  });

  it('sends nobody down a closed stairwell', () => {
    const day = dayWith(new Set(['stairwell'] as const));
    for (const p of PERIODS) for (const step of drill(SCHOOL, day, p)) expect(step.stair).not.toBe('B');
  });

  it('leaves Dev at the closed stairwell and Maya in Room 204', () => {
    const step = (id: string, change: 'ortiz' | 'stairwell') => drill(SCHOOL, dayWith(new Set([change])), 3).find((s) => s.student === id)!;
    expect(step('dev', 'stairwell')).toMatchObject({ out: false, stopsAt: 'B' });
    expect(step('maya', 'ortiz')).toMatchObject({ out: false, stopsAt: 'room', adult: null });
  });
});

describe('changes a visitor makes up', () => {
  it('any adult can go home, and the rules still give a reason for every gap', () => {
    for (const s of SCHOOL.staff) {
      const day = dayFrom(setOut(NO_CHANGES, s.id, true));
      for (const p of PERIODS) for (const c of checkPeriod(SCHOOL, day, p)) for (const g of c.gaps) expect(g.reason).toMatch(/\.$/);
    }
    expect(checkPeriod(SCHOOL, dayFrom(setOut(NO_CHANGES, 'adeyemi', true)), 1).filter((c) => !c.holds).map((c) => c.student)).toEqual(['amira']);
  });

  it('closing both stairwells breaks every plan upstairs', () => {
    const day = dayFrom(setClosed(setClosed(NO_CHANGES, 'A', true), 'B', true));
    for (const p of PERIODS) for (const c of checkPeriod(SCHOOL, day, p)) expect(c.holds).toBe(SCHOOL.rooms[c.room!]!.floor === 1);
  });

  it('posts still exist for everyone who is here', () => {
    for (const s of SCHOOL.staff) for (const p of PERIODS) expect(postFor(SCHOOL, dayWith(new Set()), s, p)).not.toBeNull();
  });
});
