/** Finds the turns of a route that the driver must hear about. */
import type { TurnKind } from '../api.ts';
import { restOf } from './guide.ts';
import type { RoadRoute } from './road-graph.ts';
import type { RoadNet } from './road-net.ts';
import { MOTORWAY, RAMP } from './roads-file.ts';

/** The least angle of each kind of turn, in degrees. */
const BACK = 150;
const TURN = 45;
const SLIGHT = 18;
/** A road that goes on within this angle competes with the route at a fork. */
const AHEAD = 50;
/** A street bends by itself when each other way out turns this much more. */
const BEND = 30;
/** A street that turns less than this over a crossing only goes on. The way before and behind it is measured between... */
const GOES_ON = 25;
/** ...these metres from the crossing: its own nodes stand up to a lane beside the road. */
const NEAR_M = 12;
const FAR_M = 50;
/** The nodes of one crossing are closer than this many metres. Those of two crossings can be too... */
const CROSSING_M = 32;
/** ...but not closer than this: a road is wider. */
const ROAD_M = 10;
/** The street after a turn is looked for over this many metres: the short pieces inside a crossing have no name. */
const NAME_WITHIN_M = 90;

export interface RouteTurn {
  /** Metres from the start of the route. */
  readonly at: number;
  readonly kind: TurnKind;
  /** The index in the names of the road file plus 1, or 0 for no name and for the street that the driver is on already. */
  readonly street: number;
}

/** A turn with its angle in degrees, left is positive. `null` for a kind means that the road only goes on. */
interface RawTurn {
  /** The turn is from the arc before this one into it. */
  readonly arc: number;
  readonly at: number;
  /** The first arc behind it. A turn that has several parts ends in a later arc than `arc`. */
  after: number;
  kind: TurnKind | null;
  angle: number;
}

/** The turns in the order of the drive. The last one is `arrive`. */
export function turnsOf(net: RoadNet, route: RoadRoute): RouteTurn[] {
  const { arcs, arcAt, length } = route;
  const joined: RawTurn[] = [];
  for (let i = 1; i < arcs.length; i += 1) {
    const angle = (net.angleOf(arcs[i - 1], arcs[i]) * 180) / Math.PI;
    const kind = kindAt(net, arcs[i - 1], arcs[i], angle);
    if (kind === null) continue;
    const last = joined.at(-1);
    const gap = last === undefined ? Infinity : arcAt[i] - last.at;
    if (last === undefined || gap >= CROSSING_M || (gap >= ROAD_M && !isOneTurn(net, arcs, last, i, angle))) {
      joined.push({ arc: i, at: arcAt[i], after: i, kind, angle });
      continue;
    }
    // The parts of a turn over the two carriageways of a divided road. Their angles add up.
    last.angle += angle;
    last.after = i;
    last.kind = kind === 'merge' || kind === 'exit' ? kind : kindOfAngle(last.angle);
  }
  const turns = joined.flatMap(({ arc, at, after, kind }, n): RouteTurn[] => {
    if (kind === null) return [];
    const before = streetBefore(net, arcs, arcAt, arc);
    const { first, main } = streetsAfter(net, route, after, joined[n + 1]?.at ?? length, before);
    const street = main === before ? 0 : main;
    const isOnStreet = first === before || (main !== 0 && main === before);
    if (!isOnStreet || kind === 'exit' || kind === 'merge' || kind === 'back') return [{ at, kind, street }];
    const own = kindOnStreet(route, at, kind);
    return own === null ? [] : [{ at, kind: own, street }];
  });
  return [...turns, { at: length, kind: 'arrive', street: 0 }];
}

/**
 * Whether a turn that follows at once is a part of the last one. Each carriageway of a divided road has nodes of its own, so
 * one crossing can hold several turns. At two crossings the driver has to hear of both.
 */
function isOneTurn(net: RoadNet, arcs: readonly number[], last: RawTurn, i: number, angle: number): boolean {
  const [before, after] = [arcs[last.arc - 1], arcs[i]];
  const street = net.streetOf(before);
  // The street goes on behind the crossing, or the driver takes it back.
  if (street !== 0 && street === net.streetOf(after)) return true;
  if (last.angle * angle < 0 && Math.min(Math.abs(last.angle), Math.abs(angle)) > TURN) return false;
  const isOneWay = (arc: number): boolean => !net.isOpen(arc ^ 1);
  return (isOneWay(before) && isOneWay(after)) || arcs.slice(last.arc, i).every(isOneWay);
}

