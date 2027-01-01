/** Plans a route by road and tells it in words. */
import type { Player, Point, Route, Turn } from '../api.ts';
import type { MapFiles } from '../data/files.ts';
import type { Language } from '../names/language.ts';
import { restOf } from './guide.ts';
import { lineOf, type Line } from './route-line.ts';
import { turnsOf, type RouteTurn } from './turns.ts';

/** A route starts and ends at the nearest road within this many metres. */
const REACH_M = 1000;
/** A turn this near counts as done. */
const DONE_M = 2;

/** A route as the map uses it. */
export interface Plan {
  readonly line: Line;
  readonly turns: readonly RouteTurn[];
  readonly names: readonly (readonly [en: string, ru: string])[];
  readonly length: number;
  readonly seconds: number;
}

/** The fastest route, or `null`. The height and the heading of `from` help to find the right road at the start. */
export async function planRoute(files: MapFiles, from: Player, to: Point): Promise<Plan | null> {
  const graph = await files.roads();
  const start = graph.nearest(from, REACH_M);
  const end = graph.nearest({ x: to.x, y: to.y, z: to.z }, REACH_M);
  if (start === null || end === null) return null;
  const route = graph.route(start, end, from.heading);
  if (route === null) return null;
  const { length, seconds } = route;
  const { names, width } = graph.net.file;
  return { line: lineOf(route, width), turns: turnsOf(graph.net, route), names, length, seconds };
}

/** The fastest route for a page, or `null` when no road leads there or both places are at one point of the road. */
export async function findRoute(
  files: MapFiles,
  from: Player,
  to: Point,
  language: () => Language,
): Promise<Route | null> {
  const plan = await planRoute(files, from, to);
  return plan === null || plan.length === 0 ? null : routeOf(plan, language());
}

/** What is left of a route after `at` metres. */
export function restOfPlan(
  plan: Plan,
  at: number,
  language: Language,
): Pick<Route, 'distance' | 'duration' | 'nextTurn'> {
  const distance = Math.max(0, plan.length - at);
  const duration = plan.length === 0 ? 0 : (plan.seconds * distance) / plan.length;
  return { distance, duration, nextTurn: nextTurnOf(plan, at, language) };
}

export function routeOf(plan: Plan, language: Language): Route {
  const { x, y } = plan.line;
  return { ...restOfPlan(plan, 0, language), points: x.map((value, i) => ({ x: value, y: y[i] })) };
}

function nextTurnOf({ turns, line, names }: Plan, at: number, language: Language): Turn {
  const turn = turns.find((one) => one.at > at + DONE_M) ?? turns[turns.length - 1];
  const place = restOf(line, turn.at);
  const street = turn.street === 0 ? '' : language.nameOf(names[turn.street - 1]);
  return {
    at: { x: place.x[0], y: place.y[0] },
    distance: Math.max(0, turn.at - at),
    kind: turn.kind,
    street,
    instruction: language.instructionOf(turn.kind, street),
  };
}
