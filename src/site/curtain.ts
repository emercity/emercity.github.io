/**
 * How the page opens. The logo builds itself on a plain white sheet: a stair
 * tower rises, three floors slide out of it, a student appears upstairs and an
 * adult steps in below. Then the logo glides to its corner while the sheet
 * narrows into the white column the page already has.
 *
 * Nothing on the page moves or waits for this. It plays on top, and any click,
 * key or scroll ends it. A script in the page's head decides whether it plays,
 * before the first paint.
 */

/** When each thing starts, in milliseconds. */
export const BEATS = { tower: 40, floors: 330, student: 800, adult: 900, name: 1080, open: 1950, over: 2900 };

const SETTLE = 'cubic-bezier(.2, .8, .2, 1)';
const GLIDE = 'cubic-bezier(.62, 0, .16, 1)';
/** The logo's own size, and where the tower and the building end inside it. */
const LOGO = { w: 297.6, h: 100, tower: 14.67, building: 71 };
/** One step along the building's long wall, as it looks in the logo. */
const ALONG = 0.3626;

const pc = (n: number) => `${n.toFixed(3)}%`;
const shift = (x: number, y: number) => `translate(${pc((x / LOGO.w) * 100)}, ${pc((y / LOGO.h) * 100)})`;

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
  const curtain = box('opener'); curtain.setAttribute('aria-hidden', 'true');
  const sheet = box('opener-sheet', curtain), logo = box('opener-logo', curtain), row = box('opener-piece', logo);
  Object.assign(logo.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${big}px`, height: `${tall}px` });

  /** One piece of the logo on its own layer, so moving it costs the browser almost nothing. */
  const piece = (name: string, clip?: string): HTMLElement => {
    const frame = box('opener-piece', row), layer = box('opener-piece', frame), copy = drawing.cloneNode(true) as Element;
    if (clip) frame.style.clipPath = clip;
    for (const g of copy.querySelectorAll('[data-part]')) if (g.getAttribute('data-part') !== name) g.remove();
    copy.querySelector('title')?.remove();
    layer.append(document.importNode(copy, true));
    return layer;
  };
  const past = (x: number) => `inset(-30% -10% -30% ${pc((x / LOGO.w) * 100)})`;
  const tower = piece('tower', 'inset(-30% 0 0 0)');
  const ground = piece('ground', past(LOGO.tower)), adult = piece('adult', past(LOGO.tower));
  const upstairs = piece('upstairs', past(LOGO.tower)), student = piece('student');
  const roof = piece('roof', past(LOGO.tower));
  const emercity = piece('emercity', past(LOGO.building + 8)), schools = piece('schools', past(LOGO.building + 8));

  const moves: Animation[] = [];
  const move = (el: HTMLElement, from: Keyframe, to: Keyframe, delay: number, duration: number, easing = SETTLE) => { const m = el.animate([from, to], { delay, duration, easing, fill: 'both' }); moves.push(m); return m; };
  const rest = { transform: 'none' };

  document.body.append(curtain);
  // One logo at a time: the real one waits, still readable to a screen reader, until this one lands on it.
  home.style.opacity = '0';
  root.classList.remove('curtain');

  move(tower, { transform: shift(0, 104) }, rest, BEATS.tower, 460);
  [ground, upstairs, roof].forEach((floor, i) => move(floor, { transform: shift(-58, -58 * ALONG) }, rest, BEATS.floors + i * 85, 430));
  move(student, { transform: shift(0, 3), opacity: 0 }, { transform: 'none', opacity: 1 }, BEATS.student, 260);
  move(adult, { transform: shift(-24, -24 * ALONG), opacity: 0 }, { transform: 'none', opacity: 1 }, BEATS.adult, 420);
  // The building starts in the middle of the screen, then makes room for its name.
  move(row, { transform: shift((LOGO.w - LOGO.building) / 2, 0) }, rest, BEATS.name, 560, GLIDE);
  move(emercity, { transform: shift(-222, 0) }, rest, BEATS.name + 30, 620);
  move(schools, { transform: shift(-222, 0) }, rest, BEATS.name + 110, 620);

  let ended = false, opened = false;
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'scroll', 'resize'] as const;
  const end = () => { if (ended) return; ended = true; for (const i of inputs) removeEventListener(i, skip); home.style.opacity = ''; curtain.remove(); };
  const open = () => { if (!opened) { opened = true; uncover(); } };
  const skip = () => {
    open();
    home.style.opacity = '';
    curtain.style.pointerEvents = 'none';
    void curtain.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'both' }).finished.then(end, end);
  };
  for (const i of inputs) addEventListener(i, skip, { passive: true });

  // Measured now, when the page underneath has settled.
  await new Promise((r) => setTimeout(r, BEATS.open));
  if (ended || opened) return;
  const to = home.getBoundingClientRect(), panel = document.querySelector('.opening')!.getBoundingClientRect();
  const span = BEATS.over - BEATS.open;
  move(logo, rest, { transform: `translate(${to.left - at.x}px, ${to.top - at.y}px) scale(${to.width / big})` }, 0, span * 0.8, GLIDE);
  move(sheet, rest, { transform: `scale(${Math.min(1, panel.right / width)}, ${Math.min(1, panel.bottom / height)})` }, 0, span * 0.8, GLIDE);
  curtain.style.pointerEvents = 'none';
  open();
  // The sheet is now exactly the white the page already has, so fading it only brings in the words.
  await move(sheet, { opacity: 1 }, { opacity: 0 }, span * 0.74, span * 0.26, 'ease-out').finished;
  end();
}
