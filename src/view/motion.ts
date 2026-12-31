/** Moves the camera over time: glides, the soft wheel zoom, the run after a drag, and the player in the middle. */
import type { Point } from '../api.ts';
import { lookBetween, type Camera, type Look } from './camera.ts';
import { ease } from './view.ts';

const GLIDE_MS = 450;
/** The way that is left to the zoom of the wheel, and the speed after a drag, fall to about a third in this time. */
const ZOOM_MS = 65;
const RUN_MS = 220;
/** The run ends below this speed, in pixels per millisecond. */
const LEAST_SPEED = 0.02;
const LEAST_ZOOM = 0.002;
/** After a pause the first frame counts as this long at most. */
const MOST_FRAME_MS = 50;

export class Motion {
  readonly #camera: Camera;
  readonly #isInstant: () => boolean;
  #glide: { from: Look; to: Look; startMs: number | null } | null = null;
  #zoomAim: { left: number; top: number; zoom: number } | null = null;
  #run: { x: number; y: number } | null = null;
  #lastMs: number | null = null;
  #isFollowing = false;

  /** `isInstant` tells whether each move is one step: there is no picture yet, or the user asked the system for less motion. */
  constructor(camera: Camera, isInstant: () => boolean) {
    this.#camera = camera;
    this.#isInstant = isInstant;
  }

  get isFollowing(): boolean {
    return this.#isFollowing;
  }

  /** The look at the end of the present moves. */
  get aim(): Look {
    if (this.#glide !== null) return this.#glide.to;
    return this.#zoomAim === null ? this.#camera.look : { ...this.#camera.look, zoom: this.#zoomAim.zoom };
  }

  glideTo(look: Look): void {
    const to = this.#camera.allowed(look);
    this.stop();
    if (this.#isInstant()) this.#camera.show(to);
    else this.#glide = { from: this.#camera.look, to, startMs: null };
  }

  /** Keeps the player in the middle from now on. The glide to them keeps the zoom that the map was on its way to. */
  follow(isFollowing: boolean): void {
    const aim = this.aim;
    this.#isFollowing = isFollowing;
    if (isFollowing) this.glideTo(aim);
  }

  /** A turn of the wheel. While the map follows the player, it zooms around the middle. */
  zoomBy(left: number, top: number, steps: number): void {
    const { width, height } = this.#camera.view;
    const zoom = this.#camera.allowed({ ...this.#camera.look, zoom: this.aim.zoom + steps }).zoom;
    this.stop();
    this.#zoomAim = this.#isFollowing ? { left: width / 2, top: height / 2, zoom } : { left, top, zoom };
  }

  /** Lets the map run on after a drag, with a speed in pixels per millisecond. */
  run(x: number, y: number): void {
    if (!this.#isInstant()) this.#run = { x, y };
  }

  /** Ends each move where it is. The map still follows the player. */
  stop(): void {
    this.#glide = null;
    this.#zoomAim = null;
    this.#run = null;
  }

  /** One frame. `player` is where the player stands now. Answers whether the next frame has something to do. */
  step(nowMs: number, player: Point | null): boolean {
    const passed = Math.min(MOST_FRAME_MS, nowMs - (this.#lastMs ?? nowMs - 16));
    const target = this.#isFollowing ? player : null;
    if (this.#glide !== null) this.#stepGlide(this.#glide, nowMs, target);
    else {
      if (this.#zoomAim !== null) this.#stepZoom(this.#zoomAim, passed);
      if (this.#run !== null) this.#stepRun(this.#run, passed);
      if (target !== null) this.#camera.show({ x: target.x, y: target.y, zoom: this.#camera.look.zoom });
    }
    const isMoving = this.#glide !== null || this.#zoomAim !== null || this.#run !== null;
    this.#lastMs = isMoving ? nowMs : null;
    return isMoving;
  }

  #stepGlide(glide: { from: Look; to: Look; startMs: number | null }, nowMs: number, target: Point | null): void {
    glide.startMs ??= nowMs;
    const share = Math.min(1, (nowMs - glide.startMs) / GLIDE_MS);
    const to = target === null ? glide.to : { x: target.x, y: target.y, zoom: glide.to.zoom };
    this.#camera.show(lookBetween(glide.from, to, ease(share)));
    if (share === 1) this.#glide = null;
  }

  #stepZoom({ left, top, zoom: aim }: { left: number; top: number; zoom: number }, passed: number): void {
    // The map can have another size since the turn of the wheel, and so another least zoom.
    const { zoom } = this.#camera.allowed({ ...this.#camera.look, zoom: aim });
    const rest = zoom - this.#camera.look.zoom;
    const isOver = Math.abs(rest) < LEAST_ZOOM || this.#isInstant();
    const next = isOver ? zoom : zoom - rest * Math.exp(-passed / ZOOM_MS);
    this.#camera.zoomAround(left, top, next);
    if (isOver) this.#zoomAim = null;
  }

  #stepRun(speed: { x: number; y: number }, passed: number): void {
    this.#camera.panBy(speed.x * passed, speed.y * passed);
    const share = Math.exp(-passed / RUN_MS);
    this.#run = { x: speed.x * share, y: speed.y * share };
    if (Math.hypot(this.#run.x, this.#run.y) < LEAST_SPEED) this.#run = null;
  }
}
