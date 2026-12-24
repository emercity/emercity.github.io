import css from '../src/site/style.css?raw';
import html from '../index.html?raw';
import sources from '../sources.html?raw';
import { describe, expect, it } from 'vitest';
import { BEATS, along, reach } from '../src/site/curtain';

describe('the opening', () => {
  it('builds in order and is over in about three seconds', () => {
    const times = Object.values(BEATS);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(BEATS.over).toBeLessThan(3250);
  });

  it('grows steadily: never backwards, never with a jump', () => {
    const widths = Array.from({ length: 140 }, (_, i) => reach(i * 16));
    for (const [i, w] of widths.entries()) if (i) { expect(w).toBeGreaterThanOrEqual(widths[i - 1]!); expect(w - widths[i - 1]!).toBeLessThan(12); }
    expect(widths.at(-1)).toBeCloseTo(297.6, 1);
    expect([along([0.5, 0, 0.14, 1], 0), along([0.5, 0, 0.14, 1], 1)]).toEqual([0, 1]);
  });

  it('is never forced on anyone: not for reduced motion, a link into the page, the back button or a second visit', () => {
    const decides = html.match(/<script>([\s\S]*?)<\/script>/)![1]!;
    for (const rule of ['prefers-reduced-motion: reduce', '!location.hash', "!== 'back_forward'", "getItem('opened')"]) expect(decides).toContain(rule);
    expect(sources).not.toContain('curtain');
  });

  it('cannot leave the page covered if it fails to start', () => {
    expect(css).toMatch(/\.curtain body::before \{[^}]*animation: give-up 0s 4s forwards/);
    expect(css).toMatch(/@keyframes give-up \{ to \{ visibility: hidden/);
  });
});
