import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const lines = execFileSync('node', ['score.mjs', 'held-out', 'qwen3.5-9b', 'keywords'], { cwd: new URL('../experiment', import.meta.url), encoding: 'utf8' }).trim().split('\n');
const [model, words] = lines.map((l) => {
  const [, missed, needs, madeUp, right, silent] = l.match(/missed (\d+) of (\d+) \| made up (\d+) \| correct "not stated" (\d+) of (\d+)/).map(Number);
  return { missed, needs, madeUp, right, silent };
});
const page = read('index.html').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the early results on the page', () => {
  it('come from files that have not changed since they were frozen', () => {
    const frozen = JSON.parse(read('experiment/results/frozen.json'));
    const hash = (f) => createHash('sha256').update(read(`experiment/${f}`)).digest('hex');
    expect([hash('prompt.txt'), hash('keywords.mjs'), hash('score.mjs'), hash('key.json'), hash('split.json')]).toEqual([frozen.prompt, frozen.keywords, frozen.scorer, frozen.key, frozen.split]);
  });

  it('match the scorer, number for number', () => {
    expect(page).toContain(`Missed needs ${model.missed} of ${model.needs} ${words.missed} of ${words.needs}`);
    expect(page).toContain(`Made-up needs ${model.madeUp} ${words.madeUp}`);
    expect(page).toContain(`when the plan was silent ${model.right} of ${model.silent} ${words.right} of ${words.silent}`);
  });

  it('draw one square per need, with the same misses', () => {
    const needs = JSON.parse(read('src/site/first-try.json'));
    expect(needs).toHaveLength(model.needs);
    expect(needs.filter((n) => !n.model)).toHaveLength(model.missed);
    expect(needs.filter((n) => !n.words)).toHaveLength(words.missed);
  });

  it('say what the test was not', () => {
    for (const s of ['wasn’t a blind test', 'made-up plans', 'Claude']) expect(page).toContain(s);
    expect(page).not.toMatch(/haven’t run a model|don’t have results yet/);
  });
});
