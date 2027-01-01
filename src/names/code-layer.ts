/**
 * Draws the postal codes into the canvas, over the ground. As text of the browser each of the hundreds would be a layer of
 * its own, and a weak computer cannot move so many in time. Here a small sheet holds a picture of each character, and the
 * graphics card puts the codes together.
 */
import { createProgram, type Program } from '../ground/program.ts';
import type { Scene } from '../ground/renderer.ts';
import { CODE_FRAGMENT, CODE_VERTEX, SHEET_COLUMNS } from '../ground/shaders.ts';
import { NAME_STYLES, growthOf, type MapName } from './choice.ts';
import type { Fade } from './fade.ts';

const { weight, sizePx } = NAME_STYLES.postal;
/** How far the light around a letter reaches, and how far its foot is below the middle of the code, by the size. */
const HALO = 0.12;
const FOOT = 0.35;
/** The room above and below the foot of a letter. */
const UP = 0.9;
const DOWN = 0.3;
/** Eight pictures of a letter around it are its light, as the shadows of the other names. */
const HALO_ANGLES = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
/** x and y of the code, the pixels from there to the picture, the number of the picture and the opacity. */
const INSTANCE_NUMBERS = 5;
const NUMBER_BYTES = 4;

interface Character {
  readonly number: number;
  /** The pixels to the next character. */
  readonly widthPx: number;
}

/** The pictures of the characters in one size: the light of each one, then the letters. So no light covers a letter. */
interface Sheet {
  readonly canvas: HTMLCanvasElement;
  readonly sizePx: number;
  readonly characters: ReadonlyMap<string, Character>;
  /** The pixels of one picture, and those around its letter. */
  readonly width: number;
  readonly height: number;
  readonly edge: number;
}

function paintSheet(texts: ReadonlySet<string>, size: number, style: CSSStyleDeclaration): Sheet {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const font = `${weight} ${size}px ${style.fontFamily}`;
  context.font = font;
  const characters = new Map(
    [...texts].map((text, number) => [text, { number, widthPx: context.measureText(text).width }]),
  );
  const edge = Math.ceil(HALO * size) + 1;
  const foot = edge + Math.ceil(UP * size);
  const width = Math.ceil(Math.max(...[...characters.values()].map(({ widthPx }) => widthPx))) + 2 * edge;
  const height = foot + Math.ceil(DOWN * size) + edge;
  canvas.width = SHEET_COLUMNS * width;
  canvas.height = Math.ceil((2 * texts.size) / SHEET_COLUMNS) * height;
  // A canvas that is given a size forgets its font.
  context.font = font;
  const write = (text: string, number: number, right = 0, down = 0): void => {
    const [column, row] = [number % SHEET_COLUMNS, Math.floor(number / SHEET_COLUMNS)];
    context.fillText(text, column * width + edge + right, row * height + foot + down);
  };
  context.fillStyle = style.getPropertyValue('--rnk-map-name-halo').trim();
  for (const [text, { number }] of characters) {
    for (const angle of HALO_ANGLES) write(text, number, HALO * size * Math.cos(angle), HALO * size * Math.sin(angle));
  }
  context.fillStyle = style.getPropertyValue('--rnk-map-name-postal').trim();
  for (const [text, { number }] of characters) write(text, texts.size + number);
  return { canvas, sizePx: size, characters, width, height, edge };
}

/** The characters of all codes, one after the other. */
function pack(codes: ReadonlyMap<MapName, Fade>, { characters, edge }: Sheet): Float32Array<ArrayBuffer> {
  const numbers: number[] = [];
  for (const [{ x, y, lines }, { opacity }] of codes) {
    const code = [...lines[0]].map((text) => characters.get(text)!);
    let left = -code.reduce((sum, { widthPx }) => sum + widthPx, 0) / 2;
    for (const { number, widthPx } of code) {
      numbers.push(x, y, Math.round(left) - edge, number, opacity);
      left += widthPx;
    }
  }
  return new Float32Array(numbers);
}

export class CodeLayer {
  readonly #gl: WebGL2RenderingContext;
  readonly #host: HTMLElement;
  readonly #program: Program;
  readonly #array: WebGLVertexArrayObject | null;
  readonly #buffer: WebGLBuffer | null;
  readonly #texts = new Set<string>();
  /** `null` when the characters or their colours have changed. */
  #sheet: Sheet | null = null;

  /** The styles of `host` have the font and the colours. */
  constructor(gl: WebGL2RenderingContext, host: HTMLElement) {
    this.#gl = gl;
    this.#host = host;
    this.#program = createProgram(gl, CODE_VERTEX, CODE_FRAGMENT);
    this.#array = gl.createVertexArray();
    gl.bindVertexArray(this.#array);
    this.#buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    const stride = INSTANCE_NUMBERS * NUMBER_BYTES;
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 2 * NUMBER_BYTES);
    for (const place of [0, 1]) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribDivisor(place, 1);
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }

  /** The characters that a code can have. */
  learn(codes: readonly MapName[]): void {
    const { size } = this.#texts;
    for (const { lines } of codes) for (const text of lines[0]) this.#texts.add(text);
    if (this.#texts.size > size) this.#sheet = null;
  }

  repaint(): void {
    this.#sheet = null;
  }

  /** While the zoom changes, the pictures are stretched. They are painted in the new size at rest. */
  draw({ view, width, height, pixelRatio }: Scene, codes: ReadonlyMap<MapName, Fade>, isAtRest: boolean): void {
    if (codes.size === 0) return;
    const gl = this.#gl;
    const size = sizePx * growthOf({ kind: 'postal', roadM: Infinity }, view) * pixelRatio;
    if (this.#sheet === null || (isAtRest && this.#sheet.sizePx !== size)) {
      this.#sheet = paintSheet(this.#texts, size, getComputedStyle(this.#host));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.#sheet.canvas);
    }
    const sheet = this.#sheet;
    const instances = pack(codes, sheet);
    gl.bindVertexArray(this.#array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, instances, gl.DYNAMIC_DRAW);
    const { program, at } = this.#program;
    gl.useProgram(program);
    gl.uniform2f(at('u_centre'), view.x, view.y);
    gl.uniform2f(at('u_scale'), view.scaleX * pixelRatio, view.scaleY * pixelRatio);
    gl.uniform2f(at('u_halfPx'), width / 2, height / 2);
    gl.uniform1i(at('u_isAtRest'), Number(isAtRest));
    gl.uniform2f(at('u_picture'), sheet.width, sheet.height);
    gl.uniform1f(at('u_top'), sheet.edge + Math.ceil(UP * sheet.sizePx) - Math.round(FOOT * sheet.sizePx));
    gl.uniform1f(at('u_growth'), size / sheet.sizePx);
    for (const first of [0, this.#texts.size]) {
      gl.uniform1f(at('u_first'), first);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instances.length / INSTANCE_NUMBERS);
    }
  }
}
