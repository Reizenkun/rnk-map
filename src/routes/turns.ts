/** Finds the turns of a route that the driver must hear about. */
import type { TurnKind } from '../api.ts';
import type { RoadRoute } from './road-graph.ts';
import type { RoadNet } from './road-net.ts';
import { MOTORWAY, RAMP } from './roads-file.ts';

/** The least angle of each kind of turn, in degrees. */
const BACK = 150;
const TURN = 45;
const SLIGHT = 18;
/** A road that goes on within this angle competes with the route at a fork. */
const AHEAD = 50;
/** Two turns closer than this many metres are one manoeuvre. */
const JOIN_M = 32;
/** The street after a turn is looked for over this many metres: the short pieces inside a crossing have no name. */
const NAME_WITHIN_M = 90;

export interface RouteTurn {
  /** Metres from the start of the route. */
  readonly at: number;
  readonly kind: TurnKind;
  /** 0 for no name, or the index in the names of the road file plus 1. */
  readonly street: number;
}

/** A turn with its angle in degrees, left is positive. `null` for a kind means that the road only goes on. */
interface RawTurn {
  at: number;
  kind: TurnKind | null;
  street: number;
  angle: number;
}

/** The turns in the order of the drive. The last one is `arrive`. */
export function turnsOf(net: RoadNet, { arcs, arcAt, length }: RoadRoute): RouteTurn[] {
  const joined: RawTurn[] = [];
  for (let i = 1; i < arcs.length; i += 1) {
    const angle = (net.angleOf(arcs[i - 1], arcs[i]) * 180) / Math.PI;
    const kind = kindAt(net, arcs[i - 1], arcs[i], angle);
    if (kind === null) continue;
    const street = streetFrom(net, arcs, arcAt, i);
    const last = joined.at(-1);
    if (last === undefined || arcAt[i] - last.at >= JOIN_M) {
      joined.push({ at: arcAt[i], kind, street, angle });
      continue;
    }
    // Turns that follow at once are one: a turn over two carriageways, a curve with a slip road. Their angles add up.
    last.angle += angle;
    last.street = street || last.street;
    last.kind = kind === 'merge' || kind === 'exit' ? kind : kindOfAngle(last.angle);
  }
  const turns = joined.flatMap(({ at, kind, street }): RouteTurn[] => (kind === null ? [] : [{ at, kind, street }]));
  return [...turns, { at: length, kind: 'arrive', street: 0 }];
}

/** The kind of the turn from one arc into the next, or `null` when the driver only follows the road. */
function kindAt(net: RoadNet, arc: number, next: number, angle: number): TurnKind | null {
  const size = Math.abs(angle);
  if (next === (arc ^ 1) || size > BACK) return 'back';
  const others = [...net.exitsOf(net.headOf(arc))].filter((exit) => exit !== next && exit !== (arc ^ 1));
  // With no other way out there is nothing to decide.
  if (others.length === 0) return null;
  if (size > TURN) return kindOfAngle(angle);
  const [before, after] = [net.classOf(arc), net.classOf(next)];
  if (before === MOTORWAY && after === RAMP) return 'exit';
  if (before === RAMP && after === MOTORWAY) return 'merge';
  // A fork: another road goes on in about the same direction, and this one bends away from it.
  const degreesOf = (exit: number): number => (Math.abs(net.angleOf(arc, exit)) * 180) / Math.PI;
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

/** The first name on the route from arc `i` on, over a short way. */
function streetFrom(net: RoadNet, arcs: readonly number[], arcAt: readonly number[], i: number): number {
  for (let k = i; k < arcs.length && arcAt[k] - arcAt[i] < NAME_WITHIN_M; k += 1) {
    const street = net.streetOf(arcs[k]);
    if (street !== 0) return street;
  }
  return 0;
}
