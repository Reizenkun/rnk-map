/**
 * Chooses which names a view shows. The important ones get their place first, no two overlap, and the name of one street
 * keeps its distance to the next. A new name fades in and an old one fades out.
 */
import type { NameData, PlaceKind, PostalCode } from '../data/name-files.ts';
import { toScreen, type View } from '../view/view.ts';
import { Fade } from './fade.ts';
import type { Language } from './language.ts';

type NameKind = PlaceKind | 'road' | 'postal';

interface NameStyle {
  readonly weight: number;
  readonly sizePx: number;
  readonly lineHeightPx: number;
  /** The size at `LARGE_ZOOM`, as a multiple of `sizePx`. */
  readonly growth: number;
  /** The names of this kind are in capitals, with this space after each letter as a multiple of `sizePx`. */
  readonly spacing?: number;
  /** The names with a lower rank get their place first. */
  readonly rank: number;
}

/** The size of each kind of name. The colours are in the style sheet. */
export const NAME_STYLES: Readonly<Record<NameKind, NameStyle>> = {
  city: { weight: 600, sizePx: 17, lineHeightPx: 21, growth: 1.3, rank: 0 },
  town: { weight: 600, sizePx: 13.5, lineHeightPx: 17, growth: 1.5, rank: 1 },
  water: { weight: 500, sizePx: 12, lineHeightPx: 14, growth: 1.5, rank: 2 },
  district: { weight: 700, sizePx: 10.5, lineHeightPx: 14, growth: 1.4, spacing: 0.16, rank: 2.5 },
  nature: { weight: 500, sizePx: 11.5, lineHeightPx: 14, growth: 1.5, rank: 3 },
  place: { weight: 500, sizePx: 11.5, lineHeightPx: 14, growth: 1.5, rank: 3 },
  road: { weight: 500, sizePx: 10.5, lineHeightPx: 13, growth: 2.2, rank: 10 },
  postal: { weight: 500, sizePx: 10, lineHeightPx: 11, growth: 1.6, rank: 100 },
};
/**
 * From this zoom on each postal code stands on the map that has room there. Farther away the codes keep a distance around
 * them, which grows by so many pixels with each step of the zoom: some of them show where the others are.
 */
const POSTAL_ZOOM = 4;
const POSTAL_GAP_PX = 10;
/** The names of districts go at this zoom: nearer than this the view holds only a few streets. */
const DISTRICT_ZOOM = 5.75;
/** Between these zooms the names grow. */
const SMALL_ZOOM = 4.75;
export const LARGE_ZOOM = 7;
/** The name of a street grows up to this share of the width of its road. */
const ROAD_SHARE = 0.8;
/** A longer name breaks into lines, except that of a city. Capitals with their spaces need more room. */
const LINE_LETTERS = 16;
const LINE_CAPITALS = 12;
/** A name starts this many pixels outside the box, so it does not pop up at the edge. */
const MARGIN_PX = 100;
/** The pixels between two names of one street. Larger names stand farther apart, but not as much as they grow. */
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
  /** The width at the size of `NAME_STYLES`. */
  readonly widthPx: number;
  /** The width of the road under the name in metres. */
  readonly roadM: number;
  readonly rank: number;
}

/** How large a name is in a view, as a multiple of its size in `NAME_STYLES`. */
export function growthOf({ kind, roadM }: Pick<MapName, 'kind' | 'roadM'>, { zoom, scaleY }: View): number {
  const { growth, sizePx } = NAME_STYLES[kind];
  const share = Math.min(1, Math.max(0, (zoom - SMALL_ZOOM) / (LARGE_ZOOM - SMALL_ZOOM)));
  return Math.max(1, Math.min(growth ** share, (roadM * scaleY * ROAD_SHARE) / sizePx));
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

function wrap(text: string, most: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= most) lines[lines.length - 1] = `${last} ${word}`;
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
    const { rank, sizePx, spacing } = NAME_STYLES[kind];
    const name = spacing === undefined ? language.nameOf(text) : language.nameOf(text).toUpperCase();
    const lines = kind === 'city' ? [name] : wrap(name, spacing === undefined ? LINE_LETTERS : LINE_CAPITALS);
    const widthOf = (line: string): number => measure(fontOf(kind), line) + line.length * sizePx * (spacing ?? 0);
    return {
      kind,
      street: null,
      x,
      y,
      angle: 0,
      fromZoom: zoom,
      untilZoom: kind === 'district' ? Math.min(until, DISTRICT_ZOOM) : until,
      lines,
      widthPx: Math.max(...lines.map(widthOf)) + 6,
      roadM: Infinity,
      rank: rank * 100 + zoom,
    };
  });
  const streets = data.streets.map((text) => {
    const name = language.nameOf(text);
    return { lines: [name], widthPx: measure(fontOf('road'), name) + 8 };
  });
  const spots = data.spots.map(([street, x, y, angle, zoom, roadClass, roadM = Infinity]): MapName => {
    const rank = (NAME_STYLES.road.rank + roadClass) * 100 + zoom;
    const zooms = { fromZoom: zoom, untilZoom: Infinity };
    return { kind: 'road', street, x, y, angle, ...zooms, ...streets[street], roadM, rank };
  });
  return [...places, ...spots].sort((a, b) => a.rank - b.rank);
}

