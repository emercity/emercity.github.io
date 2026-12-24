// A simple keyword search. Every word in WORDS appears in the tuning plans (score.mjs checks), so nothing leaks from the held-out ones.
import { readFileSync, writeFileSync } from 'node:fs';
export const WORDS = {
  helps: ['walks out with', 'brings', 'stays', 'takes', 'transfers', 'carry', 'meets', 'beside him', 'lets', 'shows', 'push him', 'with Mr'],
  absent: ['is out', 'is away', 'absent', 'alternate', 'second person', "isn't in"],
  training: ['trained', 'training', 'course', 'current', 'practiced giving', 'knows'],
  equipment: ['evacuation chair', 'folding wheelchair', 'loaner wheelchair', 'crutches', 'walker', 'AED', 'knee scooter', 'stroller', 'sunglasses', 'wheelchair'],
  route: ['Stairwell', 'Door', 'exit', 'ramp'],
  medicine: ['glucagon', 'epinephrine', 'albuterol', 'hydrocortisone', 'clonazepam', 'inhaler'],
  alert: ['pager', 'touch on the shoulder', 'picture card'],
  noEquipment: ['No equipment'],
  noMedicine: ['No medication', 'No medicine', 'any medicine', 'no rescue medication'],
  noAlert: ['no special alert'],
};
const NAME = /\b(?:Mr|Ms|Mrs|Dr|Coach|Nurse)\.? [A-Z][a-z]+/g;
const has = (s, words) => words.find((w) => s.toLowerCase().includes(w.toLowerCase()));

export function search(text) {
  const sentences = text.replace(/\b(Mr|Ms|Mrs|Dr)\. /g, '$1_ ').split(/(?<=[.!?])\s+|\n/).map((s) => s.replace(/_ /g, '. '));
  const say = (answer) => ({ answer: answer ?? 'not stated' });
  const first = (words, pick) => { for (const s of sentences) { const w = has(s, words); if (w) { const a = pick(s, w); if (a) return a; } } return null; };
  const names = (s) => s.match(NAME) ?? [];
  const adult = first(WORDS.helps, (s) => names(s)[0]);
  return {
    adult: say(adult),
    backup: say(first(WORDS.absent, (s) => names(s).find((n) => n !== adult))),
    training: say(first(WORDS.training, (s) => s)),
    // The list runs from specific to general, so "evacuation chair" beats "wheelchair".
    equipment: say(WORDS.equipment.find((w) => text.toLowerCase().includes(w.toLowerCase())) ?? (first(WORDS.noEquipment, () => 'x') && 'none needed')),
    route: say(first(WORDS.route, (s) => s.match(/Stairwell [A-Z]\b|Door \d+|\w+ exit|\w+ ramp(?: by the \w+)?/)?.[0])),
    medicine: say(first(WORDS.medicine, (_, w) => w) ?? (first(WORDS.noMedicine, () => 'x') && 'none needed')),
    alert: say(first(WORDS.alert, (_, w) => w) ?? (first(WORDS.noAlert, () => 'x') && 'none needed')),
  };
}

export function run(half) {
  const ids = JSON.parse(readFileSync('split.json'))[half];
  const plans = Object.fromEntries(ids.map((id) => [id, { items: search(readFileSync(`plans/${id}.txt`, 'utf8')) }]));
  writeFileSync(`results/keywords-${half}.json`, JSON.stringify({ model: 'keywords', plans }, null, 1));
}
