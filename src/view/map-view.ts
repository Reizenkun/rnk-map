/** The map of `createMap`: it joins the camera, the drawing, the markers, the player and the routes. */
import type {
  MapOptions,
  MapView,
  Marker,
  NearestPostal,
  Player,
  Point,
  Postal,
  PostalMode,
  Progress,
  Route,
  Theme,
  Zone,
} from '../api.ts';
import { filesOf, type MapFiles } from '../data/files.ts';
import { Zones } from '../ground/zones.ts';
import { LanguageChoice } from '../names/language.ts';
import { PostalCodes } from '../names/postals.ts';
import { findRoute, planRoute, routeOf } from '../routes/planner.ts';
import { Camera } from './camera.ts';
import { Drawing } from './drawing.ts';
import { Gestures } from './gestures.ts';
import { Markers } from './markers.ts';
import { Motion } from './motion.ts';
import { Navigation } from './navigation.ts';
import { PlayerGlide } from './player.ts';
import { Ready } from './ready.ts';
import { showError } from './show-error.ts';

/** The handlers of one event. */
class Handlers<T> {
  readonly #handlers = new Set<(value: T) => void>();

  add(handler: (value: T) => void): () => void {
    this.#handlers.add(handler);
    return () => this.#handlers.delete(handler);
  }

