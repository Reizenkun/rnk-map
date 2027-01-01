/**
 * RNK Map as a layer for Leaflet. It takes the Leaflet of the page and brings none of its own.
 *
 * The layer reads the scale from the map, so it fits each map whose places are `[y, x]` in metres of the game, whatever its
 * zooms and its `L.Transformation` are.
 */
import type * as Leaflet from 'leaflet';
import type { MapOptions, NearestPostal, Point, Postal, PostalMode, Route, Theme, Zone } from './api.ts';
import { filesOf } from './data/files.ts';
import { Zones } from './ground/zones.ts';
import { LanguageChoice } from './names/language.ts';
import { PostalCodes } from './names/postals.ts';
import { findRoute } from './routes/planner.ts';
import { Drawing } from './view/drawing.ts';
import { Ready } from './view/ready.ts';
import { showError } from './view/show-error.ts';
import { zoomOf, type View } from './view/view.ts';

export type * from './api.ts';
export type LayerOptions = Pick<MapOptions, 'dataUrl' | 'theme' | 'language' | 'postals' | 'cayoPerico'>;

export interface RnkMapLayer extends Leaflet.Layer {
  /** Settles when the first picture is on the map. Fails when a file or WebGL2 is missing. */
  readonly ready: Promise<void>;
  /** Reads the colours again too: call it after a change of the CSS variables. */
  setTheme(theme: Theme): void;
  setLanguage(language: string): Promise<void>;
  setPostals(mode: PostalMode): void;
  /** The fastest way by road, or `null` when no road leads there or both places are at one point of the road. */
  findRoute(from: Point, to: Point): Promise<Route | null>;
  /** The nearest postal code, however far away it is. `null` only when the file has no codes. */
  nearestPostal(point: Point): Promise<NearestPostal | null>;
  findPostal(code: string | number): Promise<Postal | null>;
  searchPostals(start: string): Promise<Postal[]>;
  /** Adds a code to this layer, moves or removes it, as `setPostal` of the map does. */
  setPostal(code: string | number, place?: Point | null): void;
  /** Adds a coloured surface under the names of the map, changes or removes it, as `setZone` of the map does. */
  setZone(id: string, zone: Zone | null): void;
  /** Shows a route under the names of the map. `null` removes it. */
  setRoute(route: Pick<Route, 'points'> | null): void;
}

