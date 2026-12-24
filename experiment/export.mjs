// Writes src/site/first-try.json: every need in the held-out plans, and whether each method found it.
// Same matching rule as score.mjs, which stays frozen. A test checks that the two agree.
import { readFileSync, writeFileSync } from 'node:fs';
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const key = read('key.json');
const ids = read('split.json')['held-out'];
const [model, words] = ['qwen3.5-9b', 'keywords'].map((n) => read(`results/${n}-held-out.json`).plans);
const flat = (s) => String(s ?? '').toLowerCase().replace(/[“”"'’‘]/g, '').replace(/\s+/g, ' ').trim().replace(/[.…]+$/, '');
const blank = /^\W*(not (stated|specified|mentioned)|none|no\b)/i;
const needs = key.filter((k) => ids.includes(k.id)).flatMap((k) => Object.entries(k.items).filter(([, v]) => v.kind === 'value').map(([item, v]) => {
  const text = flat(readFileSync(new URL(`plans/${k.id}.txt`, import.meta.url), 'utf8'));
  const hit = (a) => !!a && !blank.test(a) && new RegExp(v.accept, 'i').test(a);
  const m = model[k.id].items[item];
  return { student: k.student, item, need: v.value, model: hit(m.answer) && flat(m.source).length > 3 && text.includes(flat(m.source)), words: hit(words[k.id].items[item].answer) };
}));
writeFileSync(new URL('../src/site/first-try.json', import.meta.url), JSON.stringify(needs, null, 1) + '\n');
console.log(needs.length, 'needs; model missed', needs.filter((n) => !n.model).length, '; keyword search missed', needs.filter((n) => !n.words).length);
