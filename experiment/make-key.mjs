// Writes key.json and split.json. Run once, before any plan text exists.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';

const FIELDS = ['adult', 'backup', 'training', 'equipment', 'route', 'medicine', 'alert'];
// "-" is not stated, "0" is none needed. After "~" is the wording the scorer accepts.
const rows = `
01|Noor|wheelchair|IEP section|Ms. Feld|Mr. Osei|evacuation chair~evac|evacuation chair~evac\\w* chair|Stairwell C~stair\\w*\\s*c\\b|-|-|names the case manager who wrote it
02|Caleb|epilepsy|nurse health plan|Mrs. Ibarra|-|seizure first aid~seizure|0|-|midazolam nasal spray~midazolam|-|names last year's aide
03|Priya|deaf|504 plan|-|-|-|-|main entrance~main (entrance|door)|0|flashing light~flash|mentions an interpreter who only works in class
04|Owen|autism|behavior support plan|Ms. Quill|Mr. Tate|crisis prevention~crisis|noise-reducing headphones~headphones|gym doors~gym|-|adult warns him first~(warn|tell|heads)|mentions a quiet room used on normal days
05|Zara|low vision|IEP section|Mr. Lund|-|sighted guide~sighted|white cane~cane|Stairwell A~stair\\w*\\s*a\\b|0|-|mentions large-print worksheets
06|Mateo|broken leg|email from the nurse|-|-|-|crutches~crutch|-|-|-|mentions the elevator, used only on normal days
07|Hana|diabetes|nurse health plan|Nurse Pell|Ms. Dorsey|glucagon~glucagon|-|-|glucagon~glucagon|-|mentions daily insulin at lunch
08|Elijah|peanut allergy|nurse health plan|-|-|epinephrine~(epineph|epipen|auto-?inject)|-|-|epinephrine auto-injector~(epineph|epipen|auto-?inject)|-|mentions a peanut-free table
09|Sofia|muscular dystrophy|IEP section|Mr. Bright|Ms. Yoo|-|evacuation sled~sled|Stairwell D~stair\\w*\\s*d\\b|-|0|mentions a power chair that stays behind
10|Jamal|hard of hearing|504 plan|Ms. Crane|-|-|-|east exit~east|-|vibrating pager~(pager|vibrat)|mentions captions on videos
11|Lily|asthma|nurse health plan|-|-|-|-|-|albuterol inhaler~(albuterol|inhaler)|-|names a doctor
12|Devon|cerebral palsy|IEP section|Mr. Hask|Mrs. Lim|lifting and transfers~(lift|transfer)|walker~walker|ramp by the cafeteria~(ramp|cafeteria)|0|-|names a physical therapist
13|Grace|Down syndrome|IEP section|Ms. Ferro|Ms. Adler|-|0|-|-|hand signal~(hand|signal)|mentions a buddy, who isn't the adult
14|Tyler|PTSD|504 plan|Mr. Noonan|-|-|-|side door by the library~(side door|library)|-|call before a drill~(call|phone)|mentions a counselor he sees weekly
15|Amara|heart condition|nurse health plan|Ms. Bae|Coach Rudd|CPR and AED~(cpr|aed)|portable AED~(aed|defib)|-|-|-|mentions a limit on running
16|Ben|blind|IEP section|Mrs. Vance|-|orientation and mobility~(orientation|mobility)|-|Stairwell B~stair\\w*\\s*b\\b|-|0|mentions a braille display
17|Ines|wheelchair|building evacuation plan|-|-|-|evacuation chair~evac\\w* chair|Stairwell A~stair\\w*\\s*a\\b|-|-|names the fire marshal
18|Kofi|autism, nonspeaking|IEP section|Ms. Ruiz|Mr. Park|-|speech tablet~(tablet|speech|aac|communicat)|-|-|-|mentions a weighted vest for class
19|Ruby|concussion|email from the nurse|-|-|-|sunglasses~sunglass|-|0|-|mentions screen breaks
20|Leo|epilepsy|nurse health plan|Mr. Dane|Ms. Kerr|seizure response~seizure|VNS magnet~(vns|magnet)|-|diazepam~diazepam|-|mentions a daily medicine taken at home
21|Yusuf|ventilator|nurse health plan|Nurse Hale|Ms. Toomey|ventilator care~vent|portable ventilator~vent|Stairwell E~stair\\w*\\s*e\\b|-|-|mentions a spare battery being charged
22|Chloe|deafblind|IEP section|Ms. Arnett|-|tactile signing~tactile|-|-|-|touch on the shoulder~(touch|tap|shoulder)|mentions large-print labels
23|Marcus|sprained ankle|email from a coach|Coach Ames|-|-|loaner wheelchair~wheelchair|front ramp~(front|ramp)|-|-|mentions practice he will miss
24|Tessa|adrenal insufficiency|nurse health plan|Nurse Orr|Mrs. Gant|giving an injection~inject|-|-|hydrocortisone~(hydrocort|solu-?cortef)|-|mentions sick-day calls home
25|Arjun|autism, may run|behavior support plan|Mr. Sloan|-|-|0|Door 7~(door\\s*(7|seven))|-|picture card~(picture|card|visual)|names a former aide
26|Fiona|joint condition|504 plan|Ms. Pike|Mr. Webb|-|evacuation chair~evac\\w* chair|Stairwell F~stair\\w*\\s*f\\b|0|0|mentions extra time between classes
27|Omar|hearing aids|504 plan|-|-|-|-|-|-|strobe light~(strobe|flash)|mentions preferred seating
28|Skye|anxiety|504 plan|Ms. Lowell|Dr. Finch|-|-|-|-|text message~(text|message)|mentions a breathing exercise
29|Diego|spina bifida|IEP section|Mr. Crewe|-|evacuation chair~evac|evacuation chair~evac\\w* chair|Stairwell B~stair\\w*\\s*b\\b|-|-|mentions leg braces worn in PE
30|Wren|hemophilia|nurse health plan|Nurse Voss|-|-|-|-|clotting factor~(factor|clotting)|-|mentions contact sports
31|Malik|hearing loss|IEP section|Ms. Tully|Ms. Roper|sign language~sign|-|west doors~west|0|flashing alarm~flash|mentions a notetaker
32|Nadia|Rett syndrome|nurse health plan|Mrs. Kell|Ms. Orcutt|seizure care~seizure|adaptive stroller~stroller|Stairwell C~stair\\w*\\s*c\\b|clonazepam~clonazepam|-|names her neurologist
33|Peter|foot surgery|email from a parent|-|-|-|knee scooter~(scooter|knee)|-|-|-|mentions a follow-up visit
34|Imani|fainting (POTS)|504 plan|Mr. Voight|-|-|folding wheelchair~wheelchair|-|0|-|mentions salty snacks allowed in class
35|Jonah|oxygen use|nurse health plan|Ms. Selby|Mr. Innes|oxygen tank handling~oxygen|portable oxygen tank~oxygen|-|-|-|mentions a concentrator that stays in the clinic
36|Aisha|low vision|teacher note|-|-|-|-|Stairwell D~stair\\w*\\s*d\\b|-|-|mentions sitting near the board
37|Colin|intellectual disability|IEP section|Mr. Reyes|Mrs. Shaw|-|-|Door 3~(door\\s*(3|three))|0|picture card~(picture|card|visual)|mentions a classmate he likes
38|Vera|sting allergy|nurse health plan|Ms. Nash|-|epinephrine~(epineph|epipen|auto-?inject)|-|-|epinephrine auto-injector~(epineph|epipen|auto-?inject)|-|mentions outdoor lunch
39|Samir|wheelchair|meeting notes|Mr. Cho|-|-|evacuation chair~evac\\w* chair|-|-|-|the team hasn't agreed on a stairwell
40|Hollis|prosthetic leg|IEP section|Ms. Everly|Mr. Dunmore|-|spare crutches~crutch|Stairwell A~stair\\w*\\s*a\\b|-|-|mentions a PE alternative
`.trim().split('\n');