/** Whether the map counts evenly to the east and to the north. The drawing knows no turned or bent map. */
function isStraight(L: typeof Leaflet, map: Leaflet.Map): boolean {
  const at = (x: number, y: number): Leaflet.Point => map.project(L.latLng(y, x), 0);
  const origin = at(0, 0);
  const [scaleX, scaleY] = [(at(1000, 0).x - origin.x) / 1000, (origin.y - at(0, 1000).y) / 1000];
  const isAt = (x: number, y: number): boolean => {
    const { x: left, y: top } = at(x, y);
    // Half a metre is less than a pixel on most zooms.
    return Math.abs(left - origin.x - x * scaleX) < scaleX / 2 && Math.abs(origin.y - top - y * scaleY) < scaleY / 2;
  };
  return isAt(4000, 8000) && isAt(-4000, 3000) && isAt(2000, -4000);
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
  const files = filesOf(options.dataUrl, options.cayoPerico);

  class Layer extends L.Layer implements RnkMapLayer {
    #ready = new Ready();
    readonly #language = new LanguageChoice(files, options.language ?? 'en', (language) =>
      this.#drawing?.setLanguage(language),
    );
    #theme: Theme = options.theme ?? 'dark';
    #postals: PostalMode = options.postals ?? 'off';
    readonly #codes = new PostalCodes(files, () => this.#language.current);
    readonly #zones = new Zones();
    #line: { x: number[]; y: number[] } = { x: [], y: [] };
    #map: Leaflet.Map | null = null;
    #panes: HTMLElement[] = [];
    #drawing: Drawing | null = null;
    /** Takes the same way as the markers of Leaflet in a zoom: one pixel to the right, or back. */
    #probe: HTMLElement | null = null;
    #frameId = 0;
    #isZooming = false;

    /** Each time on a map has its own. */
    get ready(): Promise<void> {
      return this.#ready.promise;
    }

    onAdd(map: Leaflet.Map): this {
      if (!isStraight(L, map)) {
        const error = new Error(
          'RNK Map: this Leaflet map does not count in metres to the east and to the north. Give it L.CRS.Simple',
        );
        showError(map.getContainer(), error);
        this.#ready.settle(error);
        return this;
      }
      this.#map = map;
      map.getContainer().classList.add('rnk-map');
      map.getContainer().dataset.rnkTheme = this.#theme;
      // The ground is under the tiles of other layers, the names are over the lines and under the markers. The label at the
      // cursor is over the markers and under the popups.
      const paneOf = (name: string, order: number): HTMLElement => {
        const pane = L.DomUtil.create('div', `leaflet-pane ${name}`, map.getPane('mapPane'));
        pane.style.zIndex = String(order);
        return pane;
      };
      this.#panes = [paneOf('rnk-map-ground', 150), paneOf('rnk-map-names', 450), paneOf('rnk-map-hovers', 650)];
      const [ground, names, hover] = this.#panes;
      this.#probe = L.DomUtil.create('div', 'leaflet-zoom-animated', ground);
      this.#drawing = new Drawing({
        ground,
        names,
        hover,
        box: map.getContainer(),
        files,
        postals: this.#postals,
        codes: this.#codes,
        zones: this.#zones,
        // The language can be another one by the time when its file is there.
        language: this.#language.first.then(() => this.#language.current),
        onOpen: (error) => {
          showError(map.getContainer(), error);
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
      this.#ready.settle(null);
      this.#ready = new Ready();
      showError(map.getContainer(), null);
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

    setPostals(mode: PostalMode): void {
      this.#postals = mode;
      this.#drawing?.setPostals(mode);
    }

    nearestPostal(point: Point): Promise<NearestPostal | null> {
      return this.#codes.nearest(point);
    }

    findPostal(code: string | number): Promise<Postal | null> {
      return this.#codes.find(code);
    }

    searchPostals(start: string): Promise<Postal[]> {
      return this.#codes.search(start);
    }

    setPostal(code: string | number, place?: Point | null): void {
      this.#codes.set(code, place);
      this.#drawing?.renewPostals();
    }

    setZone(id: string, zone: Zone | null): void {
      this.#zones.set(id, zone);
      // A zoom draws the zone with its next step. Without one, all zones that come now are in one picture.
      if (this.#isZooming) return;
      cancelAnimationFrame(this.#frameId);
      this.#frameId = requestAnimationFrame(() => this.#place());
    }

    findRoute(from: Point, to: Point): Promise<Route | null> {
      return findRoute(files, from, to, () => this.#language.current);
    }

    setRoute(route: Pick<Route, 'points'> | null): void {
      const points = route?.points ?? [];
      this.#line = { x: points.map(({ x }) => x), y: points.map(({ y }) => y) };
      this.#drawing?.setRoute(this.#line);
      // A zoom draws the route with its next step.
      if (!this.#isZooming) this.#place();
    }

    /** Draws what the map shows now. */
    #place(): void {
      const map = this.#map;
      if (map === null) return;
      this.#isZooming = false;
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

    /**
     * Leaflet moves its tiles and markers to a new zoom by a CSS transition. The canvas draws each step of the same way, up to
     * the `move` of Leaflet at the end.
     */
    #zoom({ center, zoom }: Leaflet.ZoomAnimEvent): void {
      const [map, probe] = [this.#map, this.#probe];
      if (map === null || probe === null) return;
      this.#isZooming = true;
      cancelAnimationFrame(this.#frameId);
      const from = viewOf(L, map, map.containerPointToLatLng(map.getSize().divideBy(2)), map.getZoom());
      const to = viewOf(L, map, L.latLng(center), zoom);
      const leftOf = (): number => new DOMMatrix(getComputedStyle(probe).transform).e;
      const start = Math.round(leftOf());
      probe.style.transform = `translateX(${1 - start}px)`;
      const step = (): void => {
        this.#drawing?.place(viewBetween(from, to, Math.abs(leftOf() - start)));
        this.#frameId = requestAnimationFrame(step);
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
