/**
 * Reads `ground.bin`, the drawing of the world as triangles and lines. The file is described in docs/data-files.md.
 *
 * The shapes are in groups of one kind (sea, land, road and so on). Each group is cut into chunks of the world, so a view
 * draws only the chunks that it can see. Corners and indices take 16 bits in the file; the reader unpacks them.
 */
import { EVERYWHERE, type PlaceTest } from './cayo-perico.ts';

/** A part of a group: where it is in its buffer, and the box around its shapes in metres. */
export interface Chunk {
  readonly start: number;
  readonly count: number;
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

/** The chunks of a `mesh` or an `area` count indices, three for a triangle. Those of a `line` count points. */
export interface Group {
  readonly form: 'mesh' | 'area' | 'line';
  readonly chunks: readonly Chunk[];
}

export interface GroundMesh {
  readonly groups: ReadonlyMap<string, Group>;
  /** x and y of each corner in metres. */
  readonly corners: Float32Array<ArrayBuffer>;
  /** The colour of each corner of a `mesh`: a place on the ramp of colours, `SHADE_STEP` from one colour to the next. */
  readonly shades: Uint8Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
  /** `POINT_BYTES` for each point: x and y in metres, the width in quarter metres, 1 at the end of a line, 2 empty bytes. */
  readonly points: Uint8Array<ArrayBuffer>;
}

export const CORNER_BYTES = 8;
export const POINT_BYTES = 12;
export const SHADE_STEP = 25;

/** The letters `GMAP`. */
const MAGIC = 0x50414d47;
const VERSION = 3;
const HEAD_START = 8;
/** A corner in the file is two numbers of 16 bits: steps of 1/30 m from the south-west of its chunk. */
const STEPS_PER_M = 30;
const PACKED_CORNER_BYTES = 4;
const PACKED_INDEX_BYTES = 2;

/**
 * A chunk in the head of the file. The first number of a triangle chunk is the count of its corners, that of a line chunk
 * its first point. The second number is the count of its indices or points.
 */
type ChunkRow = readonly [first: number, count: number, west: number, south: number, east: number, north: number];

interface Head {
  readonly version: number;
  readonly corners: number;
  readonly indices: number;
  readonly points: number;
  /** The count of corners that have a shade. They are the first ones. */
  readonly shades: number;
  readonly groups: readonly {
    readonly name: string;
    readonly form: Group['form'];
    readonly chunks: readonly ChunkRow[];
  }[];
}

/** The groups hold the chunks whose middle `isWanted`. The corners of the others stay in the lists, and nothing draws them. */
export function readGround(bytes: ArrayBuffer, isWanted: PlaceTest = EVERYWHERE): GroundMesh {
  const [magic, headLength] = bytes.byteLength < HEAD_START ? [0, 0] : new Uint32Array(bytes, 0, 2);
  if (magic !== MAGIC) throw new Error('this is not a ground file');
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, HEAD_START, headLength))) as Head;
  if (head.version !== VERSION) {
    throw new Error(
      `the file has version ${head.version} and the library reads version ${VERSION}. Take both from one release`,
    );
  }
  const cornersAt = HEAD_START + headLength;
  const indicesAt = cornersAt + head.corners * PACKED_CORNER_BYTES;
  const pointsAt = indicesAt + head.indices * PACKED_INDEX_BYTES;
  const shadesAt = pointsAt + head.points * POINT_BYTES;
  if (shadesAt + head.shades !== bytes.byteLength) throw new Error('the file is not complete');

  const packedCorners = new Uint16Array(bytes, cornersAt, head.corners * 2);
  const packedIndices = new Uint16Array(bytes, indicesAt, head.indices);
  const corners = new Float32Array(head.corners * 2);
  const indices = new Uint32Array(head.indices);
  let corner = 0;
  let index = 0;
  const unpack = ([cornerCount, count, west, south, east, north]: ChunkRow): Chunk => {
    const start = index;
    // An index in the file counts from the first corner of its chunk.
    for (; index < start + count; index += 1) indices[index] = corner + packedIndices[index];
    const end = corner + cornerCount;
    for (; corner < end; corner += 1) {
      corners[corner * 2] = west + packedCorners[corner * 2] / STEPS_PER_M;
      corners[corner * 2 + 1] = south + packedCorners[corner * 2 + 1] / STEPS_PER_M;
    }
    return { start, count, west, south, east, north };
  };
  const lineChunk = ([start, count, west, south, east, north]: ChunkRow): Chunk => {
    return { start, count, west, south, east, north };
  };
  const isWantedChunk = ({ west, south, east, north }: Chunk): boolean =>
    isWanted((west + east) / 2, (south + north) / 2);
  const groups = new Map(
    head.groups.map(({ name, form, chunks }) => [
      name,
      { form, chunks: chunks.map(form === 'line' ? lineChunk : unpack).filter(isWantedChunk) },
    ]),
  );

  // The graphics card reads a shade for every corner, so the list is as long as the corners.
  const shades = new Uint8Array(head.corners);
  shades.set(new Uint8Array(bytes, shadesAt, head.shades));
  return { groups, corners, shades, indices, points: new Uint8Array(bytes, pointsAt, head.points * POINT_BYTES) };
}
