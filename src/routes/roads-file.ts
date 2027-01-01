/** Reads `roads.bin`, the road graph of the world. The file is described in docs/data-files.md. */
import { EVERYWHERE, type PlaceTest } from '../data/cayo-perico.ts';

/** The letters `GTAR`. */
const MAGIC = 0x47544152;
const VERSION = 1;
const HEADER_BYTES = 20;
/** Coordinates are in decimetres, heights in half metres and directions in tenths of a degree. */
const UNITS_PER_M = 10;
const HEIGHT_UNITS_PER_M = 2;
const DIRECTION_UNIT = Math.PI / 1800;

/** A node is a crossing or the end of a road. An edge is the road between two nodes. */
export interface RoadFile {
  /** The street names in English and Russian. */
  readonly names: readonly (readonly [en: string, ru: string])[];
  readonly nodes: number;
  readonly edges: number;
  /** The place of each node in metres. */
  readonly nodeX: Float32Array;
  readonly nodeY: Float32Array;
  readonly nodeZ: Float32Array;
  /** The two nodes of each edge. */
  readonly first: Int32Array;
  readonly second: Int32Array;
  /** The class of the road in bits 0 to 2, and the marks `AVOIDED` and `OUTSIDE`. */
  readonly flags: Uint8Array;
  /** The lanes from the first node to the second in the high four bits, the lanes back in the low four. 0 closes the direction. */
  readonly lanes: Uint8Array;
  /** The width of the drawn road in metres, 0 without one. Where a strip lies between the two directions, that of its own side. */
  readonly width: Uint8Array;
  /** 0 for no name, or the index in `names` plus 1. */
  readonly street: Uint16Array;
  /** The shape of edge `e` is the points `shape[e]` to `shape[e + 1] - 1`, both nodes included. */
  readonly shape: Int32Array;
  readonly pointX: Float32Array;
  readonly pointY: Float32Array;
  /**
   * The points lie on the drawn roads. Where an edge leaves its node in another direction than the real road, this holds the
   * real directions at its first and at its second node, in radians from east, both from the first node to the second.
   */
  readonly directions: ReadonlyMap<number, readonly [atFirst: number, atSecond: number]>;
}

export const MOTORWAY = 0;
export const RAMP = 1;
/** The other classes: 2 main road, 3 street, 4 minor road, 5 track. */
export const CLASS_BITS = 7;
/** The navigation of the game avoids this road. */
export const AVOIDED = 32;
/** No route reaches this road. */
export const OUTSIDE = 64;

/** Reads whole numbers of variable length: seven bits in each byte, the lowest first. A set high bit says that more follow. */
class NumberReader {
  readonly #bytes: Uint8Array;
  #at: number;

  constructor(bytes: Uint8Array, start: number) {
    this.#bytes = bytes;
    this.#at = start;
  }

  get isAtEnd(): boolean {
    return this.#at >= this.#bytes.length;
  }

  byte(): number {
    if (this.isAtEnd) throw new Error('the file is not complete');
    return this.#bytes[this.#at++];
  }

  unsigned(): number {
    let value = 0;
    let factor = 1;
    let byte = this.byte();
    for (; byte >= 128; byte = this.byte()) {
      value += (byte - 128) * factor;
      factor *= 128;
    }
    return value + byte * factor;
  }

  /** The numbers 0, 1, 2, 3 stand for 0, -1, 1, -2. */
  signed(): number {
    const value = this.unsigned();
    return value % 2 === 1 ? -(value + 1) / 2 : value / 2;
  }
}

/**
 * The real directions stand at the end of the file. A file of an older release ends before them. `places` tells where in the lists
 * each edge of the file is, or -1 for one that is left out.
 */
function readDirections(reader: NumberReader, places: Int32Array): RoadFile['directions'] {
  const directions = new Map<number, readonly [atFirst: number, atSecond: number]>();
  let edge = 0;
  for (let left = reader.isAtEnd ? 0 : reader.unsigned(); left > 0; left -= 1) {
    edge += reader.unsigned();
    const ends = [reader.unsigned() * DIRECTION_UNIT, reader.unsigned() * DIRECTION_UNIT] as const;
    if (places[edge] >= 0) directions.set(places[edge], ends);
  }
  return directions;
}

