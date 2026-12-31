/** Follows a player along a route: how far they are, and whether they left it. */
import type { Line } from './route-line.ts';

/** The player leaves the route when they are this many metres farther from it than they have been at best... */
const OFF_M = 28;
/** ...for this many milliseconds and in more than one position. One bad position is no reason for a new route. */
const LOST_AFTER_MS = 600;
/** The place on the route is looked for first in this part of it, in metres behind and before the last place. */
const LOOK_BACK_M = 25;
const LOOK_AHEAD_M = 250;

export interface PlaceOnLine {
  /** Metres from the start of the route. */
  readonly at: number;
  /** Metres from the player to the line. */
  readonly off: number;
}

export class Guide {
  readonly #line: Line;
  #at = 0;
  #leastOff = Infinity;
  #awaySince: number | null = null;

  constructor(line: Line) {
    this.#line = line;
  }

  /** Metres driven at the last position. */
  get at(): number {
    return this.#at;
  }

  /** Takes a position of the player. Answers whether they left the route. */
  move(x: number, y: number, nowMs: number): boolean {
    const { at, off } = this.locate(x, y);
    this.#at = at;
    this.#leastOff = Math.min(this.#leastOff, off);
    if (off <= this.#leastOff + OFF_M) {
      this.#awaySince = null;
      return false;
    }
    this.#awaySince ??= nowMs;
    return nowMs - this.#awaySince >= LOST_AFTER_MS;
  }

  /**
   * The nearest place on the route. The part around the last place comes first: a route can pass one place twice. A player
   * who is away from that part can be anywhere on the route.
   */
  locate(x: number, y: number): PlaceOnLine {
    const near = this.#nearest(x, y, this.#at - LOOK_BACK_M, this.#at + LOOK_AHEAD_M);
    return near.off > OFF_M ? this.#nearest(x, y, 0, Infinity) : near;
  }

  #nearest(x: number, y: number, from: number, to: number): PlaceOnLine {
    const { x: lineX, y: lineY, at } = this.#line;
    let best: PlaceOnLine = { at: this.#at, off: Infinity };
    for (let i = 0; i < at.length - 1; i += 1) {
      if (at[i + 1] < from || at[i] > to) continue;
      const [dx, dy] = [lineX[i + 1] - lineX[i], lineY[i + 1] - lineY[i]];
      const square = dx * dx + dy * dy;
      const share = square > 0 ? Math.min(1, Math.max(0, ((x - lineX[i]) * dx + (y - lineY[i]) * dy) / square)) : 0;
      const off = Math.hypot(x - lineX[i] - dx * share, y - lineY[i] - dy * share);
      if (off < best.off - 0.01) best = { at: at[i] + (at[i + 1] - at[i]) * share, off };
    }
    return best;
  }
}

/** The part of a line from `from` metres to its end. */
export function restOf({ x, y, at }: Line, from: number): Line {
  let i = 0;
  while (i < at.length - 2 && at[i + 1] <= from) i += 1;
  const share = Math.min(1, Math.max(0, (from - at[i]) / Math.max(1e-6, at[i + 1] - at[i])));
  return {
    x: [x[i] + (x[i + 1] - x[i]) * share, ...x.slice(i + 1)],
    y: [y[i] + (y[i + 1] - y[i]) * share, ...y.slice(i + 1)],
    at: [at[i] + (at[i + 1] - at[i]) * share, ...at.slice(i + 1)],
  };
}
