/** The place of the player between two positions of the game: the arrow glides from one to the next and never runs ahead. */
import type { Player } from '../api.ts';

/** After a longer pause between two positions the arrow jumps. */
const PAUSE_MS = 500;
/** A move faster than this in metres per second is a teleport, and the arrow jumps. */
const TELEPORT_MPS = 200;

export type Pose = Pick<Player, 'x' | 'y' | 'heading'>;

export class PlayerGlide {
  #from: Pose | null = null;
  #to: Player | null = null;
  #startMs = 0;
  #durationMs = 0;
  #pose: Pose | null = null;

  /** The last position that the page gave. */
  get last(): Player | null {
    return this.#to;
  }

  /** Where the player stands on the map now. */
  get pose(): Pose | null {
    return this.#pose;
  }

  move(player: Player | null, nowMs: number): void {
    const pauseMs = nowMs - this.#startMs;
    const from = this.#pose;
    this.#to = player === null ? null : { ...player };
    this.#startMs = nowMs;
    const isGlide = player !== null && from !== null && pauseMs <= PAUSE_MS && isNear(from, player, pauseMs);
    this.#from = isGlide ? from : null;
    this.#durationMs = isGlide ? pauseMs : 0;
  }

  /** One frame. Answers whether the arrow still moves. */
  step(nowMs: number): boolean {
    if (this.#to === null || this.#from === null) {
      this.#pose = this.#to;
      return false;
    }
    const share = this.#durationMs > 0 ? Math.min(1, Math.max(0, (nowMs - this.#startMs) / this.#durationMs)) : 1;
    const { x, y, heading } = this.#from;
    this.#pose = {
      x: x + (this.#to.x - x) * share,
      y: y + (this.#to.y - y) * share,
      heading: headingBetween(heading, this.#to.heading, share),
    };
    if (share === 1) this.#from = null;
    return share < 1;
  }
}

function isNear(from: Pose, to: Player, pauseMs: number): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) <= Math.max(1, (TELEPORT_MPS * pauseMs) / 1000);
}

/** The short way round: from 350 to 10 degrees are 20 degrees. */
function headingBetween(from: number | undefined, to: number | undefined, share: number): number | undefined {
  if (from === undefined || to === undefined) return to;
  const turn = ((((to - from) % 360) + 540) % 360) - 180;
  return from + turn * share;
}
