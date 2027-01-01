/**
 * The island Cayo Perico. It is in the same files as the main land, and nothing belongs to both: no road joins them, and each
 * part of the drawing is on one of the two. A map without the option `cayoPerico` leaves the island out while it reads a file.
 */

/** The box around the island and the shallow sea at its coast, in metres. The main land is outside of it. */
export const CAYO_PERICO = { west: 3200, east: 6200, south: -6600, north: -3700 };

export function isOnCayoPerico(x: number, y: number): boolean {
  return x > CAYO_PERICO.west && x < CAYO_PERICO.east && y > CAYO_PERICO.south && y < CAYO_PERICO.north;
}

/** Whether what a file holds at this place belongs to the map. */
export type PlaceTest = (x: number, y: number) => boolean;

export const EVERYWHERE: PlaceTest = () => true;
export const ON_MAIN_LAND: PlaceTest = (x, y) => !isOnCayoPerico(x, y);
