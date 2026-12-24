import { isHall, length, onRing, STAIR_COST, STREET, walk, wayOut, type Place, type Spot } from './plan';
import type { RoomId, StairId } from '../rules/types';

/** One person in the model. Holds where they are and the path they're on. */
export class Walker {
  at: Spot;
  room: RoomId | null = null;
  outside = true;
  heading = 0;
  moving = false;
  private path: Spot[] = [];
  private leg = 0;
  private legAt = 0;
  private speed = 1;
  private wait = 0;
  private arrived: (() => void) | undefined;

  constructor(start: Spot = STREET) { this.at = { ...start }; }

  put(spot: Spot, room: RoomId | null): void {
    this.at = { ...spot };
    this.room = room;
    this.outside = room === null;
    this.path = [];
    this.moving = false;
  }

  /** Where a new trip can start from: the next corridor point on the way, or right here. */
  private launch(): { before: Spot[]; from: Place } {
    if (this.moving) {
      const rest = this.path.slice(this.leg + 1);
      const i = rest.findIndex(onRing);
      if (i >= 0) return { before: [{ ...this.at }, ...rest.slice(0, i)], from: { spot: rest[i]!, room: null } };
    }
    return { before: [], from: { spot: { ...this.at }, room: this.room } };
  }

  private follow(path: Spot[], how: { seconds?: number; speed?: number; wait?: number }, done?: () => void): void {
    const total = Math.max(0.01, length(path));
    this.path = path;
    this.leg = 0;
    this.legAt = 0;
    this.speed = how.speed ?? total / (how.seconds ?? 1.6);
    this.wait = how.wait ?? 0;
    this.arrived = done;
    this.moving = path.length > 1;
    if (!this.moving) done?.();
  }

  goTo(room: RoomId, spot: Spot, open: readonly StairId[], how: { seconds?: number; speed?: number; wait?: number }, done?: () => void): void {
    if (this.outside && !this.moving) {
      this.follow([{ ...this.at }, ...wayOut({ spot, room }, this.at, open).reverse()], how, done);
    } else if (this.room === room && !this.moving) {
      this.follow([{ ...this.at }, spot], { ...how, seconds: 0.5 }, done);
    } else {
      const { before, from } = this.launch();
      this.follow([...before, ...walk(from, { spot, room }, open)], how, done);
    }
    this.room = room;
    this.outside = false;
  }

  leave(to: Spot, open: readonly StairId[], how: { seconds?: number; speed?: number; wait?: number }, stair: StairId | null = null, done?: () => void): void {
    if (this.outside) { this.follow([{ ...this.at }, to], how, done); return; }
    const { before, from } = this.launch();
    this.follow([...before, ...wayOut(from, to, open, stair)], how, done);
    this.room = null;
    this.outside = true;
  }

  along(path: Spot[], how: { seconds?: number; speed?: number; wait?: number }, done?: () => void): void {
    this.follow(path, how, done);
  }

  /** Jumps to the end of the current trip, for visitors who turned motion off. */
  finish(): void {
    if (!this.moving) return;
    this.at = { ...this.path.at(-1)! };
    this.moving = false;
    const done = this.arrived;
    this.arrived = undefined;
    done?.();
  }

  step(seconds: number): void {
    if (!this.moving) return;
    if (this.wait > 0) { this.wait -= seconds; return; }
    let left = this.speed * seconds;
    while (left > 0) {
      const a = this.path[this.leg]!;
      const b = this.path[this.leg + 1];
      if (!b) { this.finish(); return; }
      const size = Math.hypot(b.x - a.x, b.z - a.z, (b.f - a.f) * STAIR_COST);
      if (size - this.legAt > left) {
        this.legAt += left;
        const k = this.legAt / size;
        this.at = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, f: a.f + (b.f - a.f) * k };
        if (Math.hypot(b.x - a.x, b.z - a.z) > 0.05) this.heading = Math.atan2(b.x - a.x, b.z - a.z);
        return;
      }
      left -= size - this.legAt;
      this.leg += 1;
      this.legAt = 0;
      this.at = { ...b };
    }
  }

  get inHall(): boolean { return this.room !== null && isHall(this.room); }
}
