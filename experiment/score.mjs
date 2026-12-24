// usage: node score.mjs <tune|held-out> <name> [name...] [--show]
import { readFileSync } from 'node:fs';
import { WORDS, run } from './keywords.mjs';
const [half, ...rest] = process.argv.slice(2);
const show = rest.includes('--show');
/** --raw scores the model's words as they came, without the quote check. */
const raw_ = rest.includes('--raw');
const flat = (s) => String(s).toLowerCase().replace(/[“”"'’‘]/g, '').replace(/\s+/g, ' ').trim().replace(/[.…]+$/, '');
const key = JSON.parse(readFileSync('key.json'));
const split = JSON.parse(readFileSync('split.json'));

const tuneText = split.tune.map((id) => readFileSync(`plans/${id}.txt`, 'utf8')).join('\n').toLowerCase();
for (const w of Object.values(WORDS).flat()) if (!tuneText.includes(w.toLowerCase())) throw new Error(`Keyword "${w}" isn't in the tuning plans.`);

export const kindOf = (a) => (!a || /^\W*not (stated|specified|mentioned)/i.test(a) ? 'not-stated' : /^\W*(none|no\b|not needed|not required)/i.test(a) ? 'none' : 'value');
for (const name of rest.filter((x) => !x.startsWith('--'))) {
  if (name === 'keywords') run(half);
  const data = JSON.parse(readFileSync(`results/${name}-${half}.json`));
  const n = { needs: 0, found: 0, missed: 0, madeUp: 0, silent: 0, correctNotStated: 0, falseAllClear: 0, none: 0, correctNone: 0, broken: 0, quotes: 0, realQuotes: 0 };
  const wrong = [];
  for (const id of split[half]) {
    const k = key.find((x) => x.id === id);
    const text = readFileSync(`plans/${id}.txt`, 'utf8').replace(/\s+/g, ' ');
    const items = data.plans[id].items;
    if (!items) n.broken++;
    for (const [field, truth] of Object.entries(k.items)) {
      const raw = items?.[field];
      const answer = String((typeof raw === 'object' ? raw?.answer : raw) ?? '');
      const source = typeof raw === 'object' ? raw?.source : '';
      // No quote, no claim: a need or an all-clear whose sentence isn't really in the plan is treated as not stated.
      const quoted = typeof source === 'string' && source.trim().length > 3 && flat(text).includes(flat(source));
      const kind = name === 'keywords' || raw_ || quoted ? kindOf(answer) : 'not-stated';
      if (kind === 'value' && source) { n.quotes++; if (quoted) n.realQuotes++; }
      const right = truth.kind === 'value' && kind === 'value' && new RegExp(truth.accept, 'i').test(answer);
      const note = (what) => wrong.push(`${id} ${k.student} ${field}: ${what}. Key: ${truth.value ?? truth.kind}. Answer: ${answer.slice(0, 110) || '(blank)'}`);
      if (truth.kind === 'value') { n.needs++; if (right) n.found++; else { n.missed++; note('missed'); if (kind === 'value') n.madeUp++; } }
      else {
        if (kind === 'value') { n.madeUp++; note('made up'); }
        if (truth.kind === 'not-stated') { n.silent++; if (kind === 'not-stated') n.correctNotStated++; if (kind === 'none') { n.falseAllClear++; note('false all-clear'); } }
        else { n.none++; if (kind === 'none') n.correctNone++; else if (kind === 'not-stated') note('said not stated, plan says none'); }
      }
    }
  }
  console.log(`${name.padEnd(12)} missed ${n.missed} of ${n.needs} | made up ${n.madeUp} | correct "not stated" ${n.correctNotStated} of ${n.silent} | false all-clear ${n.falseAllClear} | "none" right ${n.correctNone} of ${n.none} | bad JSON ${n.broken} | quotes found in text ${n.realQuotes} of ${n.quotes}${data.seconds ? ` | ${data.seconds}s` : ''}`);
  if (show) console.log(wrong.map((w) => '   ' + w).join('\n'));
}
