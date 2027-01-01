/**
 * The drawing of the world for one map: the canvas with the ground, the zones and the route, and the names over it. The
 * canvas stands still in the page, and each view is drawn anew. Nothing runs while the view rests.
 */
import type { MapFiles } from '../data/files.ts';
import type { GroundMesh } from '../data/ground-file.ts';
import type { Point, PostalMode } from '../api.ts';
import type { NameData, PostalCode } from '../data/name-files.ts';
import { parseColour, readColours } from '../ground/colours.ts';
import { Renderer } from '../ground/renderer.ts';
import { packZones, type Shape, type Zones } from '../ground/zones.ts';
import { NameChoice, namesOf, postalNamesOf } from '../names/choice.ts';
import type { Language } from '../names/language.ts';
import { NameLayer } from '../names/name-layer.ts';
import { plotText, type PostalCodes } from '../names/postals.ts';
import type { Line } from '../routes/route-line.ts';
import { Hover } from './hover.ts';
import { isSameView, type View } from './view.ts';

/** After a lost context the drawing tries again this many milliseconds after a failure. */
const RETRY_MS = 5000;
/** The view rests when it has not changed for this many milliseconds. */
const REST_MS = 130;
const NO_CODES: readonly PostalCode[] = [];
/** The renderer smooths the edges itself, and an opaque canvas needs no mixing with the page. */
const CONTEXT: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, stencil: false };

export interface DrawingOptions {
  /** The elements for the canvas and for the names. The names come over the canvas. */
  readonly ground: HTMLElement;
  readonly names: HTMLElement;
  /** The element for the label at the cursor, and the one that the cursor moves over. */
  readonly hover: HTMLElement;
  readonly box: HTMLElement;
  readonly files: MapFiles;
  readonly language: Promise<Language>;
  readonly postals: PostalMode;
  readonly codes: PostalCodes;
  readonly zones: Zones;
  /** The first picture is there, or it cannot be drawn. After a lost context the same comes again. */
  onOpen(error: Error | null): void;
}

/** What holds video memory. */
interface Surface {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly renderer: Renderer;
  /** Removes the listeners. */
  readonly listeners: AbortController;
}

export class Drawing {
  readonly #options: DrawingOptions;
  readonly #nameLayer: NameLayer;
  #view: View | null = null;
  #surface: Surface | null = null;
  #route: Pick<Line, 'x' | 'y'> = { x: [], y: [] };
  #isRouteNew = false;
  /** The zones that the graphics card has, `null` when it needs them anew. */
  #zones: readonly Shape[] | null = null;
  /** The zone that the cursor names, as the last picture shows it. */
  #litZone: Shape | undefined;
  /** The language of `setLanguage`, `null` before its first call. */
  #language: Language | null = null;
  #nameData: NameData | null = null;
  #names: NameChoice | null = null;
  #postalMode: PostalMode;
  #codes = NO_CODES;
  /** The codes that stand on the map. */
  #writtenCodes = NO_CODES;
  /** The code and the street at a place, while the codes are on `hover`. */
  #plotAt: ((place: Point) => string) | null = null;
  #hover: Hover | null = null;
  #state: 'waiting' | 'reading' | 'open' | 'over' = 'waiting';
  #hasOpened = false;
  #isAtRest = true;
  #restTimer: ReturnType<typeof setTimeout> | undefined;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #frameId = 0;

  constructor(options: DrawingOptions) {
    this.#options = options;
    this.#postalMode = options.postals;
    this.#nameLayer = new NameLayer(options.names);
    if (!options.ground.isConnected) return;
    // Without the style sheet the box of the map has no size, so no view would come and bring the error to light.
    try {
      readColours(options.ground);
    } catch (error) {
      this.#fail(error);
    }
  }

  /** Whether a picture is on the screen. */
  get isOpen(): boolean {
    return this.#surface !== null;
  }

