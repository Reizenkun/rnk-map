/**
 * RNK Map as a layer for Leaflet. It takes the Leaflet of the page and brings none of its own.
 *
 * The layer reads the scale from the map, so it fits each map whose places are `[y, x]` in metres of the game, whatever its
 * zooms and its `L.Transformation` are.
 */
import type * as Leaflet from 'leaflet';
import type { MapOptions, Point, Route, Theme } from './api.ts';
import { filesOf } from './data/files.ts';
import { LanguageChoice } from './names/language.ts';
import { planRoute, routeOf } from './routes/planner.ts';
import { Drawing } from './view/drawing.ts';
import { Ready } from './view/ready.ts';
import { showError } from './view/show-error.ts';
import { zoomOf, type View } from './view/view.ts';

export type * from './api.ts';
export type LayerOptions = Pick<MapOptions, 'dataUrl' | 'theme' | 'language'>;

export interface RnkMapLayer extends Leaflet.Layer {
  /** Settles when the first picture is on the map. Fails when a file or WebGL2 is missing. */
  readonly ready: Promise<void>;
  /** Reads the colours again too: call it after a change of the CSS variables. */
  setTheme(theme: Theme): void;
  setLanguage(language: string): Promise<void>;
  /** The fastest way by road, or `null` when no road leads there. */
  findRoute(from: Point, to: Point): Promise<Route | null>;
  /** Shows a route under the names of the map. `null` removes it. */
  setRoute(route: Pick<Route, 'points'> | null): void;
}

/** The time of the zoom in the style sheet of Leaflet. */
const ZOOM_MS = 250;

/** The curve of that zoom, `cubic-bezier(0, 0, 0.25, 1)`, at a share of the time from 0 to 1. */
function zoomEase(share: number): number {
  if (share <= 0) return 0;
  // The curve gives the time and the way for a number t. Look for the t of this time (Newton).
  let t = 1;
  for (let i = 0; i < 8; i += 1) t -= (0.75 * t ** 2 + 0.25 * t ** 3 - share) / (1.5 * t + 0.75 * t ** 2);
  return t * t * (3 - 2 * t);
}

/** What a map shows when it has this middle and this zoom. */
function viewOf(L: typeof Leaflet, map: Leaflet.Map, center: Leaflet.LatLng, zoom: number): View {
  const size = map.getSize();
  // Two places far apart give the scale on both axes.
  const [origin, far] = [map.project(L.latLng(0, 0), zoom), map.project(L.latLng(1000, 1000), zoom)];
  const [scaleX, scaleY] = [Math.abs(far.x - origin.x) / 1000, Math.abs(far.y - origin.y) / 1000];
  return { x: center.lng, y: center.lat, zoom: zoomOf(scaleY), scaleX, scaleY, width: size.x, height: size.y };
}

