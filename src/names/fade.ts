/** An opacity that changes softly. A fade that turns back goes on from where it is. */
import { ease } from '../view/view.ts';

const FADE_MS = 240;

export class Fade {
  #from: number;
  #to: number;
  #opacity: number;
  /** The time of the first frame, `null` before it. */
  #startMs: number | null = null;

  constructor(from: number, to: number) {
    this.#from = from;
    this.#to = to;
    this.#opacity = from;
  }

  get to(): number {
    return this.#to;
  }

  get opacity(): number {
    return this.#opacity;
  }

  get isOver(): boolean {
    return this.#opacity === this.#to;
  }

  turn(to: number): void {
    if (to === this.#to) return;
    this.#from = this.#opacity;
    this.#to = to;
    this.#startMs = null;
  }

  step(nowMs: number): void {
    this.#startMs ??= nowMs;
    const way = this.#to - this.#from;
    // A part of the way takes a part of the time.
    const share = (nowMs - this.#startMs) / (FADE_MS * Math.abs(way));
    this.#opacity = share < 1 ? this.#from + way * ease(share) : this.#to;
  }
}
