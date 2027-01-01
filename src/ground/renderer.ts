/**
 * Draws the ground, the zones and the route with WebGL2. It draws one view when it is told, and nothing in between. After the
 * constructor the mesh is only in the memory of the graphics card.
 */
import { CORNER_BYTES, POINT_BYTES, type Chunk, type Group, type GroundMesh } from '../data/ground-file.ts';
import type { View } from '../view/view.ts';
import type { Colour, Colours } from './colours.ts';
import { BACKGROUND, RAMP, ROUTE_STEPS, lineShareAt, partsAt, type PaintStep } from './paint.ts';
import { createProgram, type Program } from './program.ts';
import {
  AREA_FRAGMENT,
  AREA_VERTEX,
  LINE_FRAGMENT,
  LINE_VERTEX,
  MESH_FRAGMENT,
  MESH_VERTEX,
  ZONE_VERTEX,
} from './shaders.ts';
import { ZONE_POINT_BYTES, type PackedZones } from './zones.ts';

const INDEX_BYTES = 4;
/** The widest line reaches this many metres past its points. */
const LINE_REACH_M = 40;
const ZONE_EDGE_PX = 2;
/**
 * The samples of each pixel smooth the edges and take most of the video memory. A screen of small pixels hides the steps of
 * an edge, so it takes fewer, and so does a canvas with more pixels than a full HD screen.
 */
const SHARP_RATIO = 1.5;
const LARGE_PX = 2_200_000;
const FEW_SAMPLES = 4;
const MANY_SAMPLES = 8;

/** The view and the canvas in pixels of the screen. */
export interface Scene {
  readonly view: View;
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
}

/** The picture is drawn here with several samples for each pixel, and then copied to the canvas. */
interface Target {
  readonly framebuffer: WebGLFramebuffer | null;
  readonly buffer: WebGLRenderbuffer | null;
  readonly samples: number;
  readonly width: number;
  readonly height: number;
}

type Run = { readonly start: number; count: number };

/** The parts of a group that the view can see. Neighbours in the buffer become one run. */
function runsOf(group: Group, { x, y, width, height, scaleX, scaleY }: View): Run[] {
  const reach = group.form === 'line' ? LINE_REACH_M : 0;
  const [halfWidth, halfHeight] = [width / 2 / scaleX + reach, height / 2 / scaleY + reach];
  const isSeen = ({ west, south, east, north }: Chunk): boolean =>
    east >= x - halfWidth && west <= x + halfWidth && north >= y - halfHeight && south <= y + halfHeight;
  const runs: Run[] = [];
  for (const chunk of group.chunks) {
    if (!isSeen(chunk)) continue;
    const last = runs.at(-1);
    if (last !== undefined && last.start + last.count === chunk.start) last.count += chunk.count;
    else runs.push({ start: chunk.start, count: chunk.count });
  }
  return runs;
}

export class Renderer {
  readonly #gl: WebGL2RenderingContext;
  readonly #groups: ReadonlyMap<string, Group>;
  readonly #mesh: Program;
  readonly #areas: Program;
  readonly #lines: Program;
  readonly #zones: Program;
  readonly #triangleArray: WebGLVertexArrayObject | null;
  readonly #lineArray: WebGLVertexArrayObject | null;
  readonly #lineBuffer: WebGLBuffer | null;
  readonly #routeBuffer: WebGLBuffer | null;
  #routePoints = 0;
  readonly #zoneArray: WebGLVertexArrayObject | null;
  readonly #zoneEdgeArray: WebGLVertexArrayObject | null;
  readonly #zoneBuffer: WebGLBuffer | null;
  #zonePoints = 0;
  #zoneIndices = 0;
  #target: Target | null = null;
  #colours: Colours;

