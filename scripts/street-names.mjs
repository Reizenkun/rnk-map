/**
 * Finds the room for the names of the streets in the drawing of the map: a straight piece of the drawn road, its middle and
 * its usual width. So a name can grow with its road and stay on it.
 */
import { SHADE_STEP } from '../src/data/ground-file.ts';
import { RAMP } from '../src/ground/paint.ts';
import { LARGE_ZOOM, NAME_STYLES, growthOf } from '../src/names/choice.ts';
import { scaleAt } from '../src/view/view.ts';

const CELL_M = 20;
const STEP_M = 0.5;
/** No road is wider than this: a crossing. */
const MOST_M = 45;
/** The line of the road graph can lie this far beside the drawn road. */
const BESIDE_M = 8;
/** The street is measured at each of these many metres, this many times to both sides of a spot. */
const PIECE_M = 4;
const PIECES = 40;
/** A name can move this many pieces to a better place. */
const MOVE_PIECES = 15;
/** A road that differs more than this from its usual width does so for a crossing. */
const USUAL_SHARE = 0.3;
/** A name moves away from a crossing: under all of its letters it is as bad as this many times the farthest move. */
const CROSSING_COST = 5;
/** With a crossing under more of the letters nobody knows where the road goes. */
const MOST_CROSSINGS = 0.5;
/** The width of a letter as a multiple of its size. */
const LETTER = 0.55;
/** The middle of the road can leave the straight line of the letters by this share of the width. */
const BEND_SHARE = 0.25;

/** How much a name grows on a road of this width when the map is near. */
const growthOn = (roadM) => growthOf({ kind: 'road', roadM }, { zoom: LARGE_ZOOM, scaleY: scaleAt(LARGE_ZOOM) });
/** A name smaller than half of the others looks like a mistake. */
const LEAST_GROWTH = growthOn(Infinity) / 2;

const median = (numbers) => numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)];
const mean = (numbers) => numbers.reduce((sum, one) => sum + one, 0) / numbers.length;

/** `labels.json` with each street name on a straight piece of its road, and the width of the road in metres at the end of the spot. */
export function placeStreetNames(labels, ground, roads) {
  // The names of a release have their places already.
  if (labels.spots.some((spot) => spot.length > 6)) return labels;
  const surfaceAt = surfacesOf(ground);
  const streets = streetsOf(roads);
  const spots = labels.spots.map((spot) => {
    const names = labels.streets[spot[0]];
    return bestPlace(spot, Math.max(...names.map((name) => name.length)), streets.get(names[0]) ?? [], surfaceAt);
  });
  return { ...labels, spots: spots.filter(Boolean) };
}

/** The spot at the best place near it for so many letters, or `null` when they have no room on this road. */
function bestPlace([street, x, y, angle, zoom, roadClass], letters, edges, surfaceAt) {
  const line = lineAt({ x, y }, edges);
  const drawn = line.map((point) => point && sectionAt(point, surfaceAt));
  const widthOf = ({ low, high }) => high - low;
  if (!drawn.some(Boolean)) return null;
  const width = median(drawn.filter(Boolean).map(widthOf));
  // Where the road is much wider or narrower there is a crossing or a turning lane.
  const sections = drawn.map((one) => (one && Math.abs(widthOf(one) - width) <= width * USUAL_SHARE ? one : null));
  // The middle of the drawn road. A crossing has none.
  const middles = sections.map((one, i) => {
    if (one === null) return null;
    const { x: left, y: top, dx, dy } = line[i];
    const side = (one.low + one.high) / 2;
    return { x: left - side * dy, y: top + side * dx };
  });
  const textM = (letters * LETTER * NAME_STYLES.road.sizePx * growthOn(width)) / scaleAt(LARGE_ZOOM);
  const half = Math.max(1, Math.round(textM / PIECE_M / 2));

  let best = null;
  for (let move = -MOVE_PIECES; move <= MOVE_PIECES; move += 1) {
    const [from, to] = [PIECES + move - half, PIECES + move + half];
    if (line[from] === null || line[to] === null) continue;
    const under = middles.slice(from, to + 1).filter(Boolean);
    const crossings = 1 - under.length / (to - from + 1);
    if (crossings > MOST_CROSSINGS) continue;
    const place = straight(under, line[PIECES + move]);
    if (place.bend > width * BEND_SHARE) continue;
    const cost = Math.abs(move) / MOVE_PIECES + CROSSING_COST * crossings;
    if (best === null || cost < best.cost) best = { ...place, cost };
  }
  if (best === null || growthOn(width) < LEAST_GROWTH) return null;
  // The letters keep the direction in which they can be read.
  const turn = (best.angle - angle + 720) % 360;
  const upright = turn > 90 && turn < 270 ? best.angle + 180 : best.angle;
  const round = (metres) => Math.round(metres * 10) / 10;
  return [
    street,
    round(best.x),
    round(best.y),
    Math.round(((upright + 540) % 360) - 180),
    zoom,
    roadClass,
    round(width),
  ];
}