/** A postal code as a name of the map. It comes after all others, so it takes only the room that is left. */
export function postalNameOf([code, x, y]: PostalCode, measure: MeasureText): MapName {
  const rank = NAME_STYLES.postal.rank * 100;
  const zooms = { fromZoom: 0, untilZoom: Infinity };
  const widthPx = measure(fontOf('postal'), code) + 6;
  return { kind: 'postal', street: null, x, y, angle: 0, ...zooms, lines: [code], widthPx, roadM: Infinity, rank };
}

/** The room of a name. A slanting one takes a row of small boxes, so two names can cross at a corner. */
function boxesOf(name: MapName, { left, top }: Spot, growth: number, zoom: number): NameBox[] {
  const widthPx = name.widthPx * growth;
  if (name.angle === 0) {
    const gap = 2 + (name.kind === 'postal' ? Math.max(0, POSTAL_ZOOM - zoom) * POSTAL_GAP_PX : 0);
    const halfHeight = (NAME_STYLES[name.kind].lineHeightPx * name.lines.length * growth) / 2 + gap;
    return [{ left, top, halfWidth: widthPx / 2 + gap, halfHeight }];
  }
  const angle = (name.angle * Math.PI) / 180;
  const count = Math.max(1, Math.round(name.widthPx / SLANT_BOX_PX));
  return Array.from({ length: count }, (_, i) => {
    const along = ((i + 0.5) / count - 0.5) * widthPx;
    const middle = { left: left + along * Math.cos(angle), top: top + along * Math.sin(angle) };
    return { ...middle, halfWidth: 9 * growth, halfHeight: 8 * growth };
  });
}

function isOverlap(a: NameBox, b: NameBox): boolean {
  return Math.abs(a.left - b.left) < a.halfWidth + b.halfWidth && Math.abs(a.top - b.top) < a.halfHeight + b.halfHeight;
}

/** The names of a view, in the order of `names`. `isShown` tells those of the view before. */
export function chooseNames(names: readonly MapName[], view: View, isShown: (name: MapName) => boolean): Set<MapName> {
  const taken: NameBox[] = [];
  const streets = new Map<number, Spot[]>();
  const chosen = new Set<MapName>();
  for (const name of names) {
    if (chosen.size >= MOST_NAMES && name.kind !== 'postal') continue;
    if (view.zoom < name.fromZoom - (isShown(name) ? ZOOM_SLACK : 0) || view.zoom > name.untilZoom) continue;
    const spot = toScreen(view, name.x, name.y);
    if (Math.abs(spot.left - view.width / 2) > view.width / 2 + MARGIN_PX) continue;
    if (Math.abs(spot.top - view.height / 2) > view.height / 2 + MARGIN_PX) continue;
    const growth = growthOf(name, view);
    const others = name.street === null ? [] : (streets.get(name.street) ?? []);
    if (
      others.some(({ left, top }) => Math.hypot(left - spot.left, top - spot.top) < STREET_GAP_PX * Math.sqrt(growth))
    )
      continue;
    const boxes = boxesOf(name, spot, growth, view.zoom);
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
  #codes: readonly MapName[] = [];
  readonly #shown = new Map<MapName, Fade>();
  readonly #shownCodes = new Map<MapName, Fade>();
  /** The view of the last choice, `null` when the codes have changed since. */
  #chosenAt: View | null = null;
  #isFirst = true;

  constructor(names: readonly MapName[]) {
    this.#names = names;
  }

  /** All but the postal codes. */
  get shown(): ReadonlyMap<MapName, Fade> {
    return this.#shown;
  }

  get shownCodes(): ReadonlyMap<MapName, Fade> {
    return this.#shownCodes;
  }

  get isFading(): boolean {
    return [...this.#shown.values(), ...this.#shownCodes.values()].some((fade) => !fade.isOver);
  }

  setCodes(codes: readonly MapName[]): void {
    this.#codes = codes;
    this.#chosenAt = null;
  }

  /** Chooses anew when the view has changed enough, or after any change once the view rests. */
  follow(view: View, isAtRest: boolean): void {
    const last = this.#chosenAt;
    if (last !== null && (isAtRest ? last === view : !isFarFrom(last, view))) return;
    this.#chosenAt = view;
    const chosen = chooseNames([...this.#names, ...this.#codes], view, (name) => this.#shown.get(name)?.to === 1);
    for (const shown of [this.#shown, this.#shownCodes]) {
      for (const [name, fade] of shown) fade.turn(chosen.has(name) ? 1 : 0);
    }
    for (const name of chosen) {
      const shown = name.kind === 'postal' ? this.#shownCodes : this.#shown;
      // The names of the first picture are there at once.
      if (!shown.has(name)) shown.set(name, new Fade(this.#isFirst ? 1 : 0, 1));
    }
    this.#isFirst = false;
  }

  /** One frame of every fade. A name that has faded out leaves. */
  step(nowMs: number): void {
    for (const shown of [this.#shown, this.#shownCodes]) {
      for (const [name, fade] of shown) {
        if (!fade.isOver) fade.step(nowMs);
        if (fade.isOver && fade.to === 0) shown.delete(name);
      }
    }
  }
}

function isFarFrom(last: View, view: View): boolean {
  if (last.width !== view.width || last.height !== view.height) return true;
  const movedPx = Math.hypot((view.x - last.x) * view.scaleX, (view.y - last.y) * view.scaleY);
  return Math.abs(last.zoom - view.zoom) > CHOICE_ZOOM || movedPx > CHOICE_MOVE_PX;
}