  constructor(gl: WebGL2RenderingContext, mesh: GroundMesh, colours: Colours) {
    this.#gl = gl;
    this.#groups = mesh.groups;
    this.#colours = colours;
    this.#mesh = createProgram(gl, MESH_VERTEX, MESH_FRAGMENT);
    this.#areas = createProgram(gl, AREA_VERTEX, AREA_FRAGMENT);
    this.#lines = createProgram(gl, LINE_VERTEX, LINE_FRAGMENT);
    this.#zones = createProgram(gl, ZONE_VERTEX, MESH_FRAGMENT);

    this.#triangleArray = gl.createVertexArray();
    gl.bindVertexArray(this.#triangleArray);
    this.#fill(gl.ARRAY_BUFFER, mesh.corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, CORNER_BYTES, 0);
    this.#fill(gl.ARRAY_BUFFER, mesh.shades);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.UNSIGNED_BYTE, false, 0, 0);
    this.#fill(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);

    // Each piece of a line is one instance: its start, its end and its look (width and mark).
    this.#lineArray = gl.createVertexArray();
    gl.bindVertexArray(this.#lineArray);
    for (let place = 0; place < 3; place += 1) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribDivisor(place, 1);
    }
    this.#lineBuffer = this.#fill(gl.ARRAY_BUFFER, mesh.points);
    this.#routeBuffer = gl.createBuffer();
    // The roads and the route have no colour for each piece, so the program reads white there.
    gl.vertexAttrib4f(3, 1, 1, 1, 1);

    // One buffer holds the points of the zones: the corners of the surfaces are the points of the edges too.
    this.#zoneBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#zoneBuffer);
    const read = (place: number, size: number, type: number, isShare: boolean, from: number): void => {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, type, isShare, ZONE_POINT_BYTES, from);
    };
    this.#zoneArray = gl.createVertexArray();
    gl.bindVertexArray(this.#zoneArray);
    read(0, 2, gl.FLOAT, false, 0);
    read(1, 4, gl.UNSIGNED_BYTE, true, 12);
    read(2, 1, gl.UNSIGNED_BYTE, true, 10);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    this.#zoneEdgeArray = gl.createVertexArray();
    gl.bindVertexArray(this.#zoneEdgeArray);
    read(0, 2, gl.FLOAT, false, 0);
    read(1, 2, gl.FLOAT, false, ZONE_POINT_BYTES);
    read(2, 2, gl.UNSIGNED_BYTE, false, 8);
    read(3, 4, gl.UNSIGNED_BYTE, true, 12);
    for (let place = 0; place < 4; place += 1) gl.vertexAttribDivisor(place, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  setColours(colours: Colours): void {
    this.#colours = colours;
  }

  /** The line of the route in metres. Fewer than two points take it away. */
  setRoute(x: readonly number[], y: readonly number[]): void {
    const gl = this.#gl;
    const numbers = new Float32Array((x.length * POINT_BYTES) / 4);
    x.forEach((value, i) => numbers.set([value, y[i]], (i * POINT_BYTES) / 4));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#routeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.DYNAMIC_DRAW);
    this.#routePoints = x.length;
  }

  /** The zones, the lowest first. */
  setZones({ points, indices }: PackedZones): void {
    const gl = this.#gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#zoneBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(this.#zoneArray);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
    this.#zonePoints = points.length / ZONE_POINT_BYTES;
    this.#zoneIndices = indices.length;
  }

  draw(scene: Scene): void {
    const gl = this.#gl;
    const { view, width, height, pixelRatio } = scene;
    const target = this.#fit(scene);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, width, height);
    const [red, green, blue] = this.#colour(BACKGROUND);
    gl.clearColor(red, green, blue, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const { program, at } of [this.#mesh, this.#areas, this.#lines, this.#zones]) {
      gl.useProgram(program);
      gl.uniform2f(at('u_centre'), view.x, view.y);
      gl.uniform2f(at('u_scale'), view.scaleX * pixelRatio, view.scaleY * pixelRatio);
      gl.uniform2f(at('u_halfPx'), width / 2, height / 2);
    }
    gl.useProgram(this.#mesh.program);
    gl.uniform4fv(
      this.#mesh.at('u_ramp'),
      RAMP.flatMap((name) => [...this.#colour(name)]),
    );

    // While the near land comes, a share of the samples of each pixel belongs to it. So each sample holds one whole land, and
    // nothing below shines through, as it would with a land that is half opaque.
    for (const { steps, share } of partsAt(view.zoom)) {
      if (share < 1 && target.samples > 1) gl.enable(gl.SAMPLE_COVERAGE);
      else gl.disable(gl.SAMPLE_COVERAGE);
      gl.sampleCoverage(share, false);
      for (const step of steps) this.#drawStep(step, scene);
    }
    gl.disable(gl.SAMPLE_COVERAGE);
    if (this.#zonePoints > 0) {
      gl.useProgram(this.#zones.program);
      gl.bindVertexArray(this.#zoneArray);
      gl.drawElements(gl.TRIANGLES, this.#zoneIndices, gl.UNSIGNED_INT, 0);
      this.#useLine([1, 1, 1, 1], 1, ZONE_EDGE_PX * pixelRatio);
      gl.bindVertexArray(this.#zoneEdgeArray);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.#zonePoints - 1);
    }
    if (this.#routePoints > 1) {
      for (const { colour, widthPx } of ROUTE_STEPS) {
        this.#useLine(this.#colour(colour), 1, widthPx * pixelRatio);
        this.#drawLine(this.#routeBuffer, 0, this.#routePoints);
      }
    }

    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
  }

  #drawStep(step: PaintStep, { view, pixelRatio }: Scene): void {
    const gl = this.#gl;
    const group = this.#groups.get(step.group);
    const share = step.form === 'line' ? lineShareAt(view.zoom) : 1;
    // A theme can leave a step out with a colour that is wholly transparent.
    if (group === undefined || share === 0 || (step.form !== 'mesh' && this.#colour(step.colour)[3] === 0)) return;
    const runs = runsOf(group, view);
    if (step.form === 'line') {
      this.#useLine(this.#colour(step.colour), share, step.leastPx * pixelRatio);
      for (const { start, count } of runs) this.#drawLine(this.#lineBuffer, start, count);
      return;
    }
    if (step.form === 'mesh') gl.useProgram(this.#mesh.program);
    else {
      gl.useProgram(this.#areas.program);
      gl.uniform4f(this.#areas.at('u_colour'), ...this.#colour(step.colour));
    }
    gl.bindVertexArray(this.#triangleArray);
    for (const { start, count } of runs) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, start * INDEX_BYTES);
  }

  #useLine([red, green, blue, alpha]: Colour, share: number, leastPx: number): void {
    const { program, at } = this.#lines;
    this.#gl.useProgram(program);
    this.#gl.uniform4f(at('u_colour'), red * share, green * share, blue * share, alpha * share);
    this.#gl.uniform1f(at('u_leastPx'), leastPx);
  }

  /** Draws the pieces between `count` points of a buffer. The end of a piece is the start of the next one. */
  #drawLine(buffer: WebGLBuffer | null, start: number, count: number): void {
    const gl = this.#gl;
    const from = start * POINT_BYTES;
    gl.bindVertexArray(this.#lineArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, POINT_BYTES, from);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, POINT_BYTES, from + POINT_BYTES);
    gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, false, POINT_BYTES, from + 8);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count - 1);
  }

  /** The target for a canvas of this size. */
  #fit({ width, height, pixelRatio }: Scene): Target {
    const gl = this.#gl;
    if (this.#target?.width === width && this.#target.height === height) return this.#target;
    gl.deleteFramebuffer(this.#target?.framebuffer ?? null);
    gl.deleteRenderbuffer(this.#target?.buffer ?? null);
    const most = gl.getParameter(gl.MAX_SAMPLES) as number;
    const isFewEnough = pixelRatio >= SHARP_RATIO || width * height > LARGE_PX;
    const samples = Math.min(isFewEnough ? FEW_SAMPLES : MANY_SAMPLES, most);
    const buffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGB8, width, height);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, buffer);
    this.#target = { framebuffer, buffer, samples, width, height };
    return this.#target;
  }

  #fill(target: number, data: AllowSharedBufferSource): WebGLBuffer | null {
    const buffer = this.#gl.createBuffer();
    this.#gl.bindBuffer(target, buffer);
    this.#gl.bufferData(target, data, this.#gl.STATIC_DRAW);
    return buffer;
  }

  #colour(name: string): Colour {
    return this.#colours.get(name) ?? [0, 0, 0, 0];
  }
}
