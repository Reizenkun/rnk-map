/**
 * Puts the names on the map as text of the browser. Each name is a small layer of its own that only moves and fades, so the
 * browser paints it once. The layer is an HTML element with an `<svg>` in it: a transform on the `<svg>` itself would lay its
 * text out again in every frame.
 */
import { toScreen, type View } from '../view/view.ts';
import { NAME_STYLES, type MapName } from './choice.ts';
import type { Fade } from './fade.ts';

const SVG = 'http://www.w3.org/2000/svg';

function createName({ kind, lines, angle }: MapName): HTMLElement {
  const { weight, sizePx, lineHeightPx } = NAME_STYLES[kind];
  const element = document.createElement('div');
  element.className = `rnk-map-name rnk-map-name-${kind}`;
  const text = document.createElementNS(SVG, 'text');
  text.setAttribute('font-weight', String(weight));
  text.setAttribute('font-size', String(sizePx));
  lines.forEach((line, i) => {
    const part = document.createElementNS(SVG, 'tspan');
    part.setAttribute('x', '0');
    part.setAttribute('y', String((i - (lines.length - 1) / 2) * lineHeightPx));
    part.textContent = line;
    text.append(part);
  });
  // The turn is inside the layer, so the browser paints turned letters and not a turned picture of letters.
  if (angle !== 0) text.setAttribute('transform', `rotate(${angle})`);
  const picture = document.createElementNS(SVG, 'svg');
  picture.append(text);
  element.append(picture);
  return element;
}

export class NameLayer {
  readonly #host: HTMLElement;
  /** The element of each name and the opacity it has: to set a style again costs time in each frame. */
  readonly #layers = new Map<MapName, { element: HTMLElement; opacity: number }>();

  constructor(host: HTMLElement) {
    this.#host = host;
  }

  /**
   * At rest the names stand on whole pixels of the screen, and so does a name that comes: the browser keeps the picture of
   * the first place, and one between two pixels stays soft.
   */
  draw(view: View, names: ReadonlyMap<MapName, Fade>, isAtRest: boolean): void {
    for (const [name, { element }] of this.#layers) {
      if (names.has(name)) continue;
      element.remove();
      this.#layers.delete(name);
    }
    for (const [name, fade] of names) {
      let layer = this.#layers.get(name);
      const steps = isAtRest || layer === undefined || fade.opacity < 1 ? devicePixelRatio : 100;
      if (layer === undefined) {
        layer = { element: createName(name), opacity: 1 };
        this.#layers.set(name, layer);
        this.#host.append(layer.element);
      }
      const { left, top } = toScreen(view, name.x, name.y);
      layer.element.style.transform = `translate(${Math.round(left * steps) / steps}px, ${Math.round(top * steps) / steps}px)`;
      if (layer.opacity === fade.opacity) continue;
      layer.opacity = fade.opacity;
      layer.element.style.opacity = String(fade.opacity);
    }
  }
}
