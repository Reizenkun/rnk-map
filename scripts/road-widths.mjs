/**
 * Finds the room for the name of a street in the drawing of the map: the middle of the drawn road and its width. So a name
 * can grow with its road and stay on it.
 */
import { SHADE_STEP } from '../src/data/ground-file.ts';
import { RAMP } from '../src/ground/paint.ts';

const CELL_M = 20;
const STEP_M = 0.5;
/** The road is looked for this far to each side. */
const MOST_M = 25;
/** A name beside its road goes to the road when that is no farther away than this. */
const BESIDE_M = 8;
/** The road counts at the middle of the name and this far from it on both sides. */
const ALONG_M = 15;

/** `labels.json` with each spot in the middle of its drawn road, and the width of the road in metres at the end of the spot. */
export function withRoadWidths(labels, ground) {
  const isRoad = roadsOf(ground);
  const spots = labels.spots.map((spot) => {
    // The names of a release have their widths already.
    if (spot.length > 6) return spot;
    const [street, x, y, angle, zoom, roadClass] = spot;
    const [dx, dy] = [Math.cos((angle * Math.PI) / 180), -Math.sin((angle * Math.PI) / 180)];
    // `along` goes with the letters, `up` to their left.
    const isRoadAt = (along, up) => isRoad(x + along * dx - up * dy, y + along * dy + up * dx);
    const start = offsets(BESIDE_M).find((up) => isRoadAt(0, up));
    if (start === undefined) return [street, x, y, angle, zoom, roadClass, 0];
    // The strip that is road at each of the three places: straight letters fit into it.
    let [low, high] = [-Infinity, Infinity];
    for (const along of [-ALONG_M, 0, ALONG_M]) {
      let [down, up] = [start, start];
      while (down > start - MOST_M && isRoadAt(along, down - STEP_M)) down -= STEP_M;
      while (up < start + MOST_M && isRoadAt(along, up + STEP_M)) up += STEP_M;
      [low, high] = [Math.max(low, down), Math.min(high, up)];
    }
    const middle = (low + high) / 2;
    const place = [x - middle * dy, y + middle * dx].map((metres) => Math.round(metres * 10) / 10);
    return [street, ...place, angle, zoom, roadClass, high - low];
  });
  return { ...labels, spots };
}

/** 0 and the steps to both sides of it, the nearest first. */
function offsets(most) {
  return Array.from({ length: (2 * most) / STEP_M + 1 }, (_, i) => (i % 2 === 0 ? i / 2 : -(i + 1) / 2) * STEP_M);
}

/** A function that tells whether a place is on a drawn road. A grid holds the triangles in each of its cells. */
function roadsOf({ groups, corners, indices, shades }) {
  const isRoadShade = (shade) => RAMP[Math.round(shade / SHADE_STEP)].startsWith('road');
  const cells = new Map();
  const cellOf = (metres) => Math.floor(metres / CELL_M);
  for (const { start, count } of ['base-road', 'road'].flatMap((name) => groups.get(name)?.chunks ?? [])) {
    for (let i = start; i < start + count; i += 3) {
      const triangle = [...indices.subarray(i, i + 3)];
      if (!isRoadShade(shades[triangle[0]])) continue;
      const [x, y] = [0, 1].map((axis) => triangle.map((corner) => corners[corner * 2 + axis]));
      for (let column = cellOf(Math.min(...x)); column <= cellOf(Math.max(...x)); column += 1) {
        for (let row = cellOf(Math.min(...y)); row <= cellOf(Math.max(...y)); row += 1) {
          const key = `${column},${row}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push([x, y]);
        }
      }
    }
  }
  return (left, top) =>
    (cells.get(`${cellOf(left)},${cellOf(top)}`) ?? []).some(([x, y]) => {
      // A place in a triangle is on the same side of its three edges.
      const sides = [0, 1, 2].map((a) => {
        const b = (a + 1) % 3;
        return (x[b] - x[a]) * (top - y[a]) - (y[b] - y[a]) * (left - x[a]);
      });
      return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
    });
}
