import css from '../src/site/style.css?raw';
import { describe, expect, it } from 'vitest';
import * as paint from '../src/model/colors';
import { contrastRatio } from '../src/site/contrast';

// Read from the stylesheet itself, so a changed color can't slip past.
const token = (name: string): string => css.match(new RegExp(`--${name}: (#[0-9A-Fa-f]{6})`))![1]!;

describe('WCAG AA contrast (4.5:1)', () => {
  it.each([
    ['navy', 'white'], ['navy', 'field'], ['navy', 'tint'], ['navy', 'practice'], ['deep', 'white'],
    ['quiet', 'white'], ['quiet', 'tint'],
    ['broken', 'white'],
  ])('%s and %s', (a, b) => expect(contrastRatio(token(a), token(b))).toBeGreaterThanOrEqual(4.5));

  it('paints the model in the page\'s own red, green and navy', () => {
    const hex = (n: number) => `#${n.toString(16).padStart(6, '0').toUpperCase()}`;
    expect([hex(paint.RED), hex(paint.GREEN), hex(paint.NAVY)]).toEqual([token('broken'), token('open'), token('navy')]);
  });

  it('has no shadows under things, no gradients, no blur and no rounded corners', () => {
    expect(css).not.toMatch(/gradient|backdrop-filter|text-transform|drop-shadow/);
    const rounded = [...css.matchAll(/([^{}]+)\{[^{}]*border-radius: ([^;}]+)/g)].filter((m) => m[2] !== '0').map((m) => m[1]!.trim());
    expect(rounded).toEqual([]);
    for (const m of css.matchAll(/box-shadow: ([^;}]+)/g)) expect(m[1]).toMatch(/^inset/);
  });

  it('uses red only for broken plans, and green only inside the model', () => {
    const using = (name: string) => [...css.matchAll(new RegExp(`([^{}]+)\\{[^{}]*var\\(--${name}\\)`, 'g'))].map((m) => m[1]!.trim());
    expect(using('broken').length).toBeGreaterThan(3);
    for (const s of using('broken')) expect(s).toMatch(/broken/);
    expect(using('open')).toEqual([]);
    const loose = css.replace(/:root \{[\s\S]*?\n\}/, '').match(/#(C8102E|1E7F4F)/gi);
    expect(loose).toBeNull();
  });
});