  call(value: T): void {
    for (const handler of [...this.#handlers]) handler(value);
  }
}

function layerIn(parent: HTMLElement, name: string): HTMLElement {
  const element = document.createElement('div');
  element.className = name;
  parent.append(element);
  return element;
}

export class RnkMapView implements MapView {
  readonly #ready = new Ready();
  readonly #element: HTMLElement;
  readonly #box: HTMLElement;
  readonly #files: MapFiles;
  readonly #drawing: Drawing;
  readonly #markers: Markers;
  readonly #zones = new Zones();
  readonly #gestures: Gestures;
  readonly #resizes: ResizeObserver;
  readonly #camera: Camera;
  readonly #motion: Motion;
  readonly #player = new PlayerGlide();
  readonly #clicks = new Handlers<Point>();
  readonly #markerClicks = new Handlers<string>();
  readonly #followChanges = new Handlers<boolean>();
  readonly #progress = new Handlers<Progress>();
  readonly #language: LanguageChoice;
  readonly #postals: PostalCodes;
  /** Counts the changes of the route: a `navigateTo` that finds its route after a newer one changes nothing. */
  #navigationCall = 0;
  #navigation: Navigation | null = null;
  /** The points of a `fitBounds` that came before the map had a size. */
  #pendingFit: readonly Point[] | null = null;
  #frameId = 0;
  #isPlaced = false;
  #isDestroyed = false;

  constructor(element: HTMLElement, options: MapOptions) {
    this.#element = element;
    element.classList.add('rnk-map');
    element.dataset.rnkTheme = options.theme ?? 'dark';
    this.#box = layerIn(element, 'rnk-map-box');
    this.#files = filesOf(options.dataUrl, options.cayoPerico);
    this.#language = new LanguageChoice(this.#files, options.language ?? 'en', (language) =>
      this.#drawing.setLanguage(language),
    );
    this.#postals = new PostalCodes(this.#files, () => this.#language.current);
    const layers = ['ground', 'names', 'markers', 'hovers'];
    const [ground, names, markers, hover] = layers.map((name) => layerIn(this.#box, `rnk-map-${name}`));
    // They come with the first picture.
    markers.remove();
    this.#drawing = new Drawing({
      ground,
      names,
      hover,
      box: this.#box,
      files: this.#files,
      postals: options.postals ?? 'off',
      codes: this.#postals,
      zones: this.#zones,
      language: this.#language.first,
      onOpen: (error) => {
        // After a lost context they are still there.
        if (!markers.isConnected) hover.before(markers);
        showError(this.#box, error);
        this.#ready.settle(error);
      },
    });
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.#markers = new Markers(markers, () => reducedMotion.matches);
    this.#camera = new Camera(options.cayoPerico);
    this.#motion = new Motion(this.#camera, () => reducedMotion.matches || !this.#drawing.isOpen);
    this.#gestures = this.#createGestures();

    if (options.center !== undefined || options.zoom !== undefined) {
      this.#camera.show({ ...this.#camera.look, ...options.center, zoom: options.zoom ?? this.#camera.look.zoom });
    }
    // The observer also tells the first size, before the next picture of the page.
    this.#resizes = new ResizeObserver(() => this.#resize());
    this.#resizes.observe(this.#box);
    this.#resize();
    if (element.clientWidth > 0 && element.clientHeight === 0) {
      console.warn('RNK Map: the element of the map has no height. Give it one in your CSS.', element);
    }
  }

  get ready(): Promise<void> {
    return this.#ready.promise;
  }

  getView(): { center: Point; zoom: number } {
    const { x, y, zoom } = this.#camera.look;
    return { center: { x, y }, zoom };
  }

  setView({ x, y }: Point, zoom?: number): void {
    this.setFollow(false);
    this.#pendingFit = null;
    this.#motion.glideTo({ x, y, zoom: zoom ?? this.#motion.aim.zoom });
    this.#wake();
  }

  fitBounds(points: readonly Point[]): void {
    this.setFollow(false);
    if (this.#hasSize()) this.#motion.glideTo(this.#camera.fit(points));
    else this.#pendingFit = points;
    this.#wake();
  }

  setMarker(id: string, marker: Marker | null): void {
    this.#markers.set(id, marker);
    this.#wake();
  }

  setZone(id: string, zone: Zone | null): void {
    this.#zones.set(id, zone);
    this.#wake();
  }

  setPlayer(player: Player | null): void {
    this.#player.move(player, performance.now());
    this.#wake();
    this.#tellProgress();
  }

  setFollow(enabled: boolean): void {
    if (enabled === this.#motion.isFollowing) return;
    this.#motion.follow(enabled);
    this.#followChanges.call(enabled);
    this.#wake();
  }

  findRoute(from: Point, to: Point): Promise<Route | null> {
    return findRoute(this.#files, from, to, () => this.#language.current);
  }

  nearestPostal(point: Point): Promise<NearestPostal | null> {
    return this.#postals.nearest(point);
  }

  findPostal(code: string | number): Promise<Postal | null> {
    return this.#postals.find(code);
  }

  searchPostals(start: string): Promise<Postal[]> {
    return this.#postals.search(start);
  }

  setPostal(code: string | number, place?: Point | null): void {
    this.#postals.set(code, place);
    this.#drawing.renewPostals();
  }

  setRoute(route: Pick<Route, 'points'> | null): void {
    this.#navigationCall += 1;
    this.#navigation = null;
    const points = route?.points ?? [];
    this.#drawing.setRoute({ x: points.map(({ x }) => x), y: points.map(({ y }) => y) });
    this.#wake();
  }

  async navigateTo(target: Point | null): Promise<Route | null> {
    this.setRoute(null);
    if (target === null) return null;
    const call = this.#navigationCall;
    const player = this.#player.last;
    if (player === null) throw new Error('RNK Map: call setPlayer before navigateTo');
    const plan = await planRoute(this.#files, player, target);
    if (plan === null || plan.length === 0) return null;
    if (call === this.#navigationCall && !this.#isDestroyed) {
      this.#navigation = new Navigation(this.#files, { ...target }, plan);
      this.#wake();
      // The player can stand still for a long time, so the page hears of the first progress now.
      this.#tellProgress();
    }
    return routeOf(plan, this.#language.current);
  }

  setTheme(theme: Theme): void {
    if (this.#isDestroyed) return;
    this.#element.dataset.rnkTheme = theme;
    this.#drawing.repaint();
  }

  setLanguage(language: string): Promise<void> {
    return this.#language.set(language);
  }

  setPostals(mode: PostalMode): void {
    this.#drawing.setPostals(mode);
  }

  onClick(handler: (point: Point) => void): () => void {
    return this.#clicks.add(handler);
  }

  onMarkerClick(handler: (id: string) => void): () => void {
    return this.#markerClicks.add(handler);
  }

  onFollowChange(handler: (enabled: boolean) => void): () => void {
    return this.#followChanges.add(handler);
  }

  onProgress(handler: (progress: Progress) => void): () => void {
    return this.#progress.add(handler);
  }

  destroy(): void {
    if (this.#isDestroyed) return;
    this.#isDestroyed = true;
    cancelAnimationFrame(this.#frameId);
    this.#resizes.disconnect();
    this.#gestures.destroy();
    this.#drawing.destroy();
    this.#navigation = null;
    this.#box.remove();
    if (this.#isPlaced) this.#element.style.position = '';
    this.#element.classList.remove('rnk-map');
    delete this.#element.dataset.rnkTheme;
    this.#ready.settle(null);
  }

  #tellProgress(): void {
    const player = this.#player.last;
    if (player === null || this.#navigation === null) return;
    const progress = this.#navigation.move(player, performance.now(), this.#language.current);
    if (progress.arrived) this.setRoute(null);
    this.#progress.call(progress);
  }

  #createGestures(): Gestures {
    return new Gestures(this.#box, {
      onPress: () => this.#motion.stop(),
      onDragStart: () => this.setFollow(false),
      onPan: (dx, dy) => {
        this.#camera.panBy(dx, dy);
        this.#wake();
      },
      onZoom: (left, top, steps) => {
        this.#motion.zoomBy(left, top, steps);
        this.#wake();
      },
      onPinch: (left, top, steps) => {
        this.#camera.zoomAround(left, top, this.#camera.look.zoom + steps);
        this.#wake();
      },
      onRelease: (speedX, speedY) => {
        this.#motion.run(speedX, speedY);
        this.#wake();
      },
      onClick: (left, top, target) => {
        const id = this.#markers.idOf(target);
        if (id === null) this.#clicks.call(this.#camera.toWorld(left, top));
        else this.#markerClicks.call(id);
      },
    });
  }

  #hasSize(): boolean {
    return this.#camera.view.width > 0 && this.#camera.view.height > 0;
  }

  #resize(): void {
    // A CSS reset of the page can be stronger than the style sheet of the map.
    if (getComputedStyle(this.#element).position === 'static') {
      this.#element.style.position = 'relative';
      this.#isPlaced = true;
    }
    this.#camera.resize(this.#box.clientWidth, this.#box.clientHeight);
    if (this.#hasSize() && this.#pendingFit !== null) {
      this.#camera.show(this.#camera.fit(this.#pendingFit));
      this.#pendingFit = null;
    }
    // In the same picture of the page: a frame later the canvas would show stretched.
    this.#draw();
  }

  /** Asks for a frame. While nothing moves, there are none. */
  #wake(): void {
    if (this.#frameId === 0 && !this.#isDestroyed) this.#frameId = requestAnimationFrame(this.#frame);
  }

  readonly #frame = (nowMs: number): void => {
    this.#frameId = 0;
    const isPlayerMoving = this.#player.step(nowMs);
    const isCameraMoving = this.#motion.step(nowMs, this.#player.pose);
    if (this.#navigation !== null && this.#player.pose !== null) {
      this.#drawing.setRoute(this.#navigation.lineFrom(this.#player.pose));
    }
    this.#draw();
    if (isPlayerMoving || isCameraMoving) this.#wake();
  };

  #draw(): void {
    const { view } = this.#camera;
    if (view.width === 0 || view.height === 0) return;
    this.#drawing.place(view);
    this.#markers.place(view, this.#drawing.pixelRatio);
    this.#markers.placePlayer(view, this.#player.pose);
    // For the styles of the page. The browser reads them again only when the whole number changes.
    const zoom = String(Math.floor(this.#camera.look.zoom));
    if (this.#box.dataset.zoom !== zoom) this.#box.dataset.zoom = zoom;
  }
}
