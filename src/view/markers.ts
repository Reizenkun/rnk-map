/**
 * The markers and the arrow of the player: elements of the page that follow the view. A marker grows when it comes, and
 * shrinks when it goes.
 */
import type { Marker } from '../api.ts';
import type { Pose } from './player.ts';
import { toScreen, type View } from './view.ts';

/** A marker this far outside the box is taken off the page, so hundreds of them cost nothing. */
const MARGIN_PX = 60;

const PIN =
  '<svg class="rnk-map-pin" viewBox="0 0 28 38" width="28" height="38"><path d="M14 1C6.800 1 1 6.700 1 13.800 1 23 14 37 14 37s13-14 13-23.200C27 6.700 21.200 1 14 1z"/><circle cx="14" cy="13.800" r="5"/></svg>';
const PLAYER =
  '<svg viewBox="0 0 40 40" width="40" height="40"><path d="M20 6 30.500 30.500 20 25.500 9.500 30.500z"/><circle cx="20" cy="20" r="7.500"/></svg>';

/** A marker comes from this size, and goes back to it. */
const SMALL = 'scale(0.6)';
const COMING: KeyframeAnimationOptions = { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
const GOING: KeyframeAnimationOptions = { duration: 140, easing: 'ease-in', fill: 'forwards' };
/** More markers than this come or go with a whole sheet: each animation is a layer of its own for the browser. */
const MANY = 60;

interface MarkerElement {
  readonly root: HTMLElement;
  marker: Marker;
  /** It was not in a picture yet. */
  isNew: boolean;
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
  readonly #isCalm: () => boolean;
  readonly #markers = new Map<string, MarkerElement>();
  /** Those that the page has taken away since the last picture, by their id. */
  readonly #removed = new Map<string, MarkerElement>();
  /** Those that are still there because they shrink. */
  readonly #going = new Set<MarkerElement>();
  /** Takes the next markers. Older sheets hold those that came before. */
  #sheet!: HTMLElement;
  readonly #player = document.createElement('div');

  /** With `isCalm` the markers come and go at once. */
  constructor(host: HTMLElement, isCalm: () => boolean) {
    this.#host = host;
    this.#isCalm = isCalm;
    this.#addSheet();
    this.#player.className = 'rnk-map-player';
    this.#player.append(drawingOf(PLAYER));
  }

  set(id: string, marker: Marker | null): void {
    // A page can take a marker away and set it anew before the next picture. Then it stays.
    const known = this.#markers.get(id) ?? this.#removed.get(id);
    if (known === undefined && marker === null) return;
    this.#markers.delete(id);
    this.#removed.delete(id);
    if (marker === null) {
      delete known!.root.dataset.id;
      this.#removed.set(id, known!);
      return;
    }
    const root = known?.root ?? document.createElement('div');
    root.dataset.id = id;
    if (known === undefined || !isSameLook(known.marker, marker)) {
      root.className = 'rnk-map-marker';
      root.dataset.labelMode = marker.labelMode ?? 'always';
      fill(root, marker);
    }
    this.#markers.set(id, { root, marker: { ...marker }, isNew: known?.isNew ?? true });
  }

  /** The id of the marker that holds an element, or `null`. */
  idOf(element: Element): string | null {
    return element.closest<HTMLElement>('.rnk-map-marker')?.dataset.id ?? null;
  }

  /** Whole pixels of the screen keep the pictures and the letters sharp. `pixelRatio`: how many are in a CSS pixel. */
  place(view: View, pixelRatio: number): void {
    // The markers of the first picture come with the whole map.
    const isCalm = !this.#host.isConnected || this.#isCalm();
    this.#takeAway(isCalm);
    const coming: HTMLElement[] = [];
    for (const one of [...this.#markers.values(), ...this.#going]) {
      const { root, marker, isNew } = one;
      one.isNew = false;
      const { left, top } = toScreen(view, marker.x, marker.y);
      const isNear =
        left > -MARGIN_PX && top > -MARGIN_PX && left < view.width + MARGIN_PX && top < view.height + MARGIN_PX;
      if (!isNear) root.remove();
      else {
        const [x, y] = [left, top].map((value) => Math.round(value * pixelRatio) / pixelRatio);
        root.style.transform = `translate(${x}px, ${y}px)`;
        if (isNew && !isCalm) coming.push(root);
        else if (root.parentNode === null) this.#sheet.append(root);
      }
    }
    if (coming.length > MANY) this.#addSheet().animate([{ opacity: 0, offset: 0 }], COMING);
    else
      for (const root of coming) root.firstElementChild!.animate([{ opacity: 0, transform: SMALL, offset: 0 }], COMING);
    this.#sheet.append(...coming);
  }

  #takeAway(isCalm: boolean): void {
    const going = [...this.#removed.values()].filter(({ root }) => root.isConnected);
    this.#removed.clear();
    if (going.length === 0) return;
    const roots = going.map(({ root }) => root);
    if (isCalm) {
      for (const root of roots) root.remove();
      return;
    }
    const isMany = roots.length > MANY;
    const elements = isMany ? this.#sheetsOf(roots) : roots;
    for (const element of elements) element.style.pointerEvents = 'none';
    for (const one of going) this.#going.add(one);
    const ends = isMany
      ? elements.map((sheet) => sheet.animate([{ opacity: 0, offset: 1 }], GOING))
      : roots.map((root) => root.firstElementChild!.animate([{ opacity: 0, transform: SMALL, offset: 1 }], GOING));
    void Promise.all(ends.map(({ finished }) => finished)).then(() => {
      for (const element of elements) element.remove();
      for (const one of going) this.#going.delete(one);
    });
  }

  /** Parts these markers from the others, and answers their sheets. The browser needs long to move one, so the fewer move. */
  #sheetsOf(roots: readonly HTMLElement[]): HTMLElement[] {
    const others = [...this.#markers.values()].map(({ root }) => root).filter((root) => root.isConnected);
    if (others.length > roots.length) {
      const old = this.#sheet;
      const sheet = this.#addSheet();
      sheet.append(...roots);
      this.#sheet = old;
      return [sheet];
    }
    const sheets = ([...this.#host.children] as HTMLElement[]).filter((one) => one !== this.#player);
    this.#addSheet().append(...others);
    return sheets;
  }

  #addSheet(): HTMLElement {
    for (const one of [...this.#host.children]) if (one.childElementCount === 0) one.remove();
    this.#sheet = document.createElement('div');
    this.#host.append(this.#sheet);
    return this.#sheet;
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
