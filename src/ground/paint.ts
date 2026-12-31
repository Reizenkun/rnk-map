/**
 * What the ground draws, from the bottom to the top. Each step takes one group of the file and names its colour: the CSS
 * variable `--rnk-map-<colour>` in styles/rnk-map.css.
 *
 * Far away the land is calm: large areas, and the big roads as lines, because the drawn roads are thinner than a pixel there.
 * Near, the detailed land comes and the lines go.
 */

/** Zooms: nothing of the change shows up to the first one, all of it from the second one on. */
type ZoomRange = readonly [none: number, all: number];

/** Triangles with a colour for each corner, from the ramp. */
interface MeshStep {
  readonly form: 'mesh';
  readonly group: string;
}

interface AreaStep {
  readonly form: 'area';
  readonly group: string;
  readonly colour: string;
}

/** A line is as wide as in the world, but at least `leastPx`. */
interface LineStep {
  readonly form: 'line';
  readonly group: string;
  readonly colour: string;
  readonly leastPx: number;
}

export type PaintStep = MeshStep | AreaStep | LineStep;

/**
 * The colours of a `mesh`: the shade of a corner is a place on this ramp, `SHADE_STEP` from one colour to the next. So the
 * shade under a bridge is a colour between two others.
 */
export const RAMP = [
  'sea-deep',
  'sea-middle',
  'sea',
  'sea-shore',
  'land',
  'building',
  'road-small',
  'road-shade',
  'road',
  'rail',
  'rail-shade',
] as const;
/** The sea beyond the edge of the file. */
export const BACKGROUND = 'sea-deep';

export const ROUTE_STEPS = [
  { colour: 'route-edge', widthPx: 9.4 },
  { colour: 'route', widthPx: 7 },
] as const;

/** The groups of the land and their colours. The far ones have `far-` in front of the group. */
const LAND = [
  ['city', 'city'],
  ['sand', 'sand'],
  ['dirt', 'dirt'],
  ['rock', 'rock'],
  ['marsh', 'marsh'],
  ['wood', 'wood'],
  ['park', 'park'],
  ['relief1', 'hill-low'],
  ['relief2', 'hill-high'],
] as const;

const LINES_GO: ZoomRange = [2.6, 3.4];
const NEAR_LAND_COMES: ZoomRange = [3.2, 3.6];

const mesh = (group: string): PaintStep => ({ form: 'mesh', group });
const BELOW: readonly PaintStep[] = [mesh('sea'), mesh('land')];
const FAR_LAND: readonly PaintStep[] = LAND.map(([group, colour]) => ({ form: 'area', group: `far-${group}`, colour }));
const NEAR_LAND: readonly PaintStep[] = LAND.map(([group, colour]) => ({ form: 'area', group, colour }));
const ABOVE: readonly PaintStep[] = [
  mesh('base-house'),
  mesh('house'),
  { form: 'line', group: 'line-main', colour: 'road', leastPx: 1.5 },
  { form: 'line', group: 'line-freeway', colour: 'road', leastPx: 2.5 },
  mesh('base-road'),
  mesh('road'),
];

/** The names of all colours that the canvas draws with. */
export const COLOURS: readonly string[] = [
  ...new Set([...RAMP, ...LAND.map(([, colour]) => colour), ...ROUTE_STEPS.map(({ colour }) => colour)]),
];

/** A part of the picture and how much of the screen it takes, from 0 to 1. */
interface Part {
  readonly steps: readonly PaintStep[];
  readonly share: number;
}

/** The parts of the picture at a zoom, the lowest first. */
export function partsAt(zoom: number): readonly Part[] {
  const share = shareIn(NEAR_LAND_COMES, zoom);
  const [below, above]: [Part, Part] = [
    { steps: BELOW, share: 1 },
    { steps: ABOVE, share: 1 },
  ];
  const far: Part = { steps: FAR_LAND, share: 1 };
  if (share === 0) return [below, far, above];
  if (share === 1) return [below, { steps: NEAR_LAND, share }, above];
  // The plain land again: the near land does not cover all of the far one.
  return [below, far, { steps: [mesh('land'), ...NEAR_LAND], share }, above];
}

/** How much of the lines shows at a zoom, from 0 to 1. */
export function lineShareAt(zoom: number): number {
  return 1 - shareIn(LINES_GO, zoom);
}

function shareIn([none, all]: ZoomRange, zoom: number): number {
  const share = Math.min(1, Math.max(0, (zoom - none) / (all - none)));
  return share * share * (3 - 2 * share);
}