/** The edges whose first node `isWanted`. The nodes of the others stay in the lists, and no road leads to them. */
export function readRoads(file: ArrayBuffer, isWanted: PlaceTest = EVERYWHERE): RoadFile {
  const header = new DataView(file);
  if (file.byteLength < HEADER_BYTES || header.getUint32(0) !== MAGIC) throw new Error('this is not a road file');
  const version = header.getUint32(4, true);
  if (version !== VERSION) {
    throw new Error(
      `the file has version ${version} and the library reads version ${VERSION}. Take both from one release`,
    );
  }
  const nodes = header.getUint32(8, true);
  const edges = header.getUint32(12, true);
  const namesEnd = HEADER_BYTES + header.getUint32(16, true);
  if (namesEnd > file.byteLength) throw new Error('the file is not complete');
  const bytes = new Uint8Array(file);
  const names = JSON.parse(new TextDecoder().decode(bytes.subarray(HEADER_BYTES, namesEnd))) as RoadFile['names'];
  const reader = new NumberReader(bytes, namesEnd);

  // A coordinate is stored as the step from the one before.
  const [nodeX, nodeY, nodeZ] = [new Float32Array(nodes), new Float32Array(nodes), new Float32Array(nodes)];
  let [x, y, z] = [0, 0, 0];
  for (let node = 0; node < nodes; node += 1) {
    nodeX[node] = (x += reader.signed()) / UNITS_PER_M;
    nodeY[node] = (y += reader.signed()) / UNITS_PER_M;
    nodeZ[node] = (z += reader.signed()) / HEIGHT_UNITS_PER_M;
  }

  const [first, second, shape] = [new Int32Array(edges), new Int32Array(edges), new Int32Array(edges + 1)];
  const [flags, lanes, width] = [new Uint8Array(edges), new Uint8Array(edges), new Uint8Array(edges)];
  const street = new Uint16Array(edges);
  const pointX: number[] = [];
  const pointY: number[] = [];
  let start = 0;
  // An edge that is not wanted leaves its place in the lists to the next one.
  let edge = 0;
  const places = new Int32Array(edges).fill(-1);
  for (let number = 0; number < edges; number += 1) {
    start += reader.unsigned();
    const end = start + reader.signed();
    if (start >= nodes || end < 0 || end >= nodes) throw new Error('a road leads to a node that is not in the file');
    first[edge] = start;
    second[edge] = end;
    flags[edge] = reader.byte();
    lanes[edge] = reader.byte();
    width[edge] = reader.byte();
    street[edge] = reader.unsigned();
    pointX.push(nodeX[start]);
    pointY.push(nodeY[start]);
    [x, y] = [Math.round(nodeX[start] * UNITS_PER_M), Math.round(nodeY[start] * UNITS_PER_M)];
    for (let left = reader.unsigned(); left > 0; left -= 1) {
      pointX.push((x += reader.signed()) / UNITS_PER_M);
      pointY.push((y += reader.signed()) / UNITS_PER_M);
    }
    pointX.push(nodeX[end]);
    pointY.push(nodeY[end]);
    shape[edge + 1] = pointX.length;
    if (isWanted(nodeX[start], nodeY[start])) places[number] = edge++;
    else pointX.length = pointY.length = shape[edge];
  }
  return {
    names,
    nodes,
    edges: edge,
    nodeX,
    nodeY,
    nodeZ,
    first: first.subarray(0, edge),
    second: second.subarray(0, edge),
    flags: flags.subarray(0, edge),
    lanes: lanes.subarray(0, edge),
    width: width.subarray(0, edge),
    street: street.subarray(0, edge),
    shape: shape.subarray(0, edge + 1),
    pointX: Float32Array.from(pointX),
    pointY: Float32Array.from(pointY),
    directions: readDirections(reader, places),
  };
}
