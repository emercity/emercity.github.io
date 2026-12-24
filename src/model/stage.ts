import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DrillStep } from '../rules/drill';
import { postFor } from '../rules/facts';
import type { Check, Day, Period, RoomId, School, StairId } from '../rules/types';
import { CROWD, FLOOR, FLOOR_PICKED, GREEN, HALL, NAVY, RED, STAFF, WHITE } from './colors';
import { makeCrowd, type Classmate } from './crowd';
import {
  along, classSpot, COURTYARD, DOOR, doorOf, EAST, ENTRANCE, fieldSpot, FLIGHTS, NORTH, personSpot, planSpotOutside,
  ROOM_RECTS, SOUTH, STAIR_RECTS, stairPath, STREET, toStairDoor, wayOut, WEST, type Rect, type Spot,
} from './plan';
import { Walker } from './walker';

export type Pick = { kind: 'student' | 'staff' | 'stair' | 'room'; id: string };
export interface World {
  day: Day;
  period: Period;
  checks: readonly Check[];
  picked: Pick | null;
  /** Adults who could help the picked student. */
  helpers: readonly string[];
  /** When set, only these people's names are shown. */
  cast?: readonly string[] | null;
}
export interface Insets { left: number; top: number; right: number; bottom: number }

const LIFT = 33;
const PLAN_GAP = 55;
const WALL = 1.9;
const TAG_ROW = 25;
const NUDGES = [[0, 0], [8, 0], [-8, 0], [0, 8], [16, 0], [-16, 0], [0, 16], [26, 0], [-26, 0], [0, 26], [0, 36]] as const;

const damp = (from: number, to: number, rate: number, dt: number): number => to + (from - to) * Math.exp(-rate * dt);
const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * k * (k * (k * 6 - 15) + 10); };

interface Actor {
  id: string;
  kind: 'student' | 'staff';
  walker: Walker;
  body: THREE.Group;
  paint: THREE.MeshLambertMaterial;
  ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  tag: HTMLElement;
  size: number;
  home: string;
  /** The tag's measured width, for the look it was measured in, and how far it has moved up. */
  look: string;
  wide: number;
  lift: number;
  slide: number;
}

