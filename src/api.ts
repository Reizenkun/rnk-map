/** The public types of RNK Map. */

/** A place in the world of the game, in metres: the same numbers that `GetEntityCoords` gives. */
export interface Point {
  x: number;
  y: number;
  /** The height. Only the search for the nearest road reads it, to tell a bridge from the road below. */
  z?: number;
}

export type Theme = 'light' | 'dark';

/** `hover`: the code of the plot under the cursor, with the nearest street. `always`: the codes stand on the map. */
export type PostalMode = 'off' | 'hover' | 'always';

export interface MapOptions {
  /** The folder that holds `ground.bin`, `labels.json`, `postals.json` and `roads.bin`. Default: the folder `data` beside the library. */
  dataUrl?: string;
  /** The first view. Default: the whole world. */
  center?: Point;
  zoom?: number;
  /** Default: `dark`. */
  theme?: Theme;
  /** `en`, `ru`, or the code of a language file `names.<code>.json` in the data folder. Default: `en`. */
  language?: string;
  /** The postal codes. Default: `off`. */
  postals?: PostalMode;
  /** Shows the island Cayo Perico: its ground, its names and its roads. Without it there is open sea. Default: `false`. */
  cayoPerico?: boolean;
}

export interface Marker extends Point {
  /** The address of an image, or an element of your own. Default: a pin. */
  icon?: string | HTMLElement;
  /** A text under the marker. It is shown as plain text, never as HTML. */
  label?: string;
  /** `hover`: the label is there only while the cursor is on the marker. Default: `always`. */
  labelMode?: 'always' | 'hover';
  /** The colour of the default pin, as in CSS. */
  color?: string;
}

interface ZoneLook {
  /** The name of the zone. It is shown at the cursor, as plain text. */
  label?: string;
  /** As in CSS. Default: the colour of the default pin. */
  color?: string;
  /** How much of the ground the zone covers, from 0 to 1. Default: 0.36 in the dark theme and 0.44 in the light one. */
  opacity?: number;
}

export interface CircleZone extends ZoneLook {
  /** The middle. */
  x: number;
  y: number;
  /** Metres. */
  radius: number;
}

export interface BoxZone extends ZoneLook {
  /** The middle. */
  x: number;
  y: number;
  /** Metres from side to side: the width from west to east, the height from south to north. */
  width: number;
  height: number;
  /** Degrees counter-clockwise. Default: 0. */
  heading?: number;
}

export interface ShapeZone extends ZoneLook {
  /** The corners in their order, three at least. The sides must not cross each other. */
  points: readonly Point[];
}

/** A coloured surface on the ground, over the roads and under the route and the names. */
export type Zone = CircleZone | BoxZone | ShapeZone;

export interface Player extends Point {
  /** Degrees counter-clockwise from north, as `GetEntityHeading` gives them. Without it the player is a dot. */
  heading?: number;
}

/** A postal code. */
export interface Postal {
  code: string;
  /** The place of the code on the map. */
  at: Point;
  /** The nearest street. Empty when there is none within 200 metres. */
  street: string;
}

/** The nearest postal code to a point, with the street at that point. */
export interface NearestPostal extends Postal {
  /** Metres from the point to the code. */
  distance: number;
}

export type TurnKind = 'left' | 'right' | 'slight-left' | 'slight-right' | 'back' | 'exit' | 'merge' | 'arrive';

export interface Turn {
  at: Point;
  /** Metres to the turn. */
  distance: number;
  /** `exit` leaves a motorway, `merge` enters one, `back` is a U-turn, `arrive` is the end of the route. */
  kind: TurnKind;
  /** The street after the turn. Empty when it has no name, or when the player is on it already. */
  street: string;
  /** The turn as a sentence in the language of the map: "Turn left onto Alta St." */
  instruction: string;
}

export interface Route {
  /** Metres by road. */
  distance: number;
  /** Seconds at the usual speed of each kind of road. */
  duration: number;
  /** The line of the route. */
  points: Point[];
  nextTurn: Turn;
}

/** What is left of the way to the target of `navigateTo`. */
export interface Progress {
  distance: number;
  duration: number;
  nextTurn: Turn;
  /** The player is there. The route is gone from the map, and no further progress follows. */
  arrived: boolean;
}

export interface MapView {
  /** Settles when the first picture is on the screen, or when `destroy` was called. Fails when a file or WebGL2 is missing. */
  readonly ready: Promise<void>;
  getView(): { center: Point; zoom: number };
  /** Glides to a place. Zoom 4 shows 3 metres in a pixel, and each step shows half as many. Ends `setFollow`. */
  setView(center: Point, zoom?: number): void;
  /** Glides to the view that shows all points. Ends `setFollow`. */
  fitBounds(points: readonly Point[]): void;
  /** Adds the marker, or changes the one with the same id. `null` removes it. */
  setMarker(id: string, marker: Marker | null): void;
  /** Adds the zone, or changes the one with the same id. `null` removes it. A click on a zone is a click on the map. */
  setZone(id: string, zone: Zone | null): void;
  /** Call it with each new position. The arrow glides from one to the next. `null` removes the player. */
  setPlayer(player: Player | null): void;
  /** Keeps the player in the middle, until the user drags the map. */
  setFollow(enabled: boolean): void;
  /**
   * The fastest way by road. `null` when no road leads there, or when both places are at one point of the road. It changes
   * nothing on the map.
   */
  findRoute(from: Point, to: Point): Promise<Route | null>;
  /** The nearest postal code, however far away it is. `null` only when the file has no codes. */
  nearestPostal(point: Point): Promise<NearestPostal | null>;
  /** Where a postal code is. `null` when there is no such code. */
  findPostal(code: string | number): Promise<Postal | null>;
  /** The codes that start with a text, five at the most. Capitals do not matter. */
  searchPostals(start: string): Promise<Postal[]>;
  /**
   * Adds a code to this map, or moves the one with the same text. `null` removes it. Without a place the code is again as in
   * the file.
   */
  setPostal(code: string | number, place?: Point | null): void;
  /** Shows a route that stays as it is. `null` removes it. Ends `navigateTo`. */
  setRoute(route: Pick<Route, 'points'> | null): void;
  /**
   * Leads the player to a place: the route gets shorter on the way, and a new one is found when the player leaves it.
   * Needs a player. Answers the first route, or `null` as `findRoute` does. `navigateTo(null)` ends it.
   */
  navigateTo(target: Point | null): Promise<Route | null>;
  /** Reads the colours again too: call it after a change of the CSS variables. */
  setTheme(theme: Theme): void;
  setLanguage(language: string): Promise<void>;
  setPostals(mode: PostalMode): void;
  /** A click on the map, but not on a marker. Each `on` function answers a function that removes the handler. */
  onClick(handler: (point: Point) => void): () => void;
  onMarkerClick(handler: (id: string) => void): () => void;
  /** Tells when `setFollow` starts or ends, also when a drag ends it. */
  onFollowChange(handler: (enabled: boolean) => void): () => void;
  onProgress(handler: (progress: Progress) => void): () => void;
  /** Removes the map and gives the video memory back. You can call it at any time and more than once. */
  destroy(): void;
}