/** The straight line nearest to some points: its place beside `centre`, its slant on the screen and the farthest point from it. */
function straight(points, centre) {
  const [x, y] = [mean(points.map((point) => point.x)), mean(points.map((point) => point.y))];
  const sum = (term) => points.reduce((total, point) => total + term(point.x - x, point.y - y), 0);
  const angle =
    Math.atan2(
      2 * sum((a, b) => a * b),
      sum((a, b) => a * a - b * b),
    ) / 2;
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const bend = Math.max(...points.map((point) => Math.abs((point.x - x) * dy - (point.y - y) * dx)));
  const along = (centre.x - x) * dx + (centre.y - y) * dy;
  return { x: x + along * dx, y: y + along * dy, bend, angle: (-angle * 180) / Math.PI };
}

/** The edges of the road graph by the English name of their street. */
function streetsOf({ names, edges, street, first, second, shape, pointX, pointY }) {
  const streets = new Map();
  for (let edge = 0; edge < edges; edge += 1) {
    if (street[edge] === 0) continue;
    const name = names[street[edge] - 1][0];
    if (!streets.has(name)) streets.set(name, []);
    const points = [];
    for (let i = shape[edge]; i < shape[edge + 1]; i += 1) points.push({ x: pointX[i], y: pointY[i] });
    streets.get(name).push({ nodes: [first[edge], second[edge]], points });
  }
  return streets;
}

/** Points on the street with its direction there: the nearest one to a place in the middle, `null` beyond the end of the street. */
function lineAt(place, edges) {
  let near = null;
  for (const edge of edges) {
    for (let i = 1; i < edge.points.length; i += 1) {
      const [a, b] = [edge.points[i - 1], edge.points[i]];
      const square = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      if (square === 0) continue;
      const share = Math.min(1, Math.max(0, ((place.x - a.x) * (b.x - a.x) + (place.y - a.y) * (b.y - a.y)) / square));
      const point = { x: a.x + share * (b.x - a.x), y: a.y + share * (b.y - a.y) };
      const away = Math.hypot(point.x - place.x, point.y - place.y);
      if (near === null || away < near.away) near = { away, point, edge, i };
    }
  }
  if (near === null) return Array(2 * PIECES + 1).fill(null);
  const { edge, point, i } = near;
  const ahead = walk(edges, edge, [point, ...edge.points.slice(i)], edge.nodes[1]);
  const back = walk(edges, edge, [point, ...edge.points.slice(0, i).reverse()], edge.nodes[0]);
  const turned = back.slice(1).map((one) => one && { ...one, dx: -one.dx, dy: -one.dy });
  return [...turned.reverse(), ...ahead];
}