export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -400, 600);
  private readonly upper = new THREE.Group();
  private readonly lower = new THREE.Group();
  private readonly routes = new THREE.Group();
  private readonly tether: THREE.Mesh;
  private readonly actors = new Map<string, Actor>();
  private readonly crowd: { who: Classmate; walker: Walker; key: string }[];
  private readonly crowdMesh: THREE.InstancedMesh;
  private readonly floors = new Map<RoomId, { base: THREE.MeshLambertMaterial; label: THREE.MeshBasicMaterial; heat: number }>();
  private readonly stairs = new Map<StairId, { steps: THREE.InstancedMesh; paint: THREE.MeshLambertMaterial; bars: THREE.Group; shut: number; hit: THREE.Mesh }>();
  private readonly targets: THREE.Object3D[] = [];
  private readonly ray = new THREE.Raycaster();
  private readonly arrows: THREE.InstancedMesh;
  private arrowLines: { points: Spot[]; cut: number[]; total: number }[] = [];
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.75);
  private readonly clock = new THREE.Clock();
  private world: World | null = null;
  private insets: Insets = { left: 0, top: 0, right: 0, bottom: 0 };
  private drilling = false;
  private building = 0;
  private wantBuilding = 0;
  private intro: number;
  private turn = 0;
  private tip = 0;
  private wantTurn = 0;
  private wantTip = 0;
  private near = 0;
  private readonly look = new THREE.Vector2();
  private readonly middle = new THREE.Vector2();
  private scale = 0;
  private yard = 0;
  private time = 0;
  private partner = '';
  private settling = 1.5;
  private hovered: Pick | null = null;
  private visible = true;
  private frame = 0;
  private held = false;

  constructor(
    private readonly school: School,
    private readonly host: HTMLElement,
    private readonly tags: HTMLElement,
    private readonly on: { pick: (p: Pick | null) => void; help: (staff: string) => void; hover: (p: Pick | null, x: number, y: number) => void },
    private readonly still: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    host.append(this.renderer.domElement);
    this.intro = still ? 1 : 0;
    this.building = still ? 1 : 0;
    this.wantBuilding = 1;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xa9bccf, 2.05));
    const sun = this.sun;
    // Aimed so floor 2's shadow lands behind floor 2 as you see it, not across floor 1.
    sun.position.set(36, 57, 64);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 260 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    this.scene.add(sun, this.lower, this.upper, this.routes);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ color: 0x0c2038, opacity: 0.2 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.95;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.buildFloor(0, this.lower);
    this.buildFloor(1, this.upper);
    this.buildYard();
    for (const id of ['A', 'B'] as StairId[]) this.buildStairs(id);

    const chevron = new THREE.Shape([[-0.95, -0.7], [0, 0.2], [0.95, -0.7], [0.95, 0.15], [0, 1.05], [-0.95, 0.15]].map(([x, y]) => new THREE.Vector2(x!, y!)));
    this.arrows = new THREE.InstancedMesh(new THREE.ShapeGeometry(chevron).rotateX(-Math.PI / 2).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: GREEN }), 260);
    this.arrows.frustumCulled = false;
    this.scene.add(this.arrows);

    const pawn = pawnShape();
    this.crowd = makeCrowd().map((who) => ({ who, walker: new Walker(), key: '' }));
    this.crowdMesh = new THREE.InstancedMesh(pawn, new THREE.MeshLambertMaterial({ color: CROWD }), this.crowd.length);
    this.crowdMesh.castShadow = true;
    this.crowdMesh.frustumCulled = false;
    this.scene.add(this.crowdMesh);

    for (const s of school.students) this.addActor(s.id, s.name, 'student', pawn);
    for (const s of school.staff) this.addActor(s.id, s.name, 'staff', staffShape());
    this.tether = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.28), new THREE.MeshBasicMaterial({ color: NAVY }));
    this.tether.visible = false;
    this.scene.add(this.tether);

    this.listen();
    new ResizeObserver(() => this.resize()).observe(host);
    new IntersectionObserver(([e]) => { this.visible = e!.isIntersecting; if (this.visible) this.wake(); }).observe(host);
    document.addEventListener('visibilitychange', () => this.wake());
    this.resize();
    this.wake();
  }

  // ───────── Building the school ─────────

  private buildFloor(f: 0 | 1, group: THREE.Group): void {
    const outline = new THREE.Shape();
    const gym = ROOM_RECTS.gym!;
    outline.moveTo(-0.4, 40.4).lineTo(60.4, 40.4);
    if (f === 0) outline.lineTo(60.4, gym.z0 - 0.4).lineTo(gym.x0 - 0.4, gym.z0 - 0.4).lineTo(gym.x0 - 0.4, -0.4);
    else outline.lineTo(60.4, -0.4);
    outline.lineTo(-0.4, -0.4).closePath();
    const hole = new THREE.Path();
    const c = COURTYARD;
    hole.moveTo(c.x0, c.z0).lineTo(c.x0, c.z1).lineTo(c.x1, c.z1).lineTo(c.x1, c.z0).closePath();
    outline.holes.push(hole);
    const slab = new THREE.Mesh(
      new THREE.ExtrudeGeometry(outline, { depth: 0.9, bevelEnabled: false }).rotateX(Math.PI / 2).translate(-30, 0, -20),
      [new THREE.MeshLambertMaterial({ color: HALL }), new THREE.MeshLambertMaterial({ color: NAVY })],
    );
    slab.receiveShadow = true;
    slab.castShadow = true;
    group.add(slab);

    const walls: [number, number, number, number, number][] = [];
    const add = (x0: number, z0: number, x1: number, z1: number, thick: number, gap?: [number, number]) => {
      if (!gap) { walls.push([x0, z0, x1, z1, thick]); return; }
      if (x0 === x1) walls.push([x0, z0, x1, gap[0], thick], [x0, gap[1], x1, z1, thick]);
      else walls.push([x0, z0, gap[0], z1, thick], [gap[1], z0, x1, z1, thick]);
    };
    const sides = new Set<string>();
    const furniture: THREE.Matrix4[] = [];
    for (const [id, r] of Object.entries(ROOM_RECTS)) {
      if (r.f !== f) continue;
      this.buildRoom(id, r, group, furniture);
      const d = doorOf(id);
      add(r.x0, d.wall, r.x1, d.wall, 0.4, [d.x - DOOR / 2, d.x + DOOR / 2]);
      for (const x of [r.x0, r.x1]) if (x > 0 && x < 60 && !sides.has(`${x},${d.wall}`)) { sides.add(`${x},${d.wall}`); add(x, Math.min(r.z0, d.wall), x, Math.max(r.z1, d.wall), 0.4); }
    }
    const T = 0.8;
    if (f === 0) {
      add(0, 0, gym.x0, 0, T); add(gym.x0, gym.z0, gym.x0, 0, T); add(gym.x0, gym.z0, 60, gym.z0, T); add(60, gym.z0, 60, 0, T);
      add(0, 40, 60, 40, T, [ENTRANCE.x0 + 1.6, ENTRANCE.x1 - 1.6]);
      add(0, 0, 0, 40, T, [18.6, 21.4]); add(60, 0, 60, 40, T, [18.6, 21.4]);
    } else { add(0, 0, 60, 0, T); add(0, 40, 60, 40, T); add(0, 0, 0, 40, T); add(60, 0, 60, 40, T); }
    for (const s of Object.values(STAIR_RECTS)) {
      const mouth = s.x0 === 0 ? s.x1 : s.x0;
      add(s.x0, s.z0, s.x1, s.z0, 0.4); add(s.x0, s.z1, s.x1, s.z1, 0.4); add(mouth, s.z0, mouth, s.z1, 0.4, [18.4, 21.6]);
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    const body = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ color: WHITE }), walls.length);
    const cap = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ color: NAVY }), walls.length);
    const m = new THREE.Matrix4();
    walls.forEach(([x0, z0, x1, z1, t], i) => {
      const w = Math.abs(x1 - x0) + t;
      const d = Math.abs(z1 - z0) + t;
      const [x, z] = [(x0 + x1) / 2 - 30, (z0 + z1) / 2 - 20];
      body.setMatrixAt(i, m.makeScale(w, WALL, d).setPosition(x, WALL / 2, z));
      // Cut walls are filled in solid, as on the evacuation map. From straight above, the model is the map.
      cap.setMatrixAt(i, m.makeScale(w, 0.14, d).setPosition(x, WALL + 0.07, z));
    });
    const desks = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ color: WHITE }), furniture.length);
    furniture.forEach((at, i) => desks.setMatrixAt(i, at));
    for (const solid of [body, desks]) { solid.castShadow = true; solid.receiveShadow = true; }
    group.add(body, cap, desks);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: WHITE }));
    rail.castShadow = true;
    for (const [x, z, w, d] of [[30, 15, 32, 0.2], [30, 25, 32, 0.2], [14, 20, 0.2, 10], [46, 20, 0.2, 10]] as const) {
      const r = rail.clone();
      r.scale.set(w, 0.9, d);
      r.position.set(x - 30, 0.45, z - 20);
      group.add(r);
    }
  }

  private buildRoom(id: RoomId, r: Rect & { f: number }, group: THREE.Group, furniture: THREE.Matrix4[]): void {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const base = new THREE.MeshLambertMaterial({ color: FLOOR });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), base);
    floor.position.set((r.x0 + r.x1) / 2 - 30, 0.03, (r.z0 + r.z1) / 2 - 20);
    floor.receiveShadow = true;
    floor.userData.pick = { kind: 'room', id } satisfies Pick;
    this.targets.push(floor);
    const label = new THREE.MeshBasicMaterial({ map: roomPaint(this.school.rooms[id]!.label, w, d, id), color: NAVY, transparent: true, opacity: 0.62 });
    const paint = new THREE.Mesh(floor.geometry, label);
    paint.position.copy(floor.position).setY(0.06);
    group.add(floor, paint);
    this.floors.set(id, { base, label, heat: 0 });

    const block = (x: number, z: number, bw: number, h: number, bd: number) => { furniture.push(new THREE.Matrix4().makeScale(bw, h, bd).setPosition(x - 30, h / 2, z - 20)); };
    if (id === 'library') block((r.x0 + r.x1) / 2, r.z0 + 0.9, w - 1.6, 1.8, 0.7);
    else if (id === 'cafeteria') for (let i = 0; i < 3; i++) block((r.x0 + r.x1) / 2, r.z0 + 0.8 + i * 2.5, w - 3, 0.8, 0.8);
    else if (id === 'clinic') block(r.x0 + 1.9, r.z0 + 3.4, 1.8, 0.9, 3.8);
    else if (id === 'office') block((r.x0 + r.x1) / 2, r.z0 + 2.6, w - 3.5, 1.2, 1);
    else if (id !== 'gym') for (let i = 0; i < 7; i++) { const s = classSpot(id, i); block(s.x, s.z - 0.85, 1.5, 0.7, 0.6); }
  }

  private buildYard(): void {
    const c = COURTYARD;
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(c.x1 - c.x0, 0.3, c.z1 - c.z0), new THREE.MeshLambertMaterial({ color: 0xe6eef6 }));
    lawn.position.set(0, -0.6, 0);
    lawn.receiveShadow = true;
    this.lower.add(lawn);
    // Trees as a model maker would do them: a pin and a ball.
    const leaf = new THREE.MeshLambertMaterial({ color: WHITE });
    const trunk = new THREE.MeshLambertMaterial({ color: NAVY });
    const tree = (x: number, z: number, r: number) => {
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), leaf);
      ball.position.set(x - 30, r * 1.9, z - 20);
      ball.castShadow = true;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, r * 2), trunk);
      pin.position.set(x - 30, r * 0.6, z - 20);
      this.lower.add(ball, pin);
    };
    for (const [x, z, r] of [[19, 19, 1.7], [24.5, 21.6, 1.3], [37, 18.6, 1.4], [41.5, 21.4, 1.8], [4, 45, 1.5], [54, 44.6, 1.7], [58.5, 46.4, 1.2]] as const) tree(x, z, r);
  }

  private buildStairs(id: StairId): void {
    const r = STAIR_RECTS[id];
    const paint = new THREE.MeshLambertMaterial({ color: WHITE, transparent: true });
    const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), paint, FLIGHTS * 9 + FLIGHTS);
    steps.castShadow = true;
    steps.receiveShadow = true;
    steps.frustumCulled = false;
    const bars = new THREE.Group();
    for (const f of [0, 1]) for (const a of [0.42, -0.42]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 5.2), new THREE.MeshLambertMaterial({ color: NAVY }));
      plank.rotation.x = a;
      plank.userData.f = f;
      plank.position.x = (id === 'A' ? r.x1 + 0.3 : r.x0 - 0.3) - 30;
      bars.add(plank);
    }
    bars.visible = false;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, 1, r.z1 - r.z0), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.pick = { kind: 'stair', id } satisfies Pick;
    this.targets.push(hit);
    this.scene.add(steps, bars, hit);
    this.stairs.set(id, { steps, paint, bars, shut: 0, hit });
  }

  private addActor(id: string, name: string, kind: 'student' | 'staff', shape: THREE.BufferGeometry): void {
    const paint = new THREE.MeshLambertMaterial({ color: kind === 'student' ? NAVY : STAFF });
    const body = new THREE.Group();
    const mesh = new THREE.Mesh(shape, paint);
    mesh.castShadow = true;
    body.add(mesh);
    const dark = new THREE.MeshLambertMaterial({ color: 0x0f2338 });
    if (id === 'maya') {
      for (const x of [-0.56, 0.56]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.07, 8, 24), dark);
        wheel.rotation.y = Math.PI / 2;
        wheel.position.set(x, 0.56, -0.1);
        body.add(wheel);
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1.05), dark);
      seat.position.set(0, 0.55, 0.3);
      body.add(seat);
    }
    if (id === 'nico' || id === 'dev') {
      const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5), dark);
      cane.position.set(0.62, 0.72, 0.45);
      cane.rotation.x = id === 'dev' ? -0.7 : -0.15;
      body.add(cane);
    }
    if (id === 'jordan') for (const x of [-0.68, 0.68]) {
      const crutch = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.7), dark);
      crutch.position.set(x, 0.85, 0.15);
      crutch.rotation.z = x > 0 ? 0.12 : -0.12;
      body.add(crutch);
    }
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 3.2), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 1.4;
    hit.userData.pick = { kind, id } satisfies Pick;
    this.targets.push(hit);
    body.add(hit);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: NAVY, transparent: true, depthWrite: false }));
    ring.visible = false;
    this.scene.add(body, ring);
    const tag = document.createElement('button');
    tag.type = 'button';
    tag.tabIndex = -1;
    tag.className = `tag ${kind}`;
    tag.textContent = name;
    tag.addEventListener('click', () => (tag.classList.contains('can-help') ? this.on.help(id) : this.on.pick({ kind, id })));
    this.tags.append(tag);
    this.actors.set(id, { id, kind, walker: new Walker(), body, paint, ring, tag, size: 0, home: '', look: '', wide: 0, lift: 0, slide: 0 });
  }

  // ───────── Following the day ─────────

  setInsets(i: Insets): void { this.insets = i; }
  setBuilding(on: boolean): void { this.wantBuilding = on ? 1 : 0; this.wantTurn = 0; this.wantTip = 0; if (this.still) this.building = this.wantBuilding; }
  get isBuilding(): boolean { return this.wantBuilding === 1; }

  private get open(): StairId[] { return (['A', 'B'] as StairId[]).filter((s) => this.world?.day.stairsOpen[s] === true); }

  /** Who belongs where right now, according to schedules, moves and today's assignments. */
  private seating(w: World): Map<string, { room: RoomId; spot: Spot }> {
    const rooms = new Map<RoomId, string[]>();
    const sit = (room: RoomId, id: string) => rooms.set(room, [...(rooms.get(room) ?? []), id]);
    for (const c of w.checks) if (c.room) sit(c.room, c.student);
    for (const s of this.school.staff) {
      if (w.day.staffHere[s.id] !== true) continue;
      const job = w.day.assignments.find((a) => a.staff === s.id && a.period === w.period);
      const room = (job && w.checks.find((c) => c.student === job.student)?.room) ?? postFor(this.school, w.day, s, w.period)?.room;
      if (room) sit(room, s.id);
    }
    const out = new Map<string, { room: RoomId; spot: Spot }>();
    for (const [room, ids] of rooms) ids.forEach((id, i) => out.set(id, { room, spot: personSpot(room, i) }));
    return out;
  }

  update(w: World): void {
    const first = !this.world;
    this.world = w;
    if (!this.drilling) this.settle(first);
    this.layRoutes();
    this.settling = 1.5;
    this.wake();
  }

  private settle(first = false): void {
    const w = this.world!;
    const seats = this.seating(w);
    for (const a of this.actors.values()) {
      const seat = seats.get(a.id);
      const key = seat ? `${seat.room}/${seat.spot.x}/${seat.spot.z}` : 'away';
      if (key === a.home) continue;
      a.home = key;
      if (first) { if (seat) a.walker.put(seat.spot, seat.room); continue; }
      const how = { seconds: 1.7 + Math.random() * 0.4 };
      if (seat) a.walker.goTo(seat.room, seat.spot, this.open, how);
      else a.walker.leave(STREET, this.open, { seconds: 2.6 });
      if (this.still) a.walker.finish();
    }
    for (const c of this.crowd) {
      const s = c.who.seat[w.period];
      const moved = w.day.moves.find((m) => m.period === w.period && m.from === s.room);
      const room = moved ? moved.to : s.room;
      const key = `${room}/${s.index}`;
      if (key === c.key) continue;
      c.key = key;
      if (first) { c.walker.put(classSpot(room, s.index), room); continue; }
      c.walker.goTo(room, classSpot(room, s.index), this.open, { seconds: 1.5 + c.who.sway * 1.1, wait: c.who.sway * 0.25 });
      if (this.still) c.walker.finish();
    }
  }

  // ───────── The drill ─────────

  startDrill(steps: readonly DrillStep[], report: (student: string, out: boolean) => void, done: () => void, pace = 1): void {
    const w = this.world!;
    this.drilling = true;
    const open = this.open;
    const speed = 15 * pace;
    let waiting = 0;
    const finish = () => { waiting -= 1; if (waiting === 0) setTimeout(() => this.drilling && done(), this.still ? 0 : 500); };
    const busy = new Set<string>();
    steps.forEach((step, i) => {
      const student = this.actors.get(step.student)!.walker;
      waiting += 1;
      const outside = planSpotOutside(i);
      if (!step.out) {
        const stop = () => { report(step.student, false); finish(); };
        if (step.stopsAt === 'room') student.along([{ ...student.at }, { ...student.at, x: student.at.x + 0.01 }], { seconds: 3 }, stop);
        else student.along(toStairDoor({ spot: student.at, room: student.room }, step.stopsAt), { speed: 9 * pace, wait: 0.6 }, stop);
        return;
      }
      const go = (wait: number) => student.leave(outside, open, { speed: step.adult ? 12 * pace : speed, wait }, step.stair, () => { report(step.student, true); finish(); });
      if (!step.adult) { go(0.5 + i * 0.12); return; }
      busy.add(step.adult);
      const adult = this.actors.get(step.adult)!.walker;
      const beside = { ...outside, x: outside.x + 2, z: outside.z - 0.6 };
      const away = () => { go(0.15); waiting += 1; adult.leave(beside, open, { speed: 12 * pace, wait: 0.3 }, step.stair, finish); };
      if (adult.room === student.room) away();
      else adult.goTo(student.room!, { ...student.at, x: student.at.x + 1.6 }, open, { speed: 17 * pace }, away);
    });
    let line = 0;
    for (const a of this.actors.values()) if (a.kind === 'staff' && !busy.has(a.id) && w.day.staffHere[a.id] === true) {
      waiting += 1;
      a.walker.leave(fieldSpot(96 + line++ * 2), open, { speed, wait: 1.2 + line * 0.15 }, null, finish);
    }
    this.crowd.forEach((c, i) => {
      waiting += 1;
      c.walker.leave(fieldSpot(i), open, { speed: speed * (0.85 + c.who.sway * 0.4), wait: 0.4 + c.who.sway * 1.8 }, null, finish);
    });
    if (this.still) for (let n = 0; n < 4; n++) for (const x of [...this.actors.values(), ...this.crowd]) x.walker.finish();
    this.layRoutes();
    this.wake();
  }

  endDrill(): void {
    if (!this.drilling) return;
    this.drilling = false;
    for (const a of this.actors.values()) a.home = '';
    for (const c of this.crowd) c.key = '';
    this.settle();
    this.layRoutes();
  }

  // ───────── Ways out, painted on the floor ─────────

  private layRoutes(): void {
    const w = this.world!;
    const lines: Spot[][] = [];
    const flat = (points: readonly (readonly [number, number])[], f: number): Spot[] => points.map(([x, z]) => ({ x, z, f }));
    const open = this.open;
    for (const id of open) {
      const x = id === 'A' ? WEST : EAST;
      const far = open.length === 1 ? (id === 'A' ? EAST : WEST) : 30;
      const mouth: [number, number] = [id === 'A' ? 9 : 51, 20];
      lines.push(flat([...along([far, NORTH], [x, 20]), mouth], 1), flat([...along([far, SOUTH], [x, 20]), mouth], 1));
      lines.push(flat([...along([30, NORTH], [x, 20]), [id === 'A' ? -2.5 : 62.5, 20]], 0));
    }
    lines.push(flat([[2, SOUTH], [28, SOUTH], [28, 43]], 0), flat([[58, SOUTH], [28, SOUTH]], 0));
    this.arrowLines = lines.map((points) => {
      const cut = [0];
      for (let i = 1; i < points.length; i++) cut.push(cut[i - 1]! + this.world3(points[i - 1]!).distanceTo(this.world3(points[i]!)));
      return { points, cut, total: cut.at(-1)! };
    });

    for (const child of [...this.routes.children]) { this.routes.remove(child); (child as THREE.Mesh).geometry.dispose(); }
    const picked = w.picked?.kind === 'student' ? w.checks.find((c) => c.student === w.picked!.id) : undefined;
    if (!picked?.holds || this.drilling || !picked.room) return;
    const student = this.school.students.find((s) => s.id === picked.student)!;
    const seat = this.seating(w).get(student.id)!;
    const usual = student.plan?.route?.usual;
    const path = wayOut({ spot: seat.spot, room: seat.room }, { x: 28, z: 45, f: 0 }, open, usual && open.includes(usual) && seat.spot.f === 1 ? usual : null);
    // The way out ends just past the door. Where people gather is a drill's business.
    const door = path.findIndex((p) => p.x < 0 || p.x > 60 || p.z > 40.5);
    if (door >= 0) path.length = door + 1;
    const paint = new THREE.MeshBasicMaterial({ color: GREEN });
    for (let i = 1; i < path.length; i++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 1), paint);
      strip.userData.ends = [path[i - 1], path[i]];
      this.routes.add(strip);
    }
  }

  private world3(s: Spot, lift = 0): THREE.Vector3 {
    return new THREE.Vector3(s.x - 30, s.f * LIFT * this.building + lift, s.z - 20 - s.f * PLAN_GAP * (1 - this.building));
  }

  // ───────── Pointer ─────────

  private listen(): void {
    const el = this.renderer.domElement;
    let down: { x: number; y: number; turn: number; tip: number; moved: boolean } | null = null;
    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, turn: this.wantTurn, tip: this.wantTip, moved: false }; });
    addEventListener('pointermove', (e) => {
      if (down) {
        const [dx, dy] = [e.clientX - down.x, e.clientY - down.y];
        if (Math.hypot(dx, dy) > 6) down.moved = true;
        if (down.moved && this.wantBuilding) {
          // Any further round and floor 2 hides floor 1.
          this.wantTurn = Math.max(-1, Math.min(0.28, down.turn - dx * 0.0035));
          if (e.pointerType === 'mouse') this.wantTip = Math.max(-0.2, Math.min(0.5, down.tip + dy * 0.004));
          this.wake();
        }
        return;
      }
      if (e.target !== el) { if (this.hovered) { this.hovered = null; this.on.hover(null, 0, 0); } return; }
      const hit = this.hitAt(e);
      if (hit?.id !== this.hovered?.id || hit?.kind !== this.hovered?.kind) this.hovered = hit;
      el.style.cursor = hit ? 'pointer' : 'grab';
      const box = this.host.getBoundingClientRect();
      this.on.hover(hit, e.clientX - box.left, e.clientY - box.top);
    });
    addEventListener('pointerup', (e) => {
      if (down && !down.moved && e.target === el) this.on.pick(this.hitAt(e));
      down = null;
    });
    addEventListener('pointercancel', () => { down = null; });
  }

  private hitAt(e: PointerEvent): Pick | null {
    const box = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), this.camera);
    const hits = this.ray.intersectObjects(this.targets, false).map((h) => ({ pick: h.object.userData.pick as Pick, object: h.object })).filter((h) => h.object.parent?.visible !== false);
    return (hits.find((h) => h.pick.kind === 'student' || h.pick.kind === 'staff') ?? hits.find((h) => h.pick.kind === 'stair') ?? hits[0])?.pick ?? null;
  }

  // ───────── Drawing ─────────

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.scale = 0;
    this.wake();
  }

  /** Draws once, unseen, so the slow first frame is over before anyone is looking. Then waits. */
  hold(): void { this.held = true; }
  release(): void { this.held = false; this.wake(); }

  private wake(): void {
    if (!this.frame && this.visible && !document.hidden) { this.clock.getDelta(); this.frame = requestAnimationFrame(() => this.tick()); }
  }

  private tick(): void {
    this.frame = 0;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    if (this.intro < 1 && !this.held) this.intro = Math.min(1, this.intro + dt / 3.1);
    const rise = this.intro < 1 ? smooth((this.intro - 0.22) / 0.5) : null;
    this.building = rise !== null && this.wantBuilding ? rise : this.still ? this.wantBuilding : damp(this.building, this.wantBuilding, 3.4, dt);
    if (Math.abs(this.building - this.wantBuilding) < 0.0005) this.building = this.wantBuilding;

    this.placeBuilding(dt);
    this.placePeople(dt);
    this.placeArrows();
    this.aim(dt);
    this.placeTags();
    // Shadows are the slow part, so redraw them only when something in the school moved.
    const busy = this.intro < 1 || this.building !== this.wantBuilding || this.crowd.some((c) => c.walker.moving) || [...this.actors.values()].some((a) => a.walker.moving);
    this.settling = busy ? 0.6 : Math.max(0, this.settling - dt);
    this.renderer.shadowMap.needsUpdate = busy || this.settling > 0;
    this.renderer.render(this.scene, this.camera);
    if (this.visible && !document.hidden && !this.held) this.frame = requestAnimationFrame(() => this.tick());
  }

  private placeBuilding(dt: number): void {
    const b = this.building;
    this.sun.shadow.intensity = 0.3 + 0.4 * b;
    this.upper.position.set(0, LIFT * b, -PLAN_GAP * (1 - b));
    const m = new THREE.Matrix4();
    for (const [id, s] of this.stairs) {
      const r = STAIR_RECTS[id];
      const path = stairPath(id).slice(1);
      let n = 0;
      for (let i = 1; i < path.length; i++) {
        const [p, q] = [path[i - 1]!, path[i]!];
        if (p.f === q.f) continue;
        for (let k = 0; k < 9; k++) {
          const t = (k + 0.5) / 9;
          const at = this.world3({ x: p.x, z: p.z + (q.z - p.z) * t, f: p.f + (q.f - p.f) * t });
          s.steps.setMatrixAt(n++, m.makeScale(4.2, 0.34, 0.95).setPosition(at.x, at.y - 0.2, at.z));
        }
        const land = this.world3({ x: (r.x0 + r.x1) / 2, z: q.z > 20 ? r.z1 - 0.8 : r.z0 + 0.8, f: q.f });
        s.steps.setMatrixAt(n++, m.makeScale(9, 0.34, 1.5).setPosition(land.x, land.y - 0.2, land.z));
      }
      s.steps.count = n;
      s.steps.instanceMatrix.needsUpdate = true;
      const shut = this.world?.day.stairsOpen[id] === true ? 0 : 1;
      s.shut = this.still ? shut : damp(s.shut, shut, 6, dt);
      s.paint.opacity = 1 - s.shut * 0.72;
      s.paint.depthWrite = s.shut < 0.5;
      s.steps.castShadow = s.shut < 0.5;
      s.bars.visible = s.shut > 0.02;
      for (const plank of s.bars.children) {
        const at = this.world3({ x: 0, z: 20, f: plank.userData.f as number });
        plank.position.y = at.y + 1.9 + (1 - s.shut) * 16;
        plank.position.z = at.z;
      }
      s.hit.scale.y = Math.max(3, LIFT * b);
      s.hit.position.copy(this.world3({ x: (r.x0 + r.x1) / 2, z: 20, f: 0 })).setY(Math.max(1.5, (LIFT * b) / 2));
    }

    const red = new Set(this.world?.checks.filter((c) => !c.holds).map((c) => c.room));
    for (const [id, f] of this.floors) {
      f.heat = this.still ? Number(red.has(id)) : damp(f.heat, red.has(id) ? 1 : 0, 7, dt);
      const hover = this.hovered?.kind === 'room' && this.hovered.id === id;
      const picked = this.world?.picked?.kind === 'room' && this.world.picked.id === id;
      f.base.color.set(hover || picked ? FLOOR_PICKED : FLOOR).lerp(new THREE.Color(RED), f.heat);
      f.label.color.set(NAVY).lerp(new THREE.Color(WHITE), f.heat);
      f.label.opacity = 0.62 + f.heat * 0.38;
    }
    for (const strip of this.routes.children) {
      const [p, q] = strip.userData.ends as [Spot, Spot];
      const [a, c] = [this.world3(p, 0.16), this.world3(q, 0.16)];
      strip.position.copy(a).add(c).multiplyScalar(0.5);
      strip.scale.z = a.distanceTo(c) + 0.6;
      if (a.distanceToSquared(c) > 0.0001) strip.lookAt(c);
    }
  }

  private placePeople(dt: number): void {
    const w = this.world;
    const appear = (k: number) => (this.intro < 1 ? smooth((this.intro - 0.62 - k * 0.2) / 0.16) : 1);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    this.crowd.forEach((c, i) => {
      c.walker.step(dt);
      const loose = c.walker.moving ? 0.55 : 0.12;
      const at = this.world3({ x: c.walker.at.x + c.who.dx * loose, z: c.walker.at.z + c.who.dz * loose, f: c.walker.at.f }, 0.05);
      if (c.walker.moving) at.y += Math.abs(Math.sin(this.time * 11 + c.who.sway * 9)) * 0.22;
      const size = 0.92 * appear(c.who.sway);
      this.crowdMesh.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, c.walker.heading), new THREE.Vector3(size, size, size)));
    });
    this.crowdMesh.instanceMatrix.needsUpdate = true;

    let n = 0;
    for (const a of this.actors.values()) {
      a.walker.step(dt);
      const here = a.home !== 'away' || a.walker.moving;
      const check = a.kind === 'student' ? w?.checks.find((c) => c.student === a.id) : undefined;
      const bad = check ? !check.holds : false;
      const chosen = w?.picked?.id === a.id;
      const can = !this.drilling && (w?.helpers.includes(a.id) ?? false);
      const want = here ? (chosen || bad ? 1.75 : can ? 1.6 : 1.42) : 0;
      a.size = this.still ? want : damp(a.size, want * appear((n++ % 10) / 10), 9, dt);
      const at = this.world3(a.walker.at, 0.05);
      if (a.walker.moving && a.id !== 'maya') at.y += Math.abs(Math.sin(this.time * 11 + n)) * 0.24;
      a.body.position.copy(at);
      a.body.scale.setScalar(Math.max(0.001, a.size));
      a.body.visible = a.size > 0.02;
      const face = a.walker.moving ? a.walker.heading : 0;
      a.body.rotation.y += Math.atan2(Math.sin(face - a.body.rotation.y), Math.cos(face - a.body.rotation.y)) * Math.min(1, dt * 10);
      a.paint.color.set(bad ? RED : a.kind === 'student' ? NAVY : STAFF);
      a.ring.visible = a.body.visible && (chosen || bad || can);
      if (a.ring.visible) {
        const beat = this.still ? 0.3 : (this.time * 0.75 + n * 0.13) % 1;
        const pulse = bad || can;
        a.ring.position.copy(at).setY(at.y + 0.12);
        a.ring.scale.setScalar(pulse ? 0.9 + beat * 1.3 : 1.15);
        a.ring.material.opacity = pulse ? 1 - beat : 1;
        // Room 204's floor is already red, so the pulse on it is white.
        a.ring.material.color.set(bad ? (a.walker.room && this.floors.has(a.walker.room) ? WHITE : RED) : NAVY);
      }
    }

    // A line from the picked student to the adult the plan is counting on.
    const student = w?.picked?.kind === 'student' && !this.drilling ? this.actors.get(w.picked.id) : undefined;
    const check = student && w!.checks.find((c) => c.student === student.id);
    const plan = student && this.school.students.find((s) => s.id === student.id)!.plan;
    const named = plan && plan.adult && plan.adult !== 'not-needed' ? plan.adult.byPeriod[w!.period] : undefined;
    const job = student && w!.day.assignments.find((x) => x.student === student.id && x.period === w!.period)?.staff;
    const adult = check?.holds ? this.actors.get(job ?? named ?? '') : undefined;
    this.partner = adult?.id ?? '';
    this.tether.visible = !!adult && !adult.walker.moving && !student!.walker.moving;
    if (this.tether.visible) {
      const [p, r] = [this.world3(student!.walker.at, 0.3), this.world3(adult!.walker.at, 0.3)];
      this.tether.position.copy(p).add(r).multiplyScalar(0.5);
      this.tether.scale.x = p.distanceTo(r);
      this.tether.rotation.y = -Math.atan2(r.z - p.z, r.x - p.x);
    }
  }

  private placeArrows(): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const ahead = new THREE.Vector3(0, 0, 1);
    const gap = 5.6;
    const slide = this.still ? 0.5 : (this.time * (this.drilling ? 1.5 : 0.42)) % 1;
    let n = 0;
    for (const line of this.arrowLines) {
      for (let s = slide * gap; s < line.total && n < 260; s += gap) {
        let i = 1;
        while (i < line.cut.length - 1 && line.cut[i]! < s) i++;
        const span = line.cut[i]! - line.cut[i - 1]! || 1;
        const k = (s - line.cut[i - 1]!) / span;
        const [a, b] = [this.world3(line.points[i - 1]!, 0.14), this.world3(line.points[i]!, 0.14)];
        const edge = Math.min(1, s / 2, (line.total - s) / 2);
        const dir = b.clone().sub(a).normalize();
        this.arrows.setMatrixAt(n++, m.compose(a.lerp(b, k), q.setFromUnitVectors(ahead, dir), one.setScalar(Math.max(0.01, edge))));
      }
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
  }

  /** Fits the whole school into the part of the screen the text leaves free, then leans toward whoever is picked. */
  private aim(dt: number): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    const k = this.still ? 1 : 1 - Math.exp(-7 * dt);
    this.turn += (this.wantTurn - this.turn) * k;
    this.tip += (this.wantTip - this.tip) * k;
    const portrait = w < 700;
    const b = this.building;
    const drift = this.still || this.drilling ? 0 : Math.sin(this.time * 0.22) * 0.025;
    const az = b * ((portrait ? 0.5 : 0.52) + this.turn + drift);
    const el = Math.PI / 2 - b * (Math.PI / 2 - (portrait ? 0.7 : 0.66) - this.tip);
    const eye = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
    const up = new THREE.Vector3().crossVectors(eye, right);
    const flat = (v: THREE.Vector3) => new THREE.Vector2(v.dot(right), v.dot(up));

    this.yard = this.still ? Number(this.drilling) : damp(this.yard, this.drilling ? 1 : 0, 2.6, dt);
    const front = 42 + this.yard * 18 + (1 - b) * 6;
    const box = new THREE.Box2();
    for (const s of [[-1, 0, 0], [38, -7.5, 0], [61, -7.5, 0], [-1, front, 0], [61, front, 0], [0, 0, 1], [60, 0, 1], [0, 40, 1], [60, 40, 1]] as const) box.expandByPoint(flat(this.world3({ x: s[0], z: s[1], f: s[2] }, s[2] ? WALL : 0)));
    const size = box.getSize(new THREE.Vector2());
    const free = { w: Math.max(80, w - this.insets.left - this.insets.right), h: Math.max(80, h - this.insets.top - this.insets.bottom) };
    const fit = Math.min(free.w / size.x, free.h / size.y);

    const picked = this.world?.picked;
    const actor = picked ? this.actors.get(picked.id) : undefined;
    const lean = actor && !this.drilling && this.intro >= 1 && !portrait ? 1 : 0;
    this.near = this.still ? lean : damp(this.near, lean, 3.2, dt);
    const c = box.getCenter(new THREE.Vector2());
    if (actor) this.look.lerp(flat(this.world3(actor.walker.at)), this.scale === 0 ? 1 : k);
    c.lerp(this.look, this.near * 0.06);
    const scale = fit * (1 + this.near * 0.03);
    const snap = this.scale === 0 || this.still ? 1 : 1 - Math.exp(-(this.intro < 1 ? 30 : 6) * dt);
    this.scale += (scale - this.scale) * snap;
    this.middle.lerp(c, snap);

    const cx = this.middle.x - (this.insets.left + free.w / 2 - w / 2) / this.scale;
    const cy = this.middle.y + (this.insets.top + free.h / 2 - h / 2) / this.scale;
    this.camera.position.copy(eye).multiplyScalar(140).addScaledVector(right, cx).addScaledVector(up, cy);
    this.camera.up.copy(up);
    this.camera.lookAt(this.camera.position.clone().sub(eye));
    Object.assign(this.camera, { left: -w / 2 / this.scale, right: w / 2 / this.scale, top: h / 2 / this.scale, bottom: -h / 2 / this.scale });
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** Where a person's head is on screen, inside the stage. */
  private screen(id: string, height: number): { x: number; y: number } | null {
    const a = this.actors.get(id);
    if (!a || a.size < 0.1) return null;
    const v = this.world3(a.walker.at, height * a.size).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.host.clientWidth, y: ((1 - v.y) / 2) * this.host.clientHeight };
  }

  private placeTags(): void {
    const w = this.world;
    const taken: { x: number; y: number; w: number }[] = [];
    for (const a of this.actors.values()) {
      const can = !this.drilling && (w?.helpers.includes(a.id) ?? false);
      // Helpers' labels hang below them, so they never cover a student's name.
      const below = can && !a.walker.inHall;
      const at = this.screen(a.id, below ? -0.2 : 2.3);
      // Staff names appear when they matter, so the student names stay readable.
      const staffMatters = a.kind === 'staff' && !this.drilling && (w?.picked?.id === a.id || w?.helpers.includes(a.id) || this.partner === a.id);
      // The drill card lists who's outside, so the model only names people still in the building.
      const crowded = this.drilling && a.walker.outside && !a.walker.moving;
      const named = w?.cast ? w.cast.includes(a.id) : a.kind === 'student' || !!staffMatters;
      const show = at !== null && a.size > 0.7 && !crowded && named;
      a.tag.hidden = !show;
      if (!show) continue;
      const check = a.kind === 'student' ? w?.checks.find((c) => c.student === a.id) : undefined;
      a.tag.classList.toggle('broken', !!check && !check.holds);
      a.tag.classList.toggle('picked', w?.picked?.id === a.id);
      a.tag.classList.toggle('can-help', can);
      // Names that would overlap move up, gently, until they don't.
      const look = a.tag.className;
      if (a.look !== look) { a.look = look; a.wide = a.tag.offsetWidth; }
      // Names that would overlap slide sideways a little, or up, whichever is less. Too far from its person is worse than touching.
      const fits = ([dx, up]: readonly [number, number]) => !taken.some((t) => Math.abs(t.x - at!.x - dx) < (t.w + a.wide) / 2 + 3 && Math.abs(t.y - at!.y + up) < TAG_ROW);
      const [dx, up] = below ? [0, 0] : (NUDGES.find(fits) ?? [0, 0]);
      // A label that hangs below its person takes up the row underneath.
      taken.push({ x: at!.x + dx, y: at!.y - up + (below ? TAG_ROW : 0), w: a.wide });
      a.lift = this.still ? up : damp(a.lift, up, 10, 1 / 60);
      a.slide = this.still ? dx : damp(a.slide, dx, 10, 1 / 60);
      a.tag.style.transform = `translate(${(at!.x + a.slide).toFixed(1)}px, ${(at!.y - a.lift).toFixed(1)}px) translate(-50%, ${below ? '0' : '-100%'})`;
    }
  }
}