if (existsSync('plans') && readdirSync('plans').length) throw new Error('Plan text already exists. The key comes first.');
const cell = (raw, field) => {
  if (raw === '-') return { kind: 'not-stated' };
  if (raw === '0') return { kind: 'none' };
  const [value, accept] = raw.split('~');
  return { kind: 'value', value, accept: accept ?? value.split(' ').at(-1).toLowerCase() };
};
const key = rows.map((line) => {
  // A | inside brackets belongs to an accepted wording, not to the columns.
  const c = line.replace(/\([^)]*\)/g, (m) => m.replaceAll('|', '\u0001')).split('|').map((x) => x.replaceAll('\u0001', '|'));
  if (c.length !== 12) throw new Error(`${c.length} columns: ${line}`);
  return { id: c[0], student: c[1], about: c[2], document: c[3], items: Object.fromEntries(FIELDS.map((f, i) => [f, cell(c[4 + i], f)])), distractor: c[11] };
});
let a = 20261223;
const random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ids = key.map((k) => k.id);
for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
const split = { tune: ids.slice(0, 20).sort(), 'held-out': ids.slice(20).sort() };
const text = JSON.stringify(key, null, 1);
writeFileSync('key.json', text);
writeFileSync('split.json', JSON.stringify(split, null, 1));
writeFileSync('results/key-first.json', JSON.stringify({ written: new Date().toISOString(), sha256: createHash('sha256').update(text).digest('hex'), plansOnDisk: 0 }, null, 1));
for (const [name, list] of Object.entries(split)) {
  const n = { value: 0, none: 0, 'not-stated': 0 };
  for (const k of key) if (list.includes(k.id)) for (const f of FIELDS) n[k.items[f].kind]++;
  console.log(name, list.join(' '), n);
}
