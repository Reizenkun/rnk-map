/**
 * Puts the names on the map as text of the browser. Each name is a small layer of its own that only moves, grows and fades,
 * so the browser paints it once. While the map is dragged only the sheet with all names moves.
 */
import { toScreen, type View } from '../view/view.ts';
import { NAME_STYLES, growthOf, type MapName } from './choice.ts';
import type { Fade } from './fade.ts';

/** The browser gives a layer with the opacity 0 no place, and its first picture is then soft for good. */
const FIRST_OPACITY = 0.02;

/** The element of a name, and what it shows now: to set a style again costs time in each frame. */
interface Layer {
  readonly element: HTMLElement;
  opacity: number;
  /** The size that its letters are painted in, as `growthOf` gives it. */
  growth: number;
}

function createName({ kind, lines, angle }: MapName): HTMLElement {
  const { weight, sizePx, lineHeightPx, spacing = 0 } = NAME_STYLES[kind];
  const element = document.createElement('div');
  element.className = `rnk-map-name rnk-map-name-${kind}`;
  // The turn is inside the layer, so the browser paints turned letters and not a turned picture of letters.
  const text = document.createElement('span');
  text.style.cssText = `font-weight:${weight};line-height:${lineHeightPx / sizePx};letter-spacing:${spacing}em;transform:translate(-50%,-50%) rotate(${angle}deg)`;
  text.textContent = lines.join('\n');
  element.append(text);
  return element;
}

export class NameLayer {
  readonly #host: HTMLElement;
  /** Holds the names. In a drag only this element moves. */
  readonly #sheet = document.createElement('div');
  readonly #layers = new Map<MapName, Layer>();
  /** The view that the names stand in. The sheet carries the way from there. */
  #view: View | null = null;

  constructor(host: HTMLElement) {
    this.#host = host;
    this.#sheet.className = 'rnk-map-sheet';
  }

  /**
   * At rest the names stand on whole pixels of the screen, and so does a name that comes: the browser keeps the picture of
   * the first place, and one between two pixels stays soft. While the zoom changes, that picture is stretched. Its letters
   * are painted in the new size at rest. `pixelRatio`: the pixels of the screen in a CSS pixel.
   */
  draw(view: View, names: ReadonlyMap<MapName, Fade>, isAtRest: boolean, pixelRatio: number): void {
    for (const [name, { element }] of this.#layers) {
      if (names.has(name)) continue;
      element.remove();
      this.#layers.delete(name);
    }
    // The sheet comes with the first names.
    if (this.#sheet.parentNode === null) this.#host.append(this.#sheet);
    const isDrag = !isAtRest && this.#view?.scaleX === view.scaleX && this.#view.scaleY === view.scaleY;
    if (this.#view === null || !isDrag) this.#view = view;
    const way = {
      left: (this.#view.x - view.x) * view.scaleX + (view.width - this.#view.width) / 2,
      top: (view.y - this.#view.y) * view.scaleY + (view.height - this.#view.height) / 2,
    };
    this.#sheet.style.transform = `translate(${way.left}px, ${way.top}px)`;
    for (const [name, fade] of names) {
      let layer = this.#layers.get(name);
      const isNew = layer === undefined;
      if (layer === undefined) {
        layer = { element: createName(name), opacity: 1, growth: 0 };
        this.#layers.set(name, layer);
        this.#sheet.append(layer.element);
      }
      if (isNew || !isDrag) this.#place(layer, name, view, way, isNew || isAtRest ? pixelRatio : null);
      if (layer.opacity === fade.opacity) continue;
      layer.opacity = fade.opacity;
      layer.element.style.opacity = String(Math.max(fade.opacity, FIRST_OPACITY));
    }
  }

  /** With a `pixelRatio` the name becomes sharp. Without one it is on its way. */
  #place(layer: Layer, name: MapName, view: View, way: { left: number; top: number }, pixelRatio: number | null): void {
    const { style } = layer.element;
    const growth = growthOf(name, view);
    if (pixelRatio !== null && layer.growth !== growth) {
      layer.growth = growth;
      style.fontSize = `${NAME_STYLES[name.kind].sizePx * growth}px`;
    }
    const steps = pixelRatio ?? 100;
    const { left, top } = toScreen(view, name.x, name.y);
    const [x, y] = [Math.round(left * steps) / steps - way.left, Math.round(top * steps) / steps - way.top];
    style.transform = `translate(${x}px, ${y}px) scale(${growth / layer.growth})`;
  }
}