// ───────── Shapes and paint ─────────

/** A game pawn: small enough to be anyone. */
function pawnShape(): THREE.BufferGeometry {
  const outline = [[0, 0], [0.56, 0], [0.56, 0.12], [0.44, 0.24], [0.26, 0.85], [0.2, 1.12], [0, 1.12]].map(([x, y]) => new THREE.Vector2(x, y));
  return mergeGeometries([new THREE.LatheGeometry(outline, 18), new THREE.SphereGeometry(0.36, 18, 12).translate(0, 1.36, 0)]);
}

/** Staff have square bases, so the two kinds of people differ by shape as well as color. */
function staffShape(): THREE.BufferGeometry {
  return mergeGeometries([
    new THREE.BoxGeometry(1, 0.2, 1).translate(0, 0.1, 0),
    new THREE.CylinderGeometry(0.24, 0.62, 1.15, 4, 1).rotateY(Math.PI / 4).translate(0, 0.7, 0),
    new THREE.SphereGeometry(0.34, 18, 12).translate(0, 1.5, 0),
  ].map((g) => g.toNonIndexed()));
}

/** Room names lie on the floor, like the lettering on a real plan. Drawn in white so the material can tint them. */
function roomPaint(label: string, w: number, d: number, id: string): THREE.CanvasTexture {
  const px = 40;
  const canvas = document.createElement('canvas');
  canvas.width = w * px;
  canvas.height = d * px;
  const g = canvas.getContext('2d')!;
  g.fillStyle = g.strokeStyle = '#fff';
  if (id === 'gym') {
    g.globalAlpha = 0.4;
    g.lineWidth = 0.18 * px;
    const m = 1.4 * px;
    g.strokeRect(m, m, canvas.width - 2 * m, canvas.height - 2 * m);
    g.beginPath();
    g.moveTo(canvas.width / 2, m); g.lineTo(canvas.width / 2, canvas.height - m);
    g.moveTo(canvas.width / 2 + 2.2 * px, canvas.height / 2); g.arc(canvas.width / 2, canvas.height / 2, 2.2 * px, 0, Math.PI * 2);
    for (const side of [0, 1]) { const x = side ? canvas.width - m : m; g.moveTo(x, canvas.height / 2 - 5 * px); g.arc(x, canvas.height / 2, 5 * px, -Math.PI / 2, Math.PI / 2, !!side); }
    g.stroke();
    g.globalAlpha = 1;
  }
  const size = label.length > 4 ? 1.7 : 2;
  g.font = `800 ${size * px}px Overpass, sans-serif`;
  g.textBaseline = 'alphabetic';
  g.fillText(label, 0.7 * px, canvas.height - 3 * px);
  const t = new THREE.CanvasTexture(canvas);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
