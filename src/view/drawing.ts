/**
 * The drawing of the world for one map: the canvas with the ground, the zones, the route and the postal codes, and the names
 * over it. The canvas stands still in the page, and each view is drawn anew. Nothing runs while the view rests.
 */
import type { MapFiles } from '../data/files.ts';
import type { GroundMesh } from '../data/ground-file.ts';
import type { Point, PostalMode } from '../api.ts';
import type { NameData, PostalCode } from '../data/name-files.ts';
import { readColours, readZoneColours } from '../ground/colours.ts';
import { Renderer, type Scene } from '../ground/renderer.ts';
import { packZones, type Shape, type Zones } from '../ground/zones.ts';
import { NameChoice, namesOf, postalNameOf, type MapName, type MeasureText } from '../names/choice.ts';
import { CodeLayer } from '../names/code-layer.ts';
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
  readonly codeLayer: CodeLayer;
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
  /** The codes that stand on the map where there is room, each as a name. */
  #writtenCodes: ReadonlyMap<PostalCode, MapName> = new Map();
  /** Whether the picture on the canvas holds codes. */
  #hasCodes = false;
  /** The code and the street at a place, while the codes are on `hover`. */
  #plotAt: ((place: Point) => string) | null = null;
  #hover: Hover | null = null;
  #state: 'waiting' | 'reading' | 'open' | 'over' = 'waiting';
  #hasOpened = false;
  #isAtRest = true;
  /** Whether a new view has come since the last frame of a fade. */
  #hasMoved = false;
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
    this.#hasMoved = true;
    clearTimeout(this.#restTimer);
    this.#restTimer = setTimeout(() => {
      this.#isAtRest = true;
      this.#drawNames();
      this.#drawCodes();
    }, REST_MS);
    this.#drawNames();
    this.#drawGround();
  }

  /** The line of the route from the next `place` on. */
  setRoute(route: Pick<Line, 'x' | 'y'>): void {
    this.#route = route;
    this.#isRouteNew = true;
  }

  setLanguage(language: Language): void {
    this.#language = language;
    if (this.#nameData === null) return;
    this.#names = new NameChoice(namesOf(this.#nameData, language, this.#createMeasure()));
    this.#names.setCodes([...this.#writtenCodes.values()]);
    this.#drawNames();
    this.#drawCodes();
  }

  #createMeasure(): MeasureText {
    const family = getComputedStyle(this.#options.names).fontFamily;
    const context = document.createElement('canvas').getContext('2d')!;
    return (font, text) => {
      context.font = `${font} ${family}`;
      return context.measureText(text).width;
    };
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
    this.#writeCodes(mode === 'always' ? codes : NO_CODES);
  }

  /** A code that stays keeps its name, so only the others come and go. */
  #writeCodes(codes: readonly PostalCode[]): void {
    const measure = this.#createMeasure();
    const old = this.#writtenCodes;
    this.#writtenCodes = new Map(codes.map((code) => [code, old.get(code) ?? postalNameOf(code, measure)]));
    const names = [...this.#writtenCodes.values()];
    this.#names!.setCodes(names);
    this.#surface?.codeLayer.learn(names);
    this.#drawNames();
    this.#drawCodes();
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
    this.#surface.codeLayer.repaint();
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
    let codeLayer: CodeLayer;
    try {
      renderer = new Renderer(gl, mesh, colours);
      codeLayer = new CodeLayer(gl, this.#options.names);
      codeLayer.learn([...this.#writtenCodes.values()]);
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
    return { canvas, gl, renderer, codeLayer, listeners };
  }

  /** The window moved to a screen of another density, or the zoom of the page changed. A query matches one value only. */
  #watchPixelRatio(signal: AbortSignal): void {
    const query = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    const follow = (): void => {
      this.#drawNames();
      this.#drawGround();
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
    const { canvas, renderer, codeLayer } = this.#surface;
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
    const scene: Scene = { view: this.#view, width, height, pixelRatio, litZone };
    renderer.draw(scene);
    if (this.#names === null) return;
    codeLayer.draw(scene, this.#names.shownCodes, this.#isAtRest);
    this.#hasCodes = this.#names.shownCodes.size > 0;
  }

  /** The codes have changed, and the view has not. They are a part of the picture, so it is drawn anew. */
  #drawCodes(): void {
    if (this.#hasCodes || (this.#names?.shownCodes.size ?? 0) > 0) this.#drawGround();
  }

  #fillZones(renderer: Renderer): void {
    this.#zones = this.#options.zones.sorted;
    renderer.setZones(packZones(this.#zones, readZoneColours(this.#options.ground)));
    this.#renewHover();
  }

  /** Draws the names over the present picture. A fade asks for the next frame, and a canvas without codes keeps its picture. */
  #drawNames(): void {
    if (this.#names === null || this.#view === null || this.#surface === null) return;
    this.#names.follow(this.#view, this.#isAtRest);
    this.#nameLayer.draw(this.#view, this.#names.shown, this.#isAtRest);
    if (!this.#names.isFading || this.#frameId !== 0) return;
    this.#frameId = requestAnimationFrame((nowMs) => {
      this.#frameId = 0;
      this.#names?.step(nowMs);
      this.#drawNames();
      // A view that moves draws the codes in each of its frames.
      if (!this.#hasMoved) this.#drawCodes();
      this.#hasMoved = false;
    });
  }
}