/** The kind of the turn from one arc into the next, or `null` when the driver only follows the road. */
function kindAt(net: RoadNet, arc: number, next: number, angle: number): TurnKind | null {
  const size = Math.abs(angle);
  if (next === (arc ^ 1) || size > BACK) return 'back';
  const others = [...net.exitsOf(net.headOf(arc))].filter((exit) => exit !== next && exit !== (arc ^ 1));
  // With no other way out there is nothing to decide.
  if (others.length === 0) return null;
  const degreesOf = (exit: number): number => (Math.abs(net.angleOf(arc, exit)) * 180) / Math.PI;
  const isSameStreet = net.streetOf(arc) !== 0 && net.streetOf(arc) === net.streetOf(next);
  if (isSameStreet && others.every((exit) => degreesOf(exit) > size + BEND)) return null;
  if (size > TURN) return kindOfAngle(angle);
  const [before, after] = [net.classOf(arc), net.classOf(next)];
  if (before === MOTORWAY && after === RAMP) return 'exit';
  if (before === RAMP && after === MOTORWAY) return 'merge';
  // A fork: another road goes on in about the same direction, and this one bends away from it.
  const ahead = others.filter((exit) => degreesOf(exit) < AHEAD);
  if (ahead.length === 0 || size <= SLIGHT) return null;
  const isMainRoad = ahead.some((exit) => degreesOf(exit) > size + 3 && net.streetOf(exit) !== net.streetOf(arc));
  return isMainRoad ? null : kindOfAngle(angle);
}

function kindOfAngle(angle: number): TurnKind | null {
  const size = Math.abs(angle);
  const side = angle > 0 ? 'left' : 'right';
  if (size > BACK) return 'back';
  if (size > TURN) return side;
  return size > SLIGHT ? `slight-${side}` : null;
}

/**
 * The kind of a turn that stays on its street, or `null` when the street goes on. The angle at one node says little here.
 * `kind` is the one of that angle: a sharp turn keeps it.
 */
function kindOnStreet(route: RoadRoute, at: number, kind: TurnKind): TurnKind | null {
  const rest = route.length - at;
  const before = directionOf(route, Math.max(0, at - FAR_M), at > 2 * NEAR_M ? at - NEAR_M : at);
  const after = directionOf(route, rest > 2 * NEAR_M ? at + NEAR_M : at, Math.min(route.length, at + FAR_M));
  const degrees = (Math.atan2(Math.sin(after - before), Math.cos(after - before)) * 180) / Math.PI;
  if (Math.abs(degrees) < GOES_ON) return null;
  return Math.abs(degrees) > BACK ? kind : kindOfAngle(degrees);
}

/** The direction from one place of the route to another, both in metres from its start. */
function directionOf(route: RoadRoute, from: number, to: number): number {
  const [start, end] = [restOf(route, from), restOf(route, to)];
  return Math.atan2(end.y[0] - start.y[0], end.x[0] - start.x[0]);
}

/** The street that the driver comes from. The short pieces inside the crossing can have the name of the next street already. */
function streetBefore(net: RoadNet, arcs: readonly number[], arcAt: readonly number[], i: number): number {
  for (let k = i - 1; k >= 0; k -= 1) {
    const metres = arcAt[i] - arcAt[k];
    const street = net.streetOf(arcs[k]);
    if (metres >= CROSSING_M && (street !== 0 || metres > NAME_WITHIN_M)) return street;
  }
  return 0;
}

/**
 * The first name on the route from arc `i` on, and the one that the driver has to hear. Both are the same, unless the first
 * one is only that of a short piece inside the crossing, or still that of the street before: then the name with the most
 * metres counts. `end` is the place of the next turn. A name that comes behind it is not the one of this turn.
 */
function streetsAfter(
  net: RoadNet,
  { arcs, arcAt, length }: RoadRoute,
  i: number,
  end: number,
  before: number,
): { first: number; main: number } {
  const metres = new Map<number, number>();
  let first = 0;
  for (let k = i; k < arcs.length && arcAt[k] - arcAt[i] < NAME_WITHIN_M; k += 1) {
    const street = net.streetOf(arcs[k]);
    first ||= street;
    const until = Math.min(arcAt[k + 1] ?? length, end, arcAt[i] + NAME_WITHIN_M);
    if (street !== 0 && until > arcAt[k]) metres.set(street, (metres.get(street) ?? 0) + until - arcAt[k]);
  }
  if (first !== before && (metres.get(first) ?? 0) >= CROSSING_M) return { first, main: first };
  const [longest] = [...metres].sort((a, b) => b[1] - a[1]);
  return { first, main: longest?.[0] ?? 0 };
}
