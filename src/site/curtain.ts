/**
 * How the page opens. The logo builds itself on a plain white sheet: a stair
 * tower rises, three floors slide out of its wall, a student appears upstairs,
 * an adult steps in below, and the name comes out letter by letter. Then the logo
 * glides to its corner while the sheet draws back into the white column the
 * page already has.
 *
 * It is one movement, not a list of them. The logo is centered on whatever has
 * been built so far, so as it grows to the right it drifts to the left, and
 * nothing slides against anything else.
 *
 * Nothing on the page moves or waits for this. It plays on top, and any click,
 * key or scroll ends it. A script in the page's head decides whether it plays,
 * before the first paint.
 */

/** When each thing starts, in milliseconds. Every step begins before the last one has settled. */
export const BEATS = { tower: 0, floors: 230, student: 720, adult: 800, name: 860, open: 2020, over: 3190 };
const LENGTH = { tower: 700, floor: 700, stagger: 80, person: 460, step: 640, name: 980, letter: 420, glide: 1000, words: 480 };

type Curve = readonly [number, number, number, number];
const SETTLE: Curve = [0.16, 0.84, 0.3, 1];
const UNROLL: Curve = [0.4, 0, 0.2, 1];
const GLIDE: Curve = [0.56, 0, 0.12, 1];
const css = (c: Curve) => `cubic-bezier(${c.join(', ')})`;

/** The same curves the browser uses, for the parts that have to move in step with each other. */
export function along([x1, y1, x2, y2]: Curve, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (at(x1, x2, mid) < x) lo = mid; else hi = mid; }
  return at(y1, y2, lo);
}

/** The logo's own size. The tower, the building and the name each end further to the right. */
const LOGO = { w: 297.6, h: 100, tower: 34.6, building: 71 };
/** Where each floor meets the tower: the front corner of the wall, then the back one. */
const WALL = { x: [14.67, 34.56], ground: [76.5, 69.2], upstairs: [44.5, 37.3], roof: [12.6, 5.4] } as const;
/** One step along the building's long wall, as it looks in the logo. */
const DOWNHILL = 0.3626;

const pc = (n: number) => `${n.toFixed(3)}%`;
const shift = (x: number, y = 0) => `translate(${pc((x / LOGO.w) * 100)}, ${pc((y / LOGO.h) * 100)})`;
const cut = (...points: (readonly [number, number])[]) => `polygon(${points.map(([x, y]) => `${pc((x / LOGO.w) * 100)} ${pc(y)}`).join(', ')})`;

const grown = (t: number, start: number, length: number, curve: Curve) => along(curve, (t - start) / length);
/** How far right the logo reaches at a moment: first the floors slide out, then the name follows. */
export const reach = (t: number): number =>
  LOGO.tower + (LOGO.building - LOGO.tower) * grown(t, BEATS.floors, LENGTH.floor + LENGTH.stagger, SETTLE) + (LOGO.w - LOGO.building) * grown(t, BEATS.name, LENGTH.name, UNROLL);

/** Every letter in a drawing of the name, each in a group of its own so it can move. The i keeps its head. */
function letters(name: HTMLElement): Element[] {
  return [...name.querySelectorAll('[data-part] > g')].flatMap((run) => {
    if (run.querySelector('circle')) return [run];
    return [...run.children].map((shape) => { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); shape.replaceWith(g); g.append(shape); return g; });
  });
}

/** Resolves when the sheet starts to open, or straight away if there is no opening. */
export function raiseCurtain(): Promise<void> {
  const root = document.documentElement;
  if (!root.classList.contains('curtain')) return Promise.resolve();
  return new Promise((uncover) => { void play(root, uncover).catch(() => { root.classList.remove('curtain'); uncover(); }); });
}

