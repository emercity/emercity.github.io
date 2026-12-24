import { EMPTY } from '../model/crowd';
import type { Pick, Stage } from '../model/stage';
import { assign, checkDay, coverOptions, dropUnneeded, type CoverOption } from '../rules/check';
import { drill as planDrill, type DrillStep } from '../rules/drill';
import { factsFor, NEEDS_TRAINING, postFor } from '../rules/facts';
import { trainedPhrase } from '../rules/rules';
import { PERIODS, type Assignment, type Check, type Period, type StairId, type StudentId } from '../rules/types';
import { CHANGE_IDS, CHANGES, dayFrom, isOn, NO_CHANGES, setClosed, setOut, turn, type ChangeId, type Changes } from '../school/day';
import { BELLS, SCHOOL } from '../school/school';
import { SCENES, type Beat, type Scene } from './story';
import firstTry from './first-try.json';
import { capital, countingOn, curl, list, roomName, roomsInWords, staffOf, studentOf, whyItHolds } from './words';

type Child = Node | string | false | null | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | boolean | ((e: Event) => void)> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') node.addEventListener(k, v);
    else if (typeof v === 'boolean') node.toggleAttribute(k, v);
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c): c is Node | string => !!c));
  return node;
}
const $ = <T extends Element = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const sr = (text: string) => h('span', { class: 'sr' }, text);

