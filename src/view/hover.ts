/** The small label at the cursor. It follows the mouse and the map, and it is not there in a drag and for a finger. */
import type { Point } from '../api.ts';
import { toWorld, type View } from './view.ts';

/** The label stands this many pixels from the cursor, on the other side of it near the edge of the map. */
const OFF_PX = 14;
/** Markers with a label of their own at the cursor, and the parts of a Leaflet map that lie over the ground. */
const COVER = '.rnk-map-label-on-hover, .leaflet-control-container, .leaflet-popup';

export class Hover {
  readonly #box: HTMLElement;
  readonly #label = document.createElement('div');
  readonly #textAt: (place: Point) => string;
  readonly #listeners = new AbortController();
  #cursor: { left: number; top: number } | null = null;
  #view: View;
  #width = 0;
  #height = 0;

  /** The cursor counts over `box`, and the label comes into `host`. */
  constructor(box: HTMLElement, host: HTMLElement, view: View, textAt: (place: Point) => string) {
    this.#box = box;
    this.#view = view;
    this.#textAt = textAt;
    this.#label.className = 'rnk-map-hover';
    host.append(this.#label);
    const { signal } = this.#listeners;
    // A drag hides the label with its first move, so a click does not make it blink.
    box.addEventListener('pointermove', (event) => this.#move(event), { signal });
    box.addEventListener('pointerup', (event) => this.#move(event), { signal });
    box.addEventListener('pointerleave', () => this.#moveTo(null), { signal });
    this.#draw();
  }

  /** The map moves under the cursor. */
  place(view: View): void {
    this.#view = view;
    this.#draw();
  }

  destroy(): void {
    this.#listeners.abort();
    this.#label.remove();
  }

  #move(event: PointerEvent): void {
    const isFree = event.pointerType !== 'touch' && event.buttons === 0 && !(event.target as Element).closest(COVER);
    if (!isFree) return this.#moveTo(null);
    // The page can draw the map smaller or larger with `transform`.
    const { left, top, width, height } = this.#box.getBoundingClientRect();
    const cursor = {
      left: ((event.clientX - left) * this.#view.width) / Math.max(1, width),
      top: ((event.clientY - top) * this.#view.height) / Math.max(1, height),
    };
    // After a drag the button can be let go outside of the map.
    const isInside =
      event.clientX > left && event.clientX < left + width && event.clientY > top && event.clientY < top + height;
    return this.#moveTo(isInside ? cursor : null);
  }

  #moveTo(cursor: { left: number; top: number } | null): void {
    this.#cursor = cursor;
    this.#draw();
  }

  #draw(): void {
    const text = this.#cursor === null ? '' : this.#textAt(toWorld(this.#view, this.#cursor.left, this.#cursor.top));
    this.#label.hidden = text === '';
    if (this.#cursor === null || text === '') return;
    if (this.#label.textContent !== text) {
      this.#label.textContent = text;
      this.#width = this.#label.offsetWidth;
      this.#height = this.#label.offsetHeight;
    }
    const { left, top } = this.#cursor;
    const x = left + OFF_PX + this.#width > this.#view.width ? left - OFF_PX - this.#width : left + OFF_PX;
    const y = top + OFF_PX + this.#height > this.#view.height ? top - OFF_PX - this.#height : top + OFF_PX;
    this.#label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