async function play(root: HTMLElement, uncover: () => void): Promise<void> {
  const home = document.querySelector<HTMLImageElement>('.opening .logo img')!;
  const answer = await fetch(home.src);
  const drawing = new DOMParser().parseFromString(await answer.text(), 'image/svg+xml').documentElement;
  if (!answer.ok || !drawing.querySelector('[data-part]') || scrollY > 4) throw new Error('No opening this time');

  const width = root.clientWidth, height = innerHeight;
  const big = Math.min(width * 0.8, height * 1.25, 780), tall = (big * LOGO.h) / LOGO.w;
  const at = { x: (width - big) / 2, y: (height - tall) / 2 };

  const box = (name: string, inside?: HTMLElement) => { const el = document.createElement('div'); el.className = name; inside?.append(el); return el; };
  const place = (el: HTMLElement, x: number, y: number, w: number, h: number) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  const curtain = box('opener'); curtain.setAttribute('aria-hidden', 'true');
  // The sheet is two pieces that look like one: the part over the words, and the part that draws back.
  const words = box('opener-sheet', curtain), rest = box('opener-sheet', curtain), logo = box('opener-logo', curtain), row = box('opener-piece', logo);
  place(logo, at.x, at.y, big, tall);
  /** Beside the words on a wide screen, below them on a narrow one. Returns how the sheet draws back. */
  const cover = (): string => {
    const panel = document.querySelector('.opening')!.getBoundingClientRect(), beside = panel.right < width - 1;
    const edge = beside ? panel.right : Math.min(height, panel.bottom);
    place(words, 0, 0, beside ? edge : width, beside ? height : edge);
    // One pixel of overlap, so no seam can show.
    if (beside) place(rest, edge - 1, 0, width - edge + 1, height); else place(rest, 0, edge - 1, width, height - edge + 1);
    return beside ? 'scaleX(0)' : 'scaleY(0)';
  };
  cover();

  /** Some parts of the logo on a layer of their own, so moving them costs the browser almost nothing. */
  const piece = (names: string | string[], clip?: string): HTMLElement => {
    const frame = box('opener-piece', row), layer = box('opener-piece', frame), copy = drawing.cloneNode(true) as Element;
    if (clip) frame.style.clipPath = clip;
    for (const g of copy.querySelectorAll('[data-part]')) if (![names].flat().includes(g.getAttribute('data-part')!)) g.remove();
    copy.querySelector('title')?.remove();
    layer.append(document.importNode(copy, true));
    return layer;
  };
  const [front, back] = WALL.x;
  /** A floor only exists once it is through the wall. */
  const outside = (floor: 'ground' | 'upstairs' | 'roof') => cut([front, 160], [front, WALL[floor][0]], [back, WALL[floor][1]], [back, -40], [330, -40], [330, 160]);
  // The tower comes up out of the ground along its own footprint.
  const tower = piece('tower', cut([-2, -40], [back + 1, -40], [back + 1, 79.3], [front, 86.8], [-2, 80.8]));
  const ground = piece('ground', outside('ground')), adult = piece('adult', outside('ground'));
  const upstairs = piece('upstairs', outside('upstairs')), student = piece('student');
  const roof = piece('roof', outside('roof'));
  const name = piece(['emercity', 'schools']);

  const move = (el: Element, frames: Keyframe[], delay: number, duration: number, easing: string) => el.animate(frames, { delay, duration, easing, fill: 'both' });
  /** Plays a value that is worked out moment by moment. */
  const trace = (el: HTMLElement, start: number, length: number, frame: (t: number) => Keyframe) => move(el, Array.from({ length: 61 }, (_, i) => frame(start + (length * i) / 60)), start, length, 'linear');

  document.body.append(curtain);
  // One logo at a time: the real one waits, still readable to a screen reader, until this one lands on it.
  home.style.opacity = '0';
  root.classList.remove('curtain');

  const still = { transform: 'none' };
  move(tower, [{ transform: shift(0, 90) }, still], BEATS.tower, LENGTH.tower, css(SETTLE));
  [ground, upstairs, roof].forEach((floor, i) => move(floor, [{ transform: shift(-56, -56 * DOWNHILL) }, still], BEATS.floors + i * LENGTH.stagger, LENGTH.floor, css(SETTLE)));
  move(student, [{ opacity: 0 }, { opacity: 1 }], BEATS.student, LENGTH.person, 'ease-out');
  move(adult, [{ transform: shift(-20, -20 * DOWNHILL) }, still], BEATS.adult, LENGTH.step, css(SETTLE));
  move(adult, [{ opacity: 0 }, { opacity: 1 }], BEATS.adult, LENGTH.step * 0.5, 'ease-out');
  // Each letter eases out of the building as the logo grows to where that letter belongs.
  const edge = name.getBoundingClientRect(), moments = Array.from({ length: LENGTH.name / 10 }, (_, i) => BEATS.name + i * 10);
  for (const letter of letters(name)) {
    const x = ((letter.getBoundingClientRect().left - edge.left) / edge.width) * LOGO.w;
    const when = (moments.find((t) => reach(t) >= x) ?? BEATS.name) - 60;
    move(letter, [{ opacity: 0 }, { opacity: 1 }], when, LENGTH.letter * 0.6, 'ease-out');
    move(letter, [{ transform: 'translate(-9px, 0px)' }, { transform: 'translate(0px, 0px)' }], when, LENGTH.letter, css(SETTLE));
  }
  trace(row, 0, BEATS.name + LENGTH.name, (t) => ({ transform: shift((LOGO.w - reach(t)) / 2) }));

  let ended = false, opened = false;
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'scroll', 'resize'] as const;
  const end = () => { if (ended) return; ended = true; for (const i of inputs) removeEventListener(i, skip); home.style.opacity = ''; curtain.remove(); };
  const open = () => { if (!opened) { opened = true; uncover(); } };
  const skip = (e: Event) => {
    // Phones report a resize while loading, and whenever their address bar moves. Neither is somebody asking to skip.
    if (e.type === 'resize' && root.clientWidth === width) return;
    if (e.type === 'scroll' && scrollY < 5) return;
    open();
    home.style.opacity = '';
    curtain.style.pointerEvents = 'none';
    void curtain.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'both' }).finished.then(end, end);
  };
  for (const i of inputs) addEventListener(i, skip, { passive: true });

  await new Promise((r) => setTimeout(r, BEATS.open));
  if (ended || opened) return;
  // Measured again now, because the page underneath has settled.
  const away = cover(), to = home.getBoundingClientRect(), fade = BEATS.over - BEATS.open - LENGTH.words;
  move(logo, [still, { transform: `translate(${to.left - at.x}px, ${to.top - at.y}px) scale(${to.width / big})` }], 0, LENGTH.glide, css(GLIDE));
  move(rest, [still, { transform: away }], 0, LENGTH.glide, css(GLIDE));
  curtain.style.pointerEvents = 'none';
  open();
  // The words come up while the logo is still settling above them.
  await move(words, [{ opacity: 1 }, { opacity: 0 }], fade, LENGTH.words, 'ease-in-out').finished;
  end();
}
