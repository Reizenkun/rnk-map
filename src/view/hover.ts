/** The small label at the cursor. It follows the mouse and the map, and it is not there in a drag and for a finger. */
import type { Point } from '../api.ts';
import { toWorld, type View } from './view.ts';

/** The label stands this many pixels from the cursor, on the other side of it near the edge of the map. */
const OFF_PX = 14;
/** Markers with a label of their own at the cursor, and the parts of a Leaflet map that lie over the ground. */
const COVER = '.rnk-map-label-on-hover, .leaflet-control-container, .leaflet-popup';

/** What the label says: the name of a zone, and the code and the street. Each one can be empty. */
export interface HoverTexts {
  readonly zone: string;
  readonly plot: string;
}

export interface HoverOptions {
  /** The cursor counts over `box`, and the label comes into `host`. */
  readonly box: HTMLElement;
  readonly host: HTMLElement;
  textsAt(place: Point): HoverTexts;
  /** The cursor has moved, or it is not there any more. */
  onMove(): void;
}

function lineOf(tag: string, text: string): HTMLElement {
  const line = document.createElement(tag);
  line.textContent = text;
  return line;
}

export class Hover {
  readonly #options: HoverOptions;
  readonly #label = document.createElement('div');
  readonly #listeners = new AbortController();
  #cursor: { left: number; top: number } | null = null;
  #view: View;
  #texts: HoverTexts = { zone: '', plot: '' };
  #width = 0;
  #height = 0;

  constructor(view: View, options: HoverOptions) {
    this.#view = view;
    this.#options = options;
    const { box, host } = options;
    this.#label.className = 'rnk-map-hover';
    host.append(this.#label);
    const { signal } = this.#listeners;
    // A drag hides the label with its first move, so a click does not make it blink.
    box.addEventListener('pointermove', (event) => this.#move(event), { signal });
    box.addEventListener('pointerup', (event) => this.#move(event), { signal });
    box.addEventListener('pointerleave', () => this.#moveTo(null), { signal });
    this.#draw();
  }

  /** The place under the cursor, or `null` when the label has to stay away. */
  get place(): Point | null {
    return this.#cursor && toWorld(this.#view, this.#cursor.left, this.#cursor.top);
  }

  /** The map moves under the cursor. */
  follow(view: View): void {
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
    const { left, top, width, height } = this.#options.box.getBoundingClientRect();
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
    this.#options.onMove();
  }

  #draw(): void {
    const { place } = this;
    const { zone, plot } = place === null ? { zone: '', plot: '' } : this.#options.textsAt(place);
    const isShown = zone !== '' || plot !== '';
    this.#label.classList.toggle('rnk-map-hover-shown', isShown);
    // A label that goes keeps its text and its place.
    if (this.#cursor === null || !isShown) return;
    if (zone !== this.#texts.zone || plot !== this.#texts.plot) {
      this.#texts = { zone, plot };
      if (zone === '') this.#label.textContent = plot;
      else this.#label.replaceChildren(lineOf('strong', zone), ...(plot === '' ? [] : [lineOf('span', plot)]));
      this.#width = this.#label.offsetWidth;
      this.#height = this.#label.offsetHeight;
    }
    const { left, top } = this.#cursor;
    const x = left + OFF_PX + this.#width > this.#view.width ? left - OFF_PX - this.#width : left + OFF_PX;
    const y = top + OFF_PX + this.#height > this.#view.height ? top - OFF_PX - this.#height : top + OFF_PX;
    this.#label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
