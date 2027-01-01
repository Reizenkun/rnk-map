/** Reads the colours of the canvas from the CSS variables: a canvas does not follow the styles of the page by itself. */
import { COLOURS } from './paint.ts';

/** Red, green, blue and opacity, each from 0 to 1. */
export type Colour = readonly [red: number, green: number, blue: number, alpha: number];
/** By their names. They are multiplied by their opacity, as WebGL mixes them. */
export type Colours = ReadonlyMap<string, Colour>;

/** A colour of CSS. A text that is no colour gives black. */
export function parseColour(context: CanvasRenderingContext2D, value: string): Colour {
  context.fillStyle = '#000';
  context.fillStyle = value;
  // The context answers each colour as `#rrggbb` or `rgba(r, g, b, a)`, whatever form it was given in.
  const text = context.fillStyle;
  const numbers = text.startsWith('#')
    ? [1, 3, 5].map((at) => Number.parseInt(text.slice(at, at + 2), 16))
    : (text.match(/[\d.]+/g) ?? []).map(Number);
  const [red = 0, green = 0, blue = 0, alpha = 1] = numbers;
  return [red / 255, green / 255, blue / 255, alpha];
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
      const [red, green, blue, alpha] = parseColour(context, value);
      return [name, [red * alpha, green * alpha, blue * alpha, alpha]];
    }),
  );
}