/** `uncovered` resolves once the visitor can see the school, which is when it should rise. */
export async function start(uncovered: Promise<void> = Promise.resolve()): Promise<void> {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wide = matchMedia('(min-width: 1100px)');

  let changes: Changes = NO_CHANGES;
  let assignments: readonly Assignment[] = [];
  let period: Period = 3;
  let picked: Pick | null = null;
  let note = '';
  let playing = 0;
  let stage: Stage | null = null;
  interface Drill { steps: readonly DrillStep[]; done: Map<StudentId, boolean>; over: boolean }
  let drill = null as Drill | null;
  let beat: Beat = 'open';
  /** What the visitor had going in the last step, kept while they reread the story. */
  let theirs: { changes: Changes; assignments: readonly Assignment[]; period: Period; picked: Pick | null } = { changes: NO_CHANGES, assignments: [], period: 3, picked: null };
  const scene = (): Scene | null => (beat === 'try' ? null : SCENES[beat]);
  /** On the opening screen visitors can look around. They can change things once the story is over. */
  const looking = () => beat === 'open';
  let touched = false;

  const today = () => dayFrom(changes, assignments);
  const inPeriod = (all: readonly Check[], p: Period) => all.filter((c) => c.period === p);
  const broken = (checks: readonly Check[]) => checks.filter((c) => !c.holds);
  const pickStudent = (id: StudentId): Pick => ({ kind: 'student', id });

  // ───────── What a visitor can do ─────────

  /** Makes a change, then shows the visitor something it broke. */
  function change(next: Changes, keep: Pick | null = null): void {
    stopEverything();
    const was = new Set(broken(checkDay(SCHOOL, today())).map((c) => c.student + c.period));
    changes = next;
    const none = !changes.out.length && !changes.closed.length && !changes.moves.length && !changes.crutches;
    assignments = none ? [] : dropUnneeded(SCHOOL, today()).assignments;
    note = '';
    const fresh = broken(checkDay(SCHOOL, today())).filter((c) => !was.has(c.student + c.period));
    const target = fresh.find((c) => c.period === period) ?? fresh[0];
    if (target) {
      if (target.period !== period) note = `Skipped ahead to period ${target.period}, the first one this breaks.`;
      period = target.period;
      picked = pickStudent(target.student);
    } else picked = keep;
    if (picked?.id === 'jordan' && !changes.crutches) picked = null;
    render();
  }

  /** Moves the model to a step of the story, or hands it to the visitor at the end. */
  function tell(next: Beat): void {
    if (next === beat) return;
    if (beat === 'try') theirs = { changes, assignments, period, picked };
    stopEverything();
    beat = next;
    note = '';
    const s = scene();
    if (s) ({ changes, assignments, period } = s), (picked = s.student ? pickStudent(s.student) : null);
    else ({ changes, assignments, period, picked } = theirs);
    render();
    if (s?.drill) {
      const mine: Drill = { steps: planDrill(SCHOOL, today(), period), done: new Map(), over: false };
      drill = mine;
      stage?.startDrill(mine.steps, () => {}, () => {}, 1.5);
    }
  }

  function pick(next: Pick | null): void {
    if (drill || (scene() && !looking())) return;
    if (looking() && next) touched = true;
    picked = next && picked?.kind === next.kind && picked.id === next.id ? null : next;
    note = '';
    render();
  }

  function goTo(p: Period, next: Pick | null = null): void {
    stopEverything();
    period = p;
    const bad = broken(inPeriod(checkDay(SCHOOL, today()), p));
    if (next) picked = next;
    else if (bad[0] && !(picked?.kind === 'student' && bad.some((c) => c.student === picked!.id))) picked = pickStudent(bad[0].student);
    note = '';
    render();
  }

  function cover(option: CoverOption, student: StudentId): void {
    assignments = assign(today(), { student, period, staff: option.staff.id }).assignments;
    picked = pickStudent(option.breaks[0] ?? student);
    note = `${option.staff.name} is on the way to ${studentOf(student).name}.${option.breaks.length ? ` That breaks ${list(option.breaks.map((id) => `${studentOf(id).name}'s`))} plan.` : ''}`;
    render();
    $('#card').focus({ preventScroll: true });
  }

  function reset(): void {
    stopEverything();
    changes = NO_CHANGES;
    assignments = [];
    period = 3;
    picked = null;
    note = '';
    render();
    $('#verdict').focus({ preventScroll: true });
  }

  function stopEverything(): void {
    clearTimeout(playing);
    playing = 0;
    if (drill) { drill = null; stage?.endDrill(); }
  }

  function play(): void {
    if (playing) { stopEverything(); render(); return; }
    stopEverything();
    picked = null;
    period = 1;
    const next = () => {
      if (period === 7) { playing = 0; render(); return; }
      period = (period + 1) as Period;
      render();
      playing = window.setTimeout(next, 3600);
    };
    playing = window.setTimeout(next, 2800);
    note = '';
    render();
  }

  function runDrill(): void {
    stopEverything();
    picked = null;
    note = '';
    const steps = planDrill(SCHOOL, today(), period);
    const mine: Drill = { steps, done: new Map(), over: false };
    drill = mine;
    render();
    if (wide.matches) $('#card').focus({ preventScroll: true });
    const report = (id: StudentId, out: boolean) => { if (drill === mine) { mine.done.set(id, out); render(); } };
    const over = () => { if (drill === mine) { mine.over = true; render(); } };
    if (stage) stage.startDrill(steps, report, over);
    else { for (const s of steps) mine.done.set(s.student, s.out); over(); }
  }

  // ───────── Controls that never change ─────────

  $('.changes').append(...CHANGE_IDS.map((id: ChangeId) =>
    h('button', { type: 'button', role: 'switch', 'data-change': id, 'aria-checked': 'false', click: () => change(turn(changes, id, !isOn(changes, id))) }, h('span', { class: 'box', 'aria-hidden': 'true' }), CHANGES[id])));
  $('.bells').append(...PERIODS.map((p) =>
    h('label', { 'data-period': String(p) },
      h('input', { type: 'radio', name: 'period', value: String(p), checked: p === period, change: () => goTo(p) }),
      h('span', { class: 'bell' }, sr('Period '), h('b', {}, String(p)), h('span', { class: 'time' }, BELLS[p].start), h('span', { class: 'count' })))));
  $('#reset').addEventListener('click', reset);
  $('#drill').addEventListener('click', runDrill);
  $('#play').addEventListener('click', play);
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-view]')) b.addEventListener('click', () => {
    stage?.setBuilding(b.dataset.view === 'building');
    for (const other of document.querySelectorAll('[data-view]')) other.setAttribute('aria-pressed', String(other === b));
  });
  const find = $<HTMLSelectElement>('#find');
  find.addEventListener('change', () => {
    const [kind, id] = find.value.split(':') as [Pick['kind'], string];
    stopEverything();
    picked = kind ? { kind, id } : null;
    note = '';
    render();
    if (picked) $('#card').focus({ preventScroll: wide.matches });
  });

  // ───────── Drawing the current state ─────────

  function render(): void {
    const day = today();
    const all = checkDay(SCHOOL, day);
    const s = scene();
    // Before the check runs, a broken plan looks like any other.
    const now = inPeriod(all, period).map((c): Check => (s?.unseen ? { ...c, holds: true, gaps: [] } : c));
    const bad = broken(now);
    const results = s ? !!s.results : true;
    $('#school').classList.toggle('telling', s !== null);
    $('#school').classList.toggle('results', results);
    $('#school').classList.toggle('looking', looking());
    $('#school').classList.toggle('touched', touched);
    for (const part of ['#strip', '#view', '.find']) $(part).inert = s !== null;
    $('#card').inert = s !== null && !looking();
    $('#who').textContent = looking() && picked ? curl(`${describe(picked)}.`) : '';

    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-change]')) b.setAttribute('aria-checked', String(isOn(changes, b.dataset.change as ChangeId)));
    for (const label of document.querySelectorAll<HTMLLabelElement>('.bells label')) {
      const p = Number(label.dataset.period) as Period;
      const checks = inPeriod(all, p);
      const n = broken(checks).length;
      label.querySelector('input')!.checked = p === period;
      label.querySelector('.count')!.replaceChildren(...(n ? [h('span', { class: 'cross', 'aria-hidden': 'true' }, '✕ '), String(n), h('span', { class: 'word' }, ' broken')] : []));
      label.classList.toggle('has-broken', n > 0);
      // The morning check runs through the day in order, so breaks appear left to right.
      label.style.setProperty('--wait', still ? '0ms' : `${(p - 1) * 60}ms`);
    }

    const elsewhere = PERIODS.filter((p) => p !== period && broken(inPeriod(all, p)).length);
    const verdict = bad.length ? `${bad.length === 1 ? '1 plan is' : `${bad.length} plans are`} broken` : elsewhere.length ? `Period ${period} holds` : 'Every plan holds';
    $('#verdict').replaceChildren(...(verdict.startsWith('Period') ? [] : [sr(`Period ${period}: `)]), verdict);
    $('.strip').classList.toggle('has-broken', bad.length > 0);
    $('#context').textContent = curl(note || (elsewhere.length ? `Also in ${elsewhere.length === 1 ? 'period' : 'periods'} ${list(elsewhere.map(String))}.` : bad.length ? 'Only this period.' : 'In all seven periods.'));
    if (!bad.length && elsewhere.length && !note) $('#context').textContent = `Still broken in ${elsewhere.length === 1 ? 'period' : 'periods'} ${list(elsewhere.map(String))}.`;
    $('#reset').hidden = changes === NO_CHANGES;
    $('#play').textContent = playing ? 'Stop' : 'Play the day';
    $('#play').classList.toggle('playing', playing !== 0);
    $('#school').classList.toggle('drilling', drill !== null);
    $('#drill').textContent = drill && !drill.over ? 'Drill running' : drill ? 'Run it again' : 'Run a fire drill';
    $<HTMLButtonElement>('#drill').disabled = drill !== null && !drill.over;

    const target = picked?.kind === 'student' ? now.find((c) => c.student === picked!.id) : undefined;
    const options = target && !target.holds ? coverOptions(SCHOOL, day, target.student, period).slice(0, 3) : [];
    drawCard(now, bad, target, options, results || (looking() && picked !== null));
    stage?.update({ day, period, checks: now, picked, helpers: drill || s ? [] : options.map((o) => o.staff.id), cast: looking() && picked ? [picked.id] : s?.cast ?? null });
    layout();
    drawFind(day);
    drawDay(all);
    $('#rooms').replaceChildren(...roomsInWords(day, period, now).flatMap((f) => [h('h3', {}, `Floor ${f.floor}`), h('ul', {}, ...f.lines.map((l) => h('li', {}, l)))]));
    if (s) $('#announce').textContent = '';
    else if (!drill) $('#announce').textContent = curl([note, `Period ${period}: ${verdict}.`, ...bad.map((c) => `${studentOf(c.student).name}. ${c.gaps.map((g) => g.reason).join(' ')}`)].join(' '));
    else if (drill.over) $('#announce').textContent = curl(drillEnding(drill.steps));
  }

  // ───────── The card, laid out like the sign beside a classroom door ─────────

  function drawCard(now: readonly Check[], bad: readonly Check[], target: Check | undefined, options: readonly CoverOption[], results: boolean): void {
    const card = $('#card');
    const key = !results ? '' : drill ? 'drill' : picked ? `${picked.kind}:${picked.id}:${period}` : '';
    const parts = !results ? null : drill ? drillCard(drill) : target ? studentCard(target, bad, options) : picked?.kind === 'staff' ? staffCard(picked.id) : picked?.kind === 'stair' ? stairCard(picked.id as StairId) : picked?.kind === 'room' ? roomCard(picked.id, now) : null;
    card.hidden = parts === null;
    card.className = `card${drill ? ' is-drill' : target && !target.holds ? ' is-broken' : ''}`;
    card.replaceChildren(...(parts ?? []));
    if (card.dataset.key !== key) { card.dataset.key = key; card.scrollTop = 0; if (key && !still) card.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  }

  /** A solid plate with the room number, like the sign beside a classroom door. */
  const sign = (room: string, name: string): HTMLElement =>
    h('div', { class: 'plate' }, h('p', { class: `room${room.length > 4 ? ' long' : ''}` }, room), h('h2', {}, name),
      !drill && h('button', { type: 'button', class: 'link close', click: () => { picked = null; render(); $('#verdict').focus({ preventScroll: true }); } }, 'Close'));

  function studentCard(c: Check, bad: readonly Check[], options: readonly CoverOption[]): HTMLElement[] {
    const s = studentOf(c.student);
    const others = bad.filter((x) => x.student !== c.student);
    const parts = [sign(c.room ? SCHOOL.rooms[c.room]!.label : '?', s.name)];
    if (c.holds) {
      const job = assignments.find((a) => a.student === s.id && a.period === period);
      parts.push(
        h('p', {}, curl(`${s.name} ${s.about}. ${s.plan ? 'The plan works this period.' : 'Someone is with Jordan this period.'}`)),
        h('dl', {}, ...(s.plan ? whyItHolds(today(), s.id, period) : [['Adult', job ? staffOf(job.staff).name : 'Not needed on floor 1'] as [string, string]]).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, curl(v))])),
      );
      if (job) parts.push(h('p', { class: 'row' }, h('button', { type: 'button', class: 'plain', click: () => { assignments = assignments.filter((a) => a !== job); note = ''; render(); $('#card').focus({ preventScroll: true }); } }, `Undo assigning ${staffOf(job.staff).name}`)));
    } else {
      parts.push(
        h('p', {}, curl(`${s.name} ${s.about}. The plan doesn't work this period.`)),
        h('ul', { class: 'reasons' }, ...c.gaps.map((g) => h('li', {}, g.kind === 'not-stated' && h('b', {}, 'Not stated: '), curl(g.reason), '\u00a0', h('span', { class: 'rule' }, g.ruleId)))),
        options.length
          ? h('div', { class: 'helpers' }, h('h3', {}, `Who can help ${s.name}?`), h('ul', {}, ...options.map((o, i) => helperRow(o, c, i === 0))))
          : h('p', { class: 'stuck' }, curl(`Assigning staff can't fix this one.`)),
      );
    }
    if (others.length) parts.push(h('p', { class: 'others' }, 'Also broken: ', ...others.flatMap((x, i) => [i > 0 && ', ', h('button', { type: 'button', class: 'link', click: () => { picked = pickStudent(x.student); render(); $('#card').focus({ preventScroll: true }); } }, studentOf(x.student).name)])));
    return parts;
  }

  function helperRow(o: CoverOption, c: Check, best: boolean): HTMLElement {
    const f = factsFor(SCHOOL, assign(today(), { student: c.student, period, staff: o.staff.id }), studentOf(c.student), period);
    const training = f.needs.find((n) => NEEDS_TRAINING.includes(n));
    const facts = [training && trainedPhrase(training), f.helper!.post!.teaching ? 'teaching this class' : 'free'].filter(Boolean) as string[];
    return h('li', {},
      h('div', {}, h('b', {}, o.staff.name), h('span', { class: 'facts' }, `${capital(facts.join(', '))}.`), o.breaks.length ? h('b', { class: 'warn' }, ` ${list(o.breaks.map((id) => studentOf(id).name))} needs ${o.staff.name} too.`) : null),
      h('button', { type: 'button', class: best ? '' : 'plain', click: () => cover(o, c.student) }, 'Assign', sr(` ${o.staff.name}`)));
  }

  function staffCard(id: string): HTMLElement[] {
    const s = staffOf(id);
    const out = today().staffHere[id] !== true;
    const post = postFor(SCHOOL, today(), s, period);
    const jobs = countingOn(id);
    const trained = (s.training ?? []).map((t) => trainedPhrase(t).replace('trained ', ''));
    return [
      sign(out ? 'Out' : post ? SCHOOL.rooms[post.room]!.label : '?', s.name),
      h('p', {}, `${capital(s.role)}. ${trained.length ? `Trained ${list(trained)}.` : 'No emergency training on file.'}`),
      jobs.length ? h('ul', { class: 'reasons' }, ...jobs.map((j) => h('li', {}, curl(j)))) : h('p', { class: 'reasons' }, 'No plan names this person.'),
      h('p', { class: 'row' }, h('button', { type: 'button', click: () => change(setOut(changes, id, !out), { kind: 'staff', id }) }, out ? `Bring ${s.name} back` : `Send ${s.name} home sick`)),
    ];
  }

  function stairCard(id: StairId): HTMLElement[] {
    const open = !changes.closed.includes(id);
    const users = SCHOOL.students.filter((s) => s.plan?.route?.usual === id).map((s) => s.name);
    return [
      sign(id, `Stairwell ${id}`),
      h('p', {}, `${open ? 'Open' : 'Closed'} today. It's the usual way down for ${list(users)}.`.replace("'", '’')),
      h('p', { class: 'row' }, h('button', { type: 'button', click: () => change(setClosed(changes, id, open), { kind: 'stair', id }) }, open ? `Close Stairwell ${id}` : `Open Stairwell ${id}`)),
    ];
  }

  function roomCard(id: string, now: readonly Check[]): HTMLElement[] {
    const room = SCHOOL.rooms[id]!;
    const here = now.filter((c) => c.room === id).map((c) => studentOf(c.student).name);
    const moved = changes.moves.find((m) => m.period === period && m.to === id);
    const used = new Set([...now.map((c) => c.room), ...SCHOOL.staff.filter((s) => today().staffHere[s.id]).map((s) => postFor(SCHOOL, today(), s, period)?.room), ...changes.moves.filter((m) => m.period === period).map((m) => m.to)]);
    const free = EMPTY[period].filter((r) => !used.has(r));
    const isClass = /^\d+$/.test(id) && !EMPTY[period].includes(id) && !changes.moves.some((m) => m.period === period && m.from === id);
    const parts = [
      sign(room.label, /^\d+$/.test(id) ? `Room ${id}` : capital(room.name)),
      h('p', {}, `Floor ${room.floor}. ${here.length ? `${list(here)} ${here.length === 1 ? 'is' : 'are'} here this period.` : 'No student with a plan is here this period.'}${room.flashingAlarm ? '' : ' It has no flashing alarm.'}`),
    ];
    if (moved) parts.push(h('p', { class: 'row' }, h('button', { type: 'button', click: () => change({ ...changes, moves: changes.moves.filter((m) => m !== moved) }) }, `Move this class back to ${roomName(moved.from)}`)));
    else if (isClass && free.length) parts.push(h('div', { class: 'movers' }, h('h3', {}, 'Move this class to'), h('p', { class: 'row' }, ...free.map((r) => h('button', { type: 'button', click: () => change({ ...changes, moves: [...changes.moves, { period, from: id, to: r }] }, { kind: 'room', id: r }) }, r)))));
    return parts;
  }

  function drillEnding(steps: readonly DrillStep[]): string {
    const left = steps.filter((s) => !s.out).map((s) => studentOf(s.student).name);
    return left.length ? `Everyone is outside except ${list(left)}. The morning check would have flagged ${left.length === 1 ? 'that plan' : 'those plans'} at 7:00.` : 'Everyone is outside. Every plan worked.';
  }

  function drillCard(d: Drill): HTMLElement[] {
    const left = d.steps.filter((s) => !s.out);
    const parts = [
      sign('Drill', `Practice, period ${period}`),
      h('ul', { class: 'roll' }, ...d.steps.map((s) => {
        const state = d.done.get(s.student);
        const where = s.stopsAt === 'room' ? `still in ${roomName(checkDay(SCHOOL, today()).find((c) => c.student === s.student && c.period === period)!.room)}` : `stuck at Stairwell ${s.stopsAt}`;
        return h('li', { class: state === undefined ? 'waiting' : state ? 'out' : 'broken' }, h('b', {}, studentOf(s.student).name), h('span', {}, state === undefined ? 'inside' : state ? `outside${s.adult ? ` with ${staffOf(s.adult).name}` : ''}` : where));
      })),
    ];
    if (d.over) {
      parts.push(h('p', { class: 'ending' }, curl(drillEnding(d.steps))));
      parts.push(h('p', { class: 'row' },
        left.length ? h('button', { type: 'button', click: () => { stopEverything(); picked = pickStudent(left[0]!.student); render(); $('#card').focus({ preventScroll: true }); } }, left.length === 1 ? 'Fix the plan' : 'Fix the plans') : null,
        h('button', { type: 'button', class: left.length ? 'plain' : '', click: () => { stopEverything(); render(); $('#verdict').focus({ preventScroll: true }); } }, 'Back to class')));
    }
    parts.push(h('p', { class: 'fine' }, curl("The animation follows the rules. It doesn't predict a real evacuation.")));
    return parts;
  }

  // ───────── Everything else ─────────

  function drawFind(day: ReturnType<typeof today>): void {
    const group = (label: string, kind: Pick['kind'], items: [string, string][]) => h('optgroup', { label }, ...items.map(([id, name]) => h('option', { value: `${kind}:${id}` }, name)));
    find.replaceChildren(
      h('option', { value: '' }, 'Find a person or place'),
      group('Students with plans', 'student', SCHOOL.students.filter((s) => !day.studentsAway.includes(s.id)).map((s) => [s.id, s.name])),
      group('Staff', 'staff', SCHOOL.staff.filter((s) => s.id !== 'gray' || day.staffHere.gray).map((s) => [s.id, `${s.name}, ${s.role}`])),
      group('Stairwells', 'stair', [['A', 'Stairwell A'], ['B', 'Stairwell B']]),
      group('Rooms', 'room', Object.values(SCHOOL.rooms).filter((r) => !r.id.startsWith('hall')).map((r) => [r.id, capital(r.name)])),
    );
    find.value = picked ? `${picked.kind}:${picked.id}` : '';
  }

  function drawDay(all: readonly Check[]): void {
    const ids = [...new Set(all.map((c) => c.student))];
    const active = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.key : undefined;
    $('#day').replaceChildren(
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Student'), ...PERIODS.map((p) => h('th', { scope: 'col', class: p === period ? 'now' : '' }, sr('Period '), h('b', {}, String(p)), h('span', {}, ` ${BELLS[p].start}`))))),
      h('tbody', {}, ...ids.map((id) => {
        const row = all.filter((c) => c.student === id);
        const up = (c: Check | undefined) => (c?.room ? SCHOOL.rooms[c.room]!.floor === 2 : false);
        return h('tr', { class: picked?.id === id ? 'chosen' : '' }, h('th', { scope: 'row' }, h('b', {}, studentOf(id).name), h('span', {}, ` ${studentOf(id).about}`)),
          ...row.map((c, i) => {
            const full = c.room ? SCHOOL.rooms[c.room]!.label : '?';
            // Phones have room for "Caf.", not "Cafeteria". Screen readers always get the whole word.
            const label = full.length > 6 ? [h('span', { class: 'long' }, full), h('span', { class: 'short', 'aria-hidden': 'true' }, `${full.slice(0, 3)}.`)] : [full];
            const key = `${id}-${c.period}`;
            const step = i > 0 && up(row[i - 1]) !== up(c);
            return h('td', { class: [up(c) ? 'up' : 'down', step ? 'step' : '', c.holds ? '' : 'broken', c.period === period ? 'now' : ''].filter(Boolean).join(' ') },
              h('button', { type: 'button', 'data-key': key, click: () => { goTo(c.period, pickStudent(id)); $(`[data-key="${key}"]`).focus(); } }, h('span', { class: 'stop' }, ...label), sr(`, floor ${up(c) ? 2 : 1}${c.holds ? '' : ', plan broken'}`)));
          }));
      })),
    );
    if (active) document.querySelector<HTMLElement>(`[data-key="${active}"]`)?.focus({ preventScroll: true });
  }

  /** Tells the camera which parts of the stage are covered by text. */
  function layout(): void {
    if (!stage) return;
    const card = $('#card');
    const s = scene();
    const view = s ? 0 : $('#view').offsetHeight;
    if (!wide.matches) { stage.setInsets({ left: 14, right: 14, top: 34, bottom: 14 + (looking() ? $('#nudge').offsetHeight + 16 : view) }); return; }
    const strip = !s || s.results ? $('#strip').offsetHeight : 0;
    stage.setInsets({ left: 44, right: card.hidden ? 44 : card.offsetWidth + 28, top: 58, bottom: strip + view + 26 });
  }

  function hover(p: Pick | null, x: number, y: number): void {
    const tip = $('#tip');
    tip.hidden = !p || drill !== null || (scene() !== null && !looking());
    if (!p) return;
    tip.textContent = curl(describe(p));
    tip.style.transform = `translate(${x + 16}px, ${y + 18}px)`;
  }

  function describe(p: Pick): string {
    return p.kind === 'student' ? `${studentOf(p.id).name} ${studentOf(p.id).about}`
      : p.kind === 'staff' ? `${staffOf(p.id).name}, ${staffOf(p.id).role}`
      : p.kind === 'stair' ? `Stairwell ${p.id}, ${today().stairsOpen[p.id as StairId] ? 'open' : 'closed'}` : capital(roomName(p.id));
  }

  // Point at a line of the example and its sentence lights up, and the other way round.
  const reading = $('#reading');
  const light = (needs: string[]) => {
    reading.classList.toggle('has-focus', needs.length > 0);
    for (const n of reading.querySelectorAll<HTMLElement>('[data-need]')) n.classList.toggle('on', n.dataset.need!.split(' ').some((x) => needs.includes(x)));
  };
  for (const n of reading.querySelectorAll<HTMLElement>('[data-need]')) {
    n.addEventListener('pointerenter', () => light(n.dataset.need!.split(' ')));
    n.addEventListener('pointerleave', () => light([]));
  }

  // One square per need in the held-out plans, found ones first.
  const which = $('#which');
  const howTo = which.textContent;
  for (const row of document.querySelectorAll<HTMLElement>('.squares')) {
    const by = row.dataset.by as 'model' | 'words';
    row.append(...[...firstTry].sort((a, b) => Number(b[by]) - Number(a[by])).map((n) => {
      const square = h('i', { class: n[by] ? '' : 'missed' });
      square.addEventListener('pointerenter', () => { which.textContent = curl(`${n.student}'s ${n.item}: ${n.need}. ${by === 'model' ? 'The model' : 'The keyword search'} ${n[by] ? 'found' : 'missed'} it.`); });
      return square;
    }));
    row.addEventListener('pointerleave', () => { which.textContent = howTo; });
  }

  // Whichever step is at reading height is the one the model acts out.
  const beats = [...document.querySelectorAll<HTMLElement>('[data-beat]')];
  let turning = 0;
  const follow = () => {
    // The invitation has done its job once someone scrolls. On phones the model is below the words, so there it waits for the story.
    $('#nudge').classList.toggle('gone', wide.matches && scrollY > 90);
    const line = innerHeight * (wide.matches ? 0.5 : 0.74);
    const at = beats.filter((b) => b.getBoundingClientRect().top <= line).at(-1) ?? beats[0]!;
    const next = at.dataset.beat as Beat;
    clearTimeout(turning);
    if (next !== beat) turning = window.setTimeout(() => tell(next), still ? 0 : 90);
  };
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', follow);

  render();
  try {
    const { Stage: Model } = await import('../model/stage');
    stage = new Model(SCHOOL, $('#model'), $('#tags'), {
      pick,
      help: (id) => {
        const student = picked?.kind === 'student' ? picked.id : null;
        const option = student && coverOptions(SCHOOL, today(), student, period).find((o) => o.staff.id === id);
        if (student && option) cover(option, student);
      },
      hover,
    }, still);
    stage.hold();
    // The hint would sit on top of the flat map, so it waits for the school to rise.
    $('#nudge').classList.toggle('waiting', !still);
    void uncovered.then(() => { stage?.release(); setTimeout(() => $('#nudge').classList.remove('waiting'), 2300); });
    addEventListener('resize', layout);
    $('#nudge').hidden = false;
    render();
    follow();
  } catch (error) {
    console.warn('The 3D model could not start.', error);
    $('#nomodel').hidden = false;
    $('#view').hidden = true;
  }
}