/** Goes along the street from the first point, over its crossings straight on. */
function walk(edges, start, points, node) {
  const line = [...points];
  const seen = new Set([start]);
  const lengthOf = () =>
    line.slice(1).reduce((sum, one, i) => sum + Math.hypot(one.x - line[i].x, one.y - line[i].y), 0);
  let end = node;
  while (lengthOf() < PIECES * PIECE_M) {
    const [before, last] = [line.at(-2) ?? line[0], line.at(-1)];
    const ways = edges
      .filter((edge) => !seen.has(edge) && edge.nodes.includes(end))
      .map((edge) => ({ edge, way: edge.nodes[0] === end ? edge.points : edge.points.toReversed() }))
      .map((one) => ({ ...one, turn: cosine(before, last, one.way[1]) }))
      .filter(({ turn }) => turn > 0.5)
      .sort((a, b) => b.turn - a.turn);
    if (ways.length === 0) break;
    const [{ edge, way }] = ways;
    seen.add(edge);
    line.push(...way.slice(1));
    end = way === edge.points ? edge.nodes[1] : edge.nodes[0];
  }
  return Array.from({ length: PIECES + 1 }, (_, i) => pointAlong(line, i * PIECE_M));
}

function cosine(a, b, c) {
  const lengths = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y);
  return lengths === 0 ? 1 : ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / lengths;
}

function pointAlong(line, metres) {
  let left = metres;
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1], line[i]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > 0 && left <= length) {
      const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length];
      return { x: a.x + dx * left, y: a.y + dy * left, dx, dy };
    }
    left -= length;
  }
  return null;
}

/** The drawn road across its direction, from its right edge to its left one. `null` in a crossing and without a road. */
function sectionAt({ x, y, dx, dy }, surfaceAt) {
  const at = (up) => surfaceAt(x - up * dy, y + up * dx);
  const steps = Array.from(
    { length: (2 * BESIDE_M) / STEP_M + 1 },
    (_, i) => (i % 2 === 0 ? i : -i - 1) * (STEP_M / 2),
  );
  const start = steps.find((up) => at(up) !== null);
  if (start === undefined) return null;
  // Rails in a street are a part of it, rails beside it are not: the last road on each side counts.
  const edge = (step) => {
    let last = null;
    for (let up = start; at(up) !== null; up += step) {
      if (Math.abs(up - start) > MOST_M) return null;
      if (at(up) === 'road') last = up;
    }
    return last;
  };
  const [low, high] = [edge(-STEP_M), edge(STEP_M)];
  return low === null || high === null || high - low > MOST_M ? null : { low, high };
}

/** A function that tells what is drawn at a place: `road`, `rail` or `null`. A grid holds the triangles in each of its cells. */
function surfacesOf({ groups, corners, indices, shades }) {
  const cells = new Map();
  const cellOf = (metres) => Math.floor(metres / CELL_M);
  for (const { start, count } of ['base-road', 'road'].flatMap((name) => groups.get(name)?.chunks ?? [])) {
    for (let i = start; i < start + count; i += 3) {
      const triangle = [...indices.subarray(i, i + 3)];
      const surface = ['road', 'rail'].find((kind) =>
        RAMP[Math.round(shades[triangle[0]] / SHADE_STEP)].startsWith(kind),
      );
      if (surface === undefined) continue;
      const [x, y] = [0, 1].map((axis) => triangle.map((corner) => corners[corner * 2 + axis]));
      for (let column = cellOf(Math.min(...x)); column <= cellOf(Math.max(...x)); column += 1) {
        for (let row = cellOf(Math.min(...y)); row <= cellOf(Math.max(...y)); row += 1) {
          const key = `${column},${row}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push({ x, y, surface });
        }
      }
    }
  }
  return (left, top) => {
    // The upper one was drawn last.
    const found = cells.get(`${cellOf(left)},${cellOf(top)}`)?.findLast(({ x, y }) => {
      // A place in a triangle is on the same side of its three edges.
      const sides = [0, 1, 2].map((a) => {
        const b = (a + 1) % 3;
        return (x[b] - x[a]) * (top - y[a]) - (y[b] - y[a]) * (left - x[a]);
      });
      return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
    });
    return found?.surface ?? null;
  };
}
