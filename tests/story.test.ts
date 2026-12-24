import html from '../index.html?raw';
import { describe, expect, it } from 'vitest';
import { checkDay, coverOptions } from '../src/rules/check';
import { drill } from '../src/rules/drill';
import { factsFor } from '../src/rules/facts';
import { RULES } from '../src/rules/rules';
import { dayFrom } from '../src/school/day';
import { SCHOOL } from '../src/school/school';
import { SCENES, type Beat } from '../src/site/story';

const dayOf = (b: Exclude<Beat, 'try'>) => dayFrom(SCENES[b].changes, SCENES[b].assignments);
const breaks = (b: Exclude<Beat, 'try'>) => checkDay(SCHOOL, dayOf(b)).filter((c) => !c.holds).map((c) => `${c.student} ${c.period}`).sort();
const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the story says only what the rules say', () => {
  it('has a step on the page for every scene, plus the one visitors control', () => {
    const beats = [...html.matchAll(/data-beat="(\w+)"/g)].map((m) => m[1]);
    expect(beats).toEqual([...Object.keys(SCENES), 'try']);
  });

  it('invites a click on the opening screen, on a student who is really there', () => {
    expect(SCENES.open.cast).toEqual(['maya']);
    expect(factsFor(SCHOOL, dayOf('open'), SCHOOL.students.find((s) => s.id === 'maya')!, SCENES.open.period).room!.id).toBe('204');
    expect(html).toMatch(/id="nudge" aria-hidden="true" hidden>/);
  });

  it('Maya has a good plan: every plan holds, and Ms. Ortiz takes the chair down Stairwell A', () => {
    expect(breaks('open')).toEqual([]);
    expect(breaks('plan')).toEqual([]);
    const maya = SCHOOL.students.find((s) => s.id === 'maya')!;
    const f = factsFor(SCHOOL, dayOf('plan'), maya, 3);
    expect([f.room!.id, f.helper!.staff.id, maya.plan!.route!.usual, maya.plan!.stairs]).toEqual(['204', 'ortiz', 'A', 'chair']);
  });

  it('Mr. Gray fills in, has not been told, and is not trained', () => {
    expect(dayOf('sick').substitutes).toEqual([{ staff: 'gray', covers: 'ortiz', told: false }]);
    expect(SCHOOL.staff.find((s) => s.id === 'gray')!.training).toEqual([]);
  });

  it('in the drill, everyone with a plan gets out except Maya', () => {
    expect(drill(SCHOOL, dayOf('alarm'), 3).filter((s) => !s.out).map((s) => s.student)).toEqual(['maya']);
  });

  it('the check finds the periods the text names', () => {
    expect(breaks('check')).toEqual(['maya 3', 'maya 5', 'nico 2', 'nico 6']);
    expect(text).toContain('Maya’s plan breaks in periods 3 and 5. Nico’s breaks in 2 and 6.');
  });

  it('Mr. Abara is the first person the rules suggest, and he covers third period', () => {
    const [first] = coverOptions(SCHOOL, dayOf('check'), 'maya', 3);
    expect([first!.staff.id, first!.breaks]).toEqual(['abara', []]);
    expect(breaks('cover')).not.toContain('maya 3');
  });

  it('counts the rules correctly in the comparison table', () => {
    expect(text).toContain(`${RULES.length} so far in the model above`);
  });
});

describe('the copy keeps the brief\'s promises', () => {
  it('credits all four of us and says what has not been reviewed', () => {
    for (const name of ['Pranav Venkateswaran', 'Siddarth Sankar', 'Akshay Chapuri', 'Siva Annand']) expect(text).toContain(name);
    expect(text).toContain('No professional has reviewed our rules.');
  });

  it('avoids the words and punctuation we agreed to avoid', () => {
    expect(text).not.toMatch(/—|→| · |revolutioni|empower|seamless|cutting-edge|leverage|robust|game-chang|transform|harness|unlock|holistic|wheelchair-bound|in today.s world|not just/i);
    expect(text).not.toMatch(/published|accepted/i);
  });
});