export function createLeafletLayer(L: typeof Leaflet, options: LayerOptions = {}): RnkMapLayer {
  const files = filesOf(options.dataUrl);

  class Layer extends L.Layer implements RnkMapLayer {
    readonly #ready = new Ready();
    readonly #language = new LanguageChoice(files, options.language ?? 'en', (language) =>
      this.#drawing?.setLanguage(language),
    );
    #theme: Theme = options.theme ?? 'dark';
    #line: { x: number[]; y: number[] } = { x: [], y: [] };
    #map: Leaflet.Map | null = null;
    #panes: HTMLElement[] = [];
    #drawing: Drawing | null = null;
    #frameId = 0;

    get ready(): Promise<void> {
      return this.#ready.promise;
    }

    onAdd(map: Leaflet.Map): this {
      this.#map = map;
      map.getContainer().classList.add('rnk-map');
      map.getContainer().dataset.rnkTheme = this.#theme;
      // The ground is under the tiles of other layers, the names are over the lines and under the markers.
      const paneOf = (name: string, order: number): HTMLElement => {
        const pane = L.DomUtil.create('div', `leaflet-pane ${name}`, map.getPane('mapPane'));
        pane.style.zIndex = String(order);
        return pane;
      };
      this.#panes = [paneOf('rnk-map-ground', 150), paneOf('rnk-map-names', 450)];
      const [ground, names] = this.#panes;
      this.#drawing = new Drawing({
        ground,
        names,
        files,
        language: this.#language.first,
        onSettled: (error) => {
          if (error !== null) showError(map.getContainer(), error);
          this.#ready.settle(error);
        },
      });
      this.#drawing.setRoute(this.#line);
      this.#place();
      return this;
    }

    onRemove(map: Leaflet.Map): this {
      cancelAnimationFrame(this.#frameId);
      this.#drawing?.destroy();
      this.#drawing = null;
      this.#map = null;
      for (const pane of this.#panes) pane.remove();
      this.#panes = [];
      map.getContainer().querySelector('.rnk-map-error')?.remove();
      map.getContainer().classList.remove('rnk-map');
      delete map.getContainer().dataset.rnkTheme;
      return this;
    }

    getEvents(): Record<string, Leaflet.LeafletEventHandlerFn> {
      const place = (): void => this.#place();
      return {
        move: place,
        zoom: place,
        viewreset: place,
        resize: place,
        zoomanim: (event) => this.#zoom(event as Leaflet.ZoomAnimEvent),
      };
    }

    setTheme(theme: Theme): void {
      this.#theme = theme;
      if (this.#map !== null) this.#map.getContainer().dataset.rnkTheme = theme;
      this.#drawing?.repaint();
    }

    setLanguage(language: string): Promise<void> {
      return this.#language.set(language);
    }

    async findRoute(from: Point, to: Point): Promise<Route | null> {
      const plan = await planRoute(files, from, to);
      return plan === null ? null : routeOf(plan, this.#language.current);
    }

    setRoute(route: Pick<Route, 'points'> | null): void {
      const points = route?.points ?? [];
      this.#line = { x: points.map(({ x }) => x), y: points.map(({ y }) => y) };
      this.#drawing?.setRoute(this.#line);
      this.#place();
    }

    /** Draws what the map shows now. */
    #place(): void {
      const map = this.#map;
      if (map === null) return;
      cancelAnimationFrame(this.#frameId);
      const size = map.getSize();
      const center = map.containerPointToLatLng(size.divideBy(2));
      // Leaflet moves the panes in a drag, and the canvas stands still in the box of the map.
      const corner = map.containerPointToLayerPoint([0, 0]);
      for (const pane of this.#panes) {
        L.DomUtil.setPosition(pane, corner);
        pane.style.width = `${size.x}px`;
        pane.style.height = `${size.y}px`;
      }
      this.#drawing?.place(viewOf(L, map, center, map.getZoom()));
    }

    /** Leaflet moves its tiles and markers to a new zoom by a CSS transition. The canvas draws each step of the same way. */
    #zoom({ center, zoom }: Leaflet.ZoomAnimEvent): void {
      const map = this.#map;
      if (map === null) return;
      cancelAnimationFrame(this.#frameId);
      const from = viewOf(L, map, map.containerPointToLatLng(map.getSize().divideBy(2)), map.getZoom());
      const to = viewOf(L, map, L.latLng(center), zoom);
      let startMs: number | null = null;
      const step = (nowMs: number): void => {
        startMs ??= nowMs;
        const share = Math.min(1, (nowMs - startMs) / ZOOM_MS);
        this.#drawing?.place(viewBetween(from, to, zoomEase(share)));
        if (share < 1) this.#frameId = requestAnimationFrame(step);
      };
      this.#frameId = requestAnimationFrame(step);
    }
  }

  return new Layer();
}

/** A CSS transition changes the scale and the shift of a picture evenly. This is the view of such a picture. */
function viewBetween(from: View, to: View, share: number): View {
  const mix = (a: number, b: number): number => a + (b - a) * share;
  const [scaleX, scaleY] = [mix(from.scaleX, to.scaleX), mix(from.scaleY, to.scaleY)];
  return {
    ...to,
    x: mix(from.scaleX * from.x, to.scaleX * to.x) / scaleX,
    y: mix(from.scaleY * from.y, to.scaleY * to.y) / scaleY,
    zoom: zoomOf(scaleY),
    scaleX,
    scaleY,
  };
}
