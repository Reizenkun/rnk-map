/** Turns the pointers and the wheel into moves of the camera: a drag, a pinch with two fingers and a zoom at the cursor. */

/** A pointer that moved less than this many pixels is a click, not a drag. */
const CLICK_PX = 4;
/** The speed at the end of a drag is taken over this last time. */
const SPEED_MS = 60;
const MOST_TRAIL = 20;
/** One notch of a mouse wheel (100) makes about a third of a zoom step. */
const WHEEL_PER_STEP = 350;
const LINE_PX = 40;

export interface GestureEvents {
  /** A pointer went down: whatever moves ends. */
  onPress(): void;
  /** The user takes the map into their hands. */
  onDragStart(): void;
  onPan(dx: number, dy: number): void;
  onZoom(left: number, top: number, steps: number): void;
  /** Two fingers: around their middle, at once. */
  onPinch(left: number, top: number, steps: number): void;
  /** The speed at the end of a drag in pixels per millisecond. */
  onRelease(speedX: number, speedY: number): void;
  onClick(left: number, top: number, target: Element): void;
}

interface Touch {
  left: number;
  top: number;
}

export class Gestures {
  readonly #element: HTMLElement;
  readonly #events: GestureEvents;
  readonly #listeners = new AbortController();
  readonly #touches = new Map<number, Touch>();
  #startedAt: Touch = { left: 0, top: 0 };
  #isDrag = false;
  /** The last moves of a drag, for its speed at the end. */
  #trail: { left: number; top: number; atMs: number }[] = [];

  constructor(element: HTMLElement, events: GestureEvents) {
    this.#element = element;
    this.#events = events;
    const { signal } = this.#listeners;
    element.addEventListener('pointerdown', (event) => this.#down(event), { signal });
    element.addEventListener('pointermove', (event) => this.#move(event), { signal });
    element.addEventListener('pointerup', (event) => this.#up(event), { signal });
    element.addEventListener('pointercancel', (event) => this.#up(event), { signal });
    element.addEventListener('click', (event) => this.#click(event), { signal });
    element.addEventListener('wheel', (event) => this.#wheel(event), { signal, passive: false });
    // Without this the browser drags the picture of a marker away.
    element.addEventListener('dragstart', (event) => event.preventDefault(), { signal });
  }

  destroy(): void {
    this.#listeners.abort();
  }

  /** The place of an event in the box of the map, also when the page draws the map smaller or larger with `transform`. */
  #placeOf(event: MouseEvent): Touch {
    const box = this.#element.getBoundingClientRect();
    return {
      left: ((event.clientX - box.left) * this.#element.offsetWidth) / Math.max(1, box.width),
      top: ((event.clientY - box.top) * this.#element.offsetHeight) / Math.max(1, box.height),
    };
  }

  #down(event: PointerEvent): void {
    if (event.button !== 0) return;
    const touch = this.#placeOf(event);
    this.#touches.set(event.pointerId, touch);
    this.#trail = [];
    if (this.#touches.size > 1) return;
    this.#startedAt = touch;
    this.#isDrag = false;
    this.#events.onPress();
  }

  #move(event: PointerEvent): void {
    const before = this.#touches.get(event.pointerId);
    if (before === undefined) return;
    // The button was let go outside of the page, or while the game had the mouse: that release never came here.
    if (event.buttons === 0) {
      this.#up(event);
      return;
    }
    const now = this.#placeOf(event);
    if (!this.#isDrag) {
      if (Math.hypot(now.left - this.#startedAt.left, now.top - this.#startedAt.top) < CLICK_PX) return;
      this.#isDrag = true;
      // From here on the map gets the moves outside of its box too.
      this.#element.setPointerCapture(event.pointerId);
      this.#element.classList.add('rnk-map-dragged');
      this.#events.onDragStart();
    }
    this.#touches.set(event.pointerId, now);
    const other = [...this.#touches].find(([id]) => id !== event.pointerId)?.[1];
    if (other === undefined) {
      this.#events.onPan(now.left - before.left, now.top - before.top);
      this.#trail.push({ ...now, atMs: event.timeStamp });
      if (this.#trail.length > MOST_TRAIL) this.#trail.shift();
      return;
    }
    const [left, top] = [(now.left + other.left) / 2, (now.top + other.top) / 2];
    this.#events.onPan((now.left - before.left) / 2, (now.top - before.top) / 2);
    const distanceOf = (touch: Touch): number =>
      Math.max(1, Math.hypot(touch.left - other.left, touch.top - other.top));
    this.#events.onPinch(left, top, Math.log2(distanceOf(now) / distanceOf(before)));
  }

  #up(event: PointerEvent): void {
    if (!this.#touches.delete(event.pointerId) || this.#touches.size > 0 || !this.#isDrag) return;
    this.#element.classList.remove('rnk-map-dragged');
    const recent = this.#trail.filter(({ atMs }) => event.timeStamp - atMs < SPEED_MS);
    const [first, last] = [recent[0], recent[recent.length - 1]];
    // A pointer that rested before it let go gives no speed.
    if (first === undefined || last.atMs - first.atMs < 5) return;
    const passed = last.atMs - first.atMs;
    this.#events.onRelease((last.left - first.left) / passed, (last.top - first.top) / passed);
  }

  /** The browser sends a click after each press, also after a drag. */
  #click(event: MouseEvent): void {
    if (this.#isDrag) {
      this.#isDrag = false;
      return;
    }
    const { left, top } = this.#placeOf(event);
    this.#events.onClick(left, top, event.target as Element);
  }

  #wheel(event: WheelEvent): void {
    event.preventDefault();
    const { left, top } = this.#placeOf(event);
    const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_PX : 1);
    this.#events.onZoom(left, top, -pixels / WHEEL_PER_STEP);
  }
}
