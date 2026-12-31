/**
 * Chooses which names a view shows. The important ones get their place first, no two overlap, and the name of one street
 * keeps its distance to the next. A new name fades in and an old one fades out.
 */
import type { NameData, PlaceKind } from '../data/name-files.ts';
import { toScreen, type View } from '../view/view.ts';
import { Fade } from './fade.ts';
import type { Language } from './language.ts';

type NameKind = PlaceKind | 'road';

/** The size of each kind of name. The names with a lower rank get their place first. The colours are in the style sheet. */
export const NAME_STYLES: Readonly<
  Record<NameKind, { weight: number; sizePx: number; lineHeightPx: number; rank: number }>
> = {
  city: { weight: 600, sizePx: 17, lineHeightPx: 21, rank: 0 },
  town: { weight: 600, sizePx: 13.5, lineHeightPx: 17, rank: 1 },
  water: { weight: 500, sizePx: 12, lineHeightPx: 14, rank: 2 },
  district: { weight: 600, sizePx: 11.5, lineHeightPx: 14, rank: 2.5 },
  nature: { weight: 500, sizePx: 11.5, lineHeightPx: 14, rank: 3 },
  place: { weight: 500, sizePx: 11.5, lineHeightPx: 14, rank: 3 },
  road: { weight: 500, sizePx: 10.5, lineHeightPx: 13, rank: 10 },
};
/** A longer name breaks into lines, except that of a city. */
const LINE_LETTERS = 16;
/** A name starts this many pixels outside the box, so it does not pop up at the edge. */
const MARGIN_PX = 100;
/** The pixels between two names of one street. */
const STREET_GAP_PX = 230;
const MOST_NAMES = 70;
/** The view chooses its names anew after this change of the zoom or this many pixels of a move. */
const CHOICE_ZOOM = 0.3;
const CHOICE_MOVE_PX = 90;
/** A shown name stays this far below its zoom, so it does not flicker at the border. */
const ZOOM_SLACK = 0.12;
/** A slanting name takes a row of small boxes, one for each of these many pixels. */
const SLANT_BOX_PX = 16;

/** The width of a text in a font such as `600 17px`. */
export type MeasureText = (font: string, text: string) => number;

export interface MapName {
  readonly kind: NameKind;
  /** The index of the street, or `null` for the name of a place. */
  readonly street: number | null;
  readonly x: number;
  readonly y: number;
  /** The slant in degrees. */
  readonly angle: number;
  readonly fromZoom: number;
  readonly untilZoom: number;
  readonly lines: readonly string[];
  readonly widthPx: number;
  readonly rank: number;
}

/** A place in the box in pixels. */
interface Spot {
  readonly left: number;
  readonly top: number;
}

/** The room that a name takes, by its middle. */
interface NameBox extends Spot {
  readonly halfWidth: number;
  readonly halfHeight: number;
}

function wrap(text: string): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= LINE_LETTERS) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function fontOf(kind: NameKind): string {
  return `${NAME_STYLES[kind].weight} ${NAME_STYLES[kind].sizePx}px`;
}

/** All names in one language, the most important first. */
export function namesOf(data: NameData, language: Language, measure: MeasureText): MapName[] {
  const places = data.places.map(({ kind, text, x, y, zoom, until = Infinity }): MapName => {
    const name = language.nameOf(text);
    const lines = kind === 'city' ? [name] : wrap(name);
    const widthPx = Math.max(...lines.map((line) => measure(fontOf(kind), line))) + 6;
    const rank = NAME_STYLES[kind].rank * 100 + zoom;
    return { kind, street: null, x, y, angle: 0, fromZoom: zoom, untilZoom: until, lines, widthPx, rank };
  });
  const streets = data.streets.map((text) => {
    const name = language.nameOf(text);
    return { lines: [name], widthPx: measure(fontOf('road'), name) + 8 };
  });
  const spots = data.spots.map(([street, x, y, angle, zoom, roadClass]): MapName => {
    const rank = (NAME_STYLES.road.rank + roadClass) * 100 + zoom;
    return { kind: 'road', street, x, y, angle, fromZoom: zoom, untilZoom: Infinity, ...streets[street], rank };
  });
  return [...places, ...spots].sort((a, b) => a.rank - b.rank);
}

