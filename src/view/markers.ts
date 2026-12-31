/** The markers and the arrow of the player: elements of the page that follow the view. */
import type { Marker } from '../api.ts';
import type { Pose } from './player.ts';
import { toScreen, type View } from './view.ts';

/** A marker this far outside the box is taken off the page, so hundreds of them cost nothing. */
const MARGIN_PX = 60;

const PIN =
  '<svg class="rnk-map-pin" viewBox="0 0 28 38" width="28" height="38"><path d="M14 1C6.800 1 1 6.700 1 13.800 1 23 14 37 14 37s13-14 13-23.200C27 6.700 21.200 1 14 1z"/><circle cx="14" cy="13.800" r="5"/></svg>';
const PLAYER =
  '<svg viewBox="0 0 40 40" width="40" height="40"><path d="M20 2 30 33 20 27 10 33z"/><circle cx="20" cy="20" r="9.500"/></svg>';

interface MarkerElement {
  readonly root: HTMLElement;
  /** The circle of a marker with a radius. It lies under the names. */
  readonly circle: HTMLElement | null;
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

function circleOf(color: string | undefined): HTMLElement {
  const circle = document.createElement('div');
  circle.className = 'rnk-map-circle';
  if (color !== undefined) circle.style.color = color;
  return circle;
}

function fill(root: HTMLElement, { icon, label, labelMode, color, radius }: Marker): void {
  const body = document.createElement('div');
  body.className = 'rnk-map-marker-body';
  if (icon !== undefined) body.append(typeof icon === 'string' ? imageOf(icon) : icon);
  else if (radius === undefined) body.append(pinOf(color));
  if (label !== undefined && label !== '') {
    const text = document.createElement('span');
    text.className = 'rnk-map-label';
    text.textContent = label;
    body.append(text);
  }
  root.classList.toggle('rnk-map-label-on-hover', labelMode === 'hover');
  root.replaceChildren(body);
}

/** A marker that only moves or grows keeps its elements. */
function isSameLook(a: Marker, b: Marker): boolean {
  const isSame = a.icon === b.icon && a.label === b.label && a.labelMode === b.labelMode && a.color === b.color;
  return isSame && (a.radius === undefined) === (b.radius === undefined);
}

export class Markers {
  readonly #host: HTMLElement;
  readonly #circles: HTMLElement;
  readonly #markers = new Map<string, MarkerElement>();
  readonly #player = document.createElement('div');

  constructor(host: HTMLElement, circles: HTMLElement) {
    this.#host = host;
    this.#circles = circles;
    this.#player.className = 'rnk-map-player';
    this.#player.append(drawingOf(PLAYER));
  }

  set(id: string, marker: Marker | null): void {
    const known = this.#markers.get(id);
    if (marker === null) {
      known?.root.remove();
      known?.circle?.remove();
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
    fill(root, marker);
    known?.circle?.remove();
    const circle = marker.radius === undefined ? null : circleOf(marker.color);
    this.#markers.set(id, { root, circle, marker: { ...marker } });
  }

  /** The id of the marker that holds an element, or `null`. */
  idOf(element: Element): string | null {
    return element.closest<HTMLElement>('.rnk-map-marker')?.dataset.id ?? null;
  }

  place(view: View): void {
    for (const { root, circle, marker } of this.#markers.values()) {
      const { left, top } = toScreen(view, marker.x, marker.y);
      if (circle !== null) this.#placeCircle(circle, left, top, marker.radius! * view.scaleX, view);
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

  /** A circle stays while any part of it is in the view. */
  #placeCircle(circle: HTMLElement, left: number, top: number, radiusPx: number, view: View): void {
    const isSeen = left > -radiusPx && top > -radiusPx && left < view.width + radiusPx && top < view.height + radiusPx;
    if (!isSeen) {
      circle.remove();
      return;
    }
    const size = `${2 * radiusPx}px`;
    [circle.style.width, circle.style.height] = [size, size];
    circle.style.transform = `translate(${left - radiusPx}px, ${top - radiusPx}px)`;
    if (circle.parentNode === null) this.#circles.append(circle);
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
