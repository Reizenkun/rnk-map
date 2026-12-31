/** Reads the colours of the canvas from the CSS variables: a canvas does not follow the styles of the page by itself. */
import { COLOURS } from './paint.ts';

/** Red, green, blue and opacity, each from 0 to 1. The colours are multiplied by the opacity, as WebGL mixes them. */
export type Colour = readonly [red: number, green: number, blue: number, alpha: number];
export type Colours = ReadonlyMap<string, Colour>;

/** A 2D context answers each colour as `#rrggbb` or `rgba(r, g, b, a)`, whatever form it was given in. */
function parse(text: string): Colour {
  const numbers = text.startsWith('#')
    ? [1, 3, 5].map((at) => Number.parseInt(text.slice(at, at + 2), 16))
    : (text.match(/[\d.]+/g) ?? []).map(Number);
  const [red = 0, green = 0, blue = 0, alpha = 1] = numbers;
  return [(red / 255) * alpha, (green / 255) * alpha, (blue / 255) * alpha, alpha];
}

/** The colours at `element` now. Fails when the style sheet of the map is not in the page. */
export function readColours(element: Element): Colours {
  const style = getComputedStyle(element);
  const context = document.createElement('canvas').getContext('2d')!;
  return new Map(
    COLOURS.map((name) => {
      const value = style.getPropertyValue(`--rnk-map-${name}`).trim();
      if (value === '')
        throw new Error('RNK Map has no colours: add rnk-map.css to the page, or wait until it is loaded');
      context.fillStyle = '#000';
      context.fillStyle = value;
      return [name, parse(context.fillStyle)];
    }),
  );
}