/** The room of a name. A slanting one takes a row of small boxes, so two names can cross at a corner. */
function boxesOf(name: MapName, { left, top }: Spot): NameBox[] {
  if (name.angle === 0) {
    const halfHeight = (NAME_STYLES[name.kind].lineHeightPx * name.lines.length) / 2 + 2;
    return [{ left, top, halfWidth: name.widthPx / 2 + 2, halfHeight }];
  }
  const angle = (name.angle * Math.PI) / 180;
  const count = Math.max(1, Math.round(name.widthPx / SLANT_BOX_PX));
  return Array.from({ length: count }, (_, i) => {
    const along = ((i + 0.5) / count - 0.5) * name.widthPx;
    return { left: left + along * Math.cos(angle), top: top + along * Math.sin(angle), halfWidth: 9, halfHeight: 8 };
  });
}

function isOverlap(a: NameBox, b: NameBox): boolean {
  return Math.abs(a.left - b.left) < a.halfWidth + b.halfWidth && Math.abs(a.top - b.top) < a.halfHeight + b.halfHeight;
}

/** The names of a view. `isShown` tells those of the view before. */
export function chooseNames(names: readonly MapName[], view: View, isShown: (name: MapName) => boolean): Set<MapName> {
  const taken: NameBox[] = [];
  const streets = new Map<number, Spot[]>();
  const chosen = new Set<MapName>();
  for (const name of names) {
    if (chosen.size >= MOST_NAMES) break;
    if (view.zoom < name.fromZoom - (isShown(name) ? ZOOM_SLACK : 0) || view.zoom > name.untilZoom) continue;
    const spot = toScreen(view, name.x, name.y);
    if (Math.abs(spot.left - view.width / 2) > view.width / 2 + MARGIN_PX) continue;
    if (Math.abs(spot.top - view.height / 2) > view.height / 2 + MARGIN_PX) continue;
    const others = name.street === null ? [] : (streets.get(name.street) ?? []);
    if (others.some(({ left, top }) => Math.hypot(left - spot.left, top - spot.top) < STREET_GAP_PX)) continue;
    const boxes = boxesOf(name, spot);
    if (boxes.some((box) => taken.some((other) => isOverlap(box, other)))) continue;
    taken.push(...boxes);
    if (name.street !== null) streets.set(name.street, [...others, spot]);
    chosen.add(name);
  }
  return chosen;
}

/** The names on the screen now, each with its fade. */
export class NameChoice {
  readonly #names: readonly MapName[];
  readonly #shown = new Map<MapName, Fade>();
  /** The view of the last choice. */
  #chosenAt: View | null = null;

  constructor(names: readonly MapName[]) {
    this.#names = names;
  }

  get shown(): ReadonlyMap<MapName, Fade> {
    return this.#shown;
  }

  get isFading(): boolean {
    return [...this.#shown.values()].some((fade) => !fade.isOver);
  }

  /** Chooses anew when the view has changed enough, or after any change once the view rests. */
  follow(view: View, isAtRest: boolean): void {
    const last = this.#chosenAt;
    if (last !== null && (isAtRest ? last === view : !isFarFrom(last, view))) return;
    this.#chosenAt = view;
    const chosen = chooseNames(this.#names, view, (name) => this.#shown.get(name)?.to === 1);
    for (const [name, fade] of this.#shown) fade.turn(chosen.has(name) ? 1 : 0);
    for (const name of chosen) {
      // The names of the first picture are there at once.
      if (!this.#shown.has(name)) this.#shown.set(name, new Fade(last === null ? 1 : 0, 1));
    }
  }

  /** One frame of every fade. A name that has faded out leaves. */
  step(nowMs: number): void {
    for (const [name, fade] of this.#shown) {
      if (!fade.isOver) fade.step(nowMs);
      if (fade.isOver && fade.to === 0) this.#shown.delete(name);
    }
  }
}

function isFarFrom(last: View, view: View): boolean {
  if (last.width !== view.width || last.height !== view.height) return true;
  const movedPx = Math.hypot((view.x - last.x) * view.scaleX, (view.y - last.y) * view.scaleY);
  return Math.abs(last.zoom - view.zoom) > CHOICE_ZOOM || movedPx > CHOICE_MOVE_PX;
}
