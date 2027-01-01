/** The markers and the arrow of the player: elements of the page that follow the view. */
import type { Marker } from '../api.ts';
import type { Pose } from './player.ts';
import { toScreen, type View } from './view.ts';

/** A marker this far outside the box is taken off the page, so hundreds of them cost nothing. */
const MARGIN_PX = 60;

const PIN =
  '<svg class="rnk-map-pin" viewBox="0 0 28 38" width="28" height="38"><path d="M14 1C6.800 1 1 6.700 1 13.800 1 23 14 37 14 37s13-14 13-23.200C27 6.700 21.200 1 14 1z"/><circle cx="14" cy="13.800" r="5"/></svg>';
const PLAYER =
  '<svg viewBox="0 0 40 40" width="40" height="40"><path d="M20 6 30.500 30.500 20 25.500 9.500 30.500z"/><circle cx="20" cy="20" r="7.500"/></svg>';

interface MarkerElement {
  readonly root: HTMLElement;
  marker: Marker;
}

/** One of the fixed drawings above. */
function drawingOf(svg: string): SVGElement {
  const host = document.createElement('div');
  host.innerHTML = svg;
  return host.firstElementChild as SVGElement;
}

function imageOf(address: string): HTMLImageElement {
  const image = document.createElement('img');
  image.src = address;
  image.alt = '';
  return image;
}

function pinOf(color: string | undefined): SVGElement {
  const pin = drawingOf(PIN);
  if (color !== undefined) pin.style.fill = color;
  return pin;
}

function fill(root: HTMLElement, { icon, label, labelMode, color }: Marker): void {
  const body = document.createElement('div');
  body.className = 'rnk-map-marker-body';
  if (icon !== undefined) body.append(typeof icon === 'string' ? imageOf(icon) : icon);
  else body.append(pinOf(color));
  if (label !== undefined && label !== '') {
    const text = document.createElement('span');
    text.className = 'rnk-map-label';
    text.textContent = label;
    body.append(text);
    if (labelMode === 'hover') root.classList.add('rnk-map-label-on-hover');
  }
  root.replaceChildren(body);
}

/** A marker that only moves keeps its elements. */
function isSameLook(a: Marker, b: Marker): boolean {
  return a.icon === b.icon && a.label === b.label && a.labelMode === b.labelMode && a.color === b.color;
}

export class Markers {
  readonly #host: HTMLElement;
  readonly #markers = new Map<string, MarkerElement>();
  readonly #player = document.createElement('div');

  constructor(host: HTMLElement) {
    this.#host = host;
    this.#player.className = 'rnk-map-player';
    this.#player.append(drawingOf(PLAYER));
  }

  set(id: string, marker: Marker | null): void {
    const known = this.#markers.get(id);
    if (marker === null) {
      known?.root.remove();
      this.#markers.delete(id);
      return;
    }
    if (known !== undefined && isSameLook(known.marker, marker)) {
      known.marker = { ...marker };
      return;
    }
    const root = known?.root ?? document.createElement('div');
    root.className = 'rnk-map-marker';
    root.dataset.id = id;
    root.dataset.labelMode = marker.labelMode ?? 'always';
    fill(root, marker);
    this.#markers.set(id, { root, marker: { ...marker } });
  }

  /** The id of the marker that holds an element, or `null`. */
  idOf(element: Element): string | null {
    return element.closest<HTMLElement>('.rnk-map-marker')?.dataset.id ?? null;
  }

  place(view: View): void {
    for (const { root, marker } of this.#markers.values()) {
      const { left, top } = toScreen(view, marker.x, marker.y);
      const isNear =
        left > -MARGIN_PX && top > -MARGIN_PX && left < view.width + MARGIN_PX && top < view.height + MARGIN_PX;
      if (!isNear) root.remove();
      else {
        // Whole pixels keep the pictures and the letters sharp.
        root.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
        if (root.parentNode === null) this.#host.append(root);
      }
    }
  }

  placePlayer(view: View, pose: Pose | null): void {
    if (pose === null) {
      this.#player.remove();
      return;
    }
    const { left, top } = toScreen(view, pose.x, pose.y);
    // The heading of the game turns counter-clockwise, and CSS turns clockwise.
    this.#player.style.transform = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px) rotate(${-(pose.heading ?? 0)}deg)`;
    this.#player.classList.toggle('rnk-map-player-dot', pose.heading === undefined);
    if (this.#player.parentNode === null) this.#host.append(this.#player);
  }
}
