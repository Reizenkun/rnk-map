/** Leads the player along a route: the driven part goes, and a player who leaves the route gets a new one. */
import type { Player, Point, Progress } from '../api.ts';
import type { MapFiles } from '../data/files.ts';
import type { Language } from '../names/language.ts';
import { Guide, restOf } from '../routes/guide.ts';
import { planRoute, restOfPlan, type Plan } from '../routes/planner.ts';
import type { Line } from '../routes/route-line.ts';
import type { Pose } from './player.ts';

/** The player is there when this many metres of the route are left... */
const ARRIVED_M = 12;
/** ...and its end, or the place itself, is this near as the crow flies. A lane can be this far from the middle of the road. */
const NEAR_M = 30;

export class Navigation {
  readonly #files: MapFiles;
  readonly #target: Point;
  #plan: Plan;
  #guide: Guide;
  #isPlanning = false;

  constructor(files: MapFiles, target: Point, plan: Plan) {
    this.#files = files;
    this.#target = target;
    this.#plan = plan;
    this.#guide = new Guide(plan.line);
  }

  /** Takes a position of the player and answers what is left of the way. */
  move(player: Player, nowMs: number, language: Language): Progress {
    const isLost = this.#guide.move(player.x, player.y, nowMs);
    if (isLost && !this.#isPlanning) void this.#planAnew(player);
    const rest = restOfPlan(this.#plan, this.#guide.at, language);
    return { ...rest, arrived: rest.distance < ARRIVED_M && this.#isNear(player) };
  }

  /** The place can lie off the road, so a player on foot does not have to come to the end of the route. */
  #isNear({ x, y }: Player): boolean {
    const { line } = this.#plan;
    const end = { x: line.x[line.x.length - 1], y: line.y[line.y.length - 1] };
    return [end, this.#target].some((place) => Math.hypot(place.x - x, place.y - y) < NEAR_M);
  }

  /** The line that is left for a player who stands at `pose` on the map. */
  lineFrom(pose: Pose): Line {
    return restOf(this.#plan.line, this.#guide.locate(pose.x, pose.y).at);
  }

  /** Without a way from here the old route stays, and the next position tries again. */
  async #planAnew(player: Player): Promise<void> {
    this.#isPlanning = true;
    const plan = await planRoute(this.#files, player, this.#target);
    this.#isPlanning = false;
    if (plan === null) return;
    this.#plan = plan;
    this.#guide = new Guide(plan.line);
  }
}