  /**
   * Draws a view at once, when it, the route or a zone is new. An empty box, as that of a hidden page, keeps the last
   * picture.
   */
  place(view: View): void {
    if (view.width === 0 || view.height === 0) return;
    const isSame = this.#view !== null && isSameView(view, this.#view);
    if (isSame && !this.#isRouteNew && this.#zones === this.#options.zones.sorted) return;
    if (!isSame) this.#view = view;
    if (this.#state === 'waiting') void this.#open();
    if (this.#surface === null) return;
    this.#hover?.follow(view);
    if (isSame) {
      this.#drawGround();
      return;
    }
    this.#isAtRest = false;
    clearTimeout(this.#restTimer);
    this.#restTimer = setTimeout(() => {
      this.#isAtRest = true;
      this.#drawNames();
    }, REST_MS);
    this.#drawGround();
    this.#drawNames();
  }

  /** The line of the route from the next `place` on. */
  setRoute(route: Pick<Line, 'x' | 'y'>): void {
    this.#route = route;
    this.#isRouteNew = true;
  }

  setLanguage(language: Language): void {
    this.#language = language;
    if (this.#nameData === null) return;
    const family = getComputedStyle(this.#options.names).fontFamily;
    const context = document.createElement('canvas').getContext('2d')!;
    const measure = (font: string, text: string): number => {
      context.font = `${font} ${family}`;
      return context.measureText(text).width;
    };
    const names = [...namesOf(this.#nameData, language, measure), ...postalNamesOf(this.#writtenCodes, measure)];
    this.#names = new NameChoice(names);
    this.#drawNames();
  }

  setPostals(mode: PostalMode): void {
    this.#postalMode = mode;
    this.renewPostals();
  }

  /** Reads the codes again: one of them or the mode has changed. */
  renewPostals(): void {
    if (this.#nameData !== null) this.#showPostals().catch(console.error);
  }

  /** Needs the names. The files are read with the first use. */
  async #showPostals(): Promise<void> {
    const { files } = this.#options;
    const mode = this.#postalMode;
    const codes = mode === 'off' ? NO_CODES : await this.#options.codes.list();
    const roads = mode === 'hover' ? await files.roads() : null;
    if (this.#isOver() || mode !== this.#postalMode) return;
    this.#codes = codes;
    this.#plotAt = roads && ((place) => plotText(this.#codes, roads, this.#language!, place));
    this.#renewHover();
    const written = mode === 'always' ? codes : NO_CODES;
    if (written === this.#writtenCodes) return;
    this.#writtenCodes = written;
    this.setLanguage(this.#language!);
  }

  /** The label at the cursor changes, or it is not there any more when nothing can write into it. */
  #renewHover(): void {
    const { box, hover: host, zones } = this.#options;
    if (this.#plotAt === null && zones.sorted.length === 0) {
      this.#hover?.destroy();
      this.#hover = null;
      return;
    }
    this.#hover ??= new Hover(this.#view!, {
      box,
      host,
      textsAt: (place) => ({ zone: zones.at(place)?.label ?? '', plot: this.#plotAt?.(place) ?? '' }),
      onMove: () => {
        if (this.#zoneAtCursor() !== this.#litZone) this.#drawGround();
      },
    });
    this.#hover.follow(this.#view!);
  }

  #zoneAtCursor(): Shape | undefined {
    const place = this.#hover?.place ?? null;
    return place === null ? undefined : this.#options.zones.at(place);
  }

  /** Reads the colours from the styles again. */
  repaint(): void {
    if (this.#surface === null) return;
    this.#zones = null;
    this.#surface.renderer.setColours(readColours(this.#options.ground));
    this.#drawGround();
  }

  /** Gives the video memory back. A file that comes later changes nothing. */
  destroy(): void {
    this.#state = 'over';
    this.#close();
    this.#hover?.destroy();
    this.#options.names.replaceChildren();
  }

  async #open(): Promise<void> {
    this.#state = 'reading';
    const { files } = this.#options;
    try {
      const [mesh, names, language] = await Promise.all([files.ground(), files.names(), this.#options.language]);
      if (this.#isOver()) return;
      this.#surface = this.#createSurface(mesh);
      this.#state = 'open';
      this.#isRouteNew = true;
      this.#zones = null;
      this.#drawGround();
      // After a lost context the names are still there.
      if (this.#nameData === null) {
        this.#nameData = names;
        this.setLanguage(this.#language ?? language);
        if (this.#postalMode !== 'off') this.setPostals(this.#postalMode);
      }
      this.#hasOpened = true;
      this.#options.onOpen(null);
    } catch (error) {
      if (this.#isOver()) return;
      this.#fail(error);
    }
  }

  /** Before the first picture a failure is final. After a lost context the drawing tries again. */
  #fail(error: unknown): void {
    if (this.#hasOpened) this.#retryTimer = setTimeout(() => void this.#open(), RETRY_MS);
    else this.#state = 'over';
    this.#options.onOpen(error instanceof Error ? error : new Error(String(error)));
  }

  /** `destroy` can come while a file is on its way. */
  #isOver(): boolean {
    return this.#state === 'over';
  }

  #createSurface(mesh: GroundMesh): Surface {
    const colours = readColours(this.#options.ground);
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', CONTEXT);
    if (gl === null) {
      throw new Error('RNK Map needs WebGL2, and this browser has none. Check that hardware acceleration is on');
    }
    let renderer: Renderer;
    try {
      renderer = new Renderer(gl, mesh, colours);
    } catch (error) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      throw error;
    }
    const listeners = new AbortController();
    const { signal } = listeners;
    // A context that the graphics card lost comes back only when the event has no default. It comes back empty.
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault(), { signal });
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.#close();
        void this.#open();
      },
      { signal },
    );
    this.#watchPixelRatio(signal);
    this.#options.ground.append(canvas);
    return { canvas, gl, renderer, listeners };
  }

  /** The window moved to a screen of another density, or the zoom of the page changed. A query matches one value only. */
  #watchPixelRatio(signal: AbortSignal): void {
    const query = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    const follow = (): void => {
      this.#drawGround();
      this.#drawNames();
      this.#watchPixelRatio(signal);
    };
    query.addEventListener('change', follow, { once: true, signal });
  }

  #close(): void {
    clearTimeout(this.#restTimer);
    clearTimeout(this.#retryTimer);
    cancelAnimationFrame(this.#frameId);
    this.#frameId = 0;
    this.#isAtRest = true;
    if (this.#surface === null) return;
    const { canvas, gl, listeners } = this.#surface;
    this.#surface = null;
    listeners.abort();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
  }

  #drawGround(): void {
    if (this.#surface === null || this.#view === null) return;
    const { canvas, renderer } = this.#surface;
    const pixelRatio = devicePixelRatio;
    const width = Math.max(1, Math.round(this.#view.width * pixelRatio));
    const height = Math.max(1, Math.round(this.#view.height * pixelRatio));
    // A canvas that is given a size, even its own, takes new memory.
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas.style.width = `${width / pixelRatio}px`;
    canvas.style.height = `${height / pixelRatio}px`;
    if (this.#isRouteNew) renderer.setRoute(this.#route.x, this.#route.y);
    this.#isRouteNew = false;
    if (this.#zones !== this.#options.zones.sorted) this.#fillZones(renderer);
    this.#litZone = this.#zoneAtCursor();
    const litZone = this.#options.zones.sorted.findIndex((zone) => zone === this.#litZone);
    renderer.draw({ view: this.#view, width, height, pixelRatio, litZone });
  }

  #fillZones(renderer: Renderer): void {
    const { ground, zones } = this.#options;
    const pin = getComputedStyle(ground).getPropertyValue('--rnk-map-pin').trim();
    const context = document.createElement('canvas').getContext('2d')!;
    renderer.setZones(packZones(zones.sorted, (color = pin) => parseColour(context, color)));
    this.#zones = zones.sorted;
    this.#renewHover();
  }

  /** Draws the names over the present picture. A fade asks for the next frame, and the canvas keeps its picture. */
  #drawNames(): void {
    if (this.#names === null || this.#view === null || this.#surface === null) return;
    this.#names.follow(this.#view, this.#isAtRest);
    this.#nameLayer.draw(this.#view, this.#names.shown, this.#isAtRest);
    if (!this.#names.isFading || this.#frameId !== 0) return;
    this.#frameId = requestAnimationFrame((nowMs) => {
      this.#frameId = 0;
      this.#names?.step(nowMs);
      this.#drawNames();
    });
  }
}
