// The blips of the game, and the markers and zones of other resources: puts them on the map, and keeps what the player has
// turned off.
import { colourOf, pictureOf } from './icons.js';

/** The browser keeps what the player has turned off. */
const SWITCHES_KEY = 'rnk-map:switches';
/** A waypoint this near to a marker is set on it. */
const SAME_PLACE_M = 2;

/** What `setMarker` of the library takes, or `setZone` for a zone. */
function markerOf(place) {
  const { x, y, label, color, scale, zone } = place;
  const ownColour = color === undefined ? undefined : colourOf(color);
  if (zone?.points !== undefined) {
    return { ...zone, label, color: ownColour, points: zone.points.map(([east, north]) => ({ x: east, y: north })) };
  }
  if (zone !== undefined) return { ...zone, x, y, label, color: ownColour };
  const icon = pictureOf(place);
  if (scale !== undefined) icon.style.setProperty('--blip-scale', scale);
  return { x, y, label, labelMode: 'hover', icon, color: ownColour };
}

const isZone = (place) => place.zone !== undefined;

/**
 * The key of a switch. Places with the same name and picture in one category are of one type. The key of a type starts with
 * that of its category, and each key starts with `ALL`.
 */
const ALL = '';
const categoryKeyOf = ({ category }) => `${category}\n`;
const typeKeyOf = (place) =>
  categoryKeyOf(place) + JSON.stringify([place.label, place.icon ?? place.sprite, place.color, isZone(place)]);

/** `onChange` runs after each change. It gets `false` when places have only moved: the list stays as it is then. */
export function createPlaces(onChange) {
  /** `{ place, type, marker }` by the id: the message of client.lua, the key of its type, and what the map has of it. */
  const entries = new Map();
  /** Whether the places show, by the key. The most exact key counts: that of the type, then that of the category. */
  const switches = new Map(JSON.parse(localStorage.getItem(SWITCHES_KEY) ?? '[]'));
  let map = null;
  let texts = {};

  const isOn = (type) =>
    switches.get(type) ?? switches.get(type.slice(0, type.indexOf('\n') + 1)) ?? switches.get(ALL) ?? true;

  /** Puts a place on the map, or takes it off. */
  function show({ place, marker }, isShown) {
    if (isZone(place)) map.setZone(place.id, isShown ? marker : null);
    else map.setMarker(place.id, isShown ? marker : null);
  }

  /** Answers whether the list changes. */
  function set(place) {
    const known = entries.get(place.id);
    const type = typeKeyOf(place);
    // The game gives the number of a blip that is gone to a new one, so a marker can come in place of a zone.
    if (known !== undefined && isZone(known.place) !== isZone(place)) show(known, false);
    // A marker that only moves keeps its picture.
    const isMove = known?.type === type && known.place.scale === place.scale && !isZone(place);
    const entry = { place, type, marker: isMove ? { ...known.marker, x: place.x, y: place.y } : markerOf(place) };
    entries.set(place.id, entry);
    show(entry, isOn(type));
    return known?.type !== type;
  }

  function remove(id) {
    const known = entries.get(id);
    if (known === undefined) return false;
    show(known, false);
    return entries.delete(id);
  }

  function nameOf({ label, icon, sprite, zone }) {
    if (label) return label;
    if (zone !== undefined) return texts.zone;
    return icon === undefined && sprite === undefined ? texts.marker : texts.unnamed;
  }

  return {
    /** Shows these places on a new map. With `null` as the map there are none. */
    use(nextMap, nextTexts, first = []) {
      map = nextMap;
      texts = nextTexts;
      entries.clear();
      for (const place of first) set(place);
      onChange(true);
    },
    /** An empty list of Lua can come as an empty object. */
    change({ set: changed = [], remove: removed = [] }) {
      const isNew = [...Object.values(changed).map(set), ...Object.values(removed).map(remove)];
      onChange(isNew.includes(true));
    },
    /** The place with this id, or `undefined`. */
    get: (id) => entries.get(id)?.place,
    /** The label of the marker that shows at a point, or `undefined`. */
    labelAt(point) {
      const isHere = ({ x, y }) => Math.hypot(x - point.x, y - point.y) < SAME_PLACE_M;
      const shown = [...entries.values()].filter(({ place, type }) => !isZone(place) && isOn(type));
      return shown.find(({ place }) => isHere(place) && place.label)?.place.label;
    },
    isOn,
    /** Shows or hides a type, a category or all places. */
    turn(key, isShown) {
      for (const known of [...switches.keys()]) if (known.startsWith(key)) switches.delete(known);
      switches.set(key, isShown);
      localStorage.setItem(SWITCHES_KEY, JSON.stringify([...switches]));
      for (const entry of entries.values()) if (entry.type.startsWith(key)) show(entry, isShown);
      onChange(true);
    },
    /** The categories with their types, by name: `{ key, name, types: [{ key, name, category, places }] }`. */
    list() {
      const categories = new Map();
      for (const { place, type } of entries.values()) {
        const key = categoryKeyOf(place);
        const name = texts.categories[place.category] ?? place.category;
        if (!categories.has(key)) categories.set(key, { key, name, types: new Map() });
        const { types } = categories.get(key);
        if (!types.has(type)) types.set(type, { key: type, name: nameOf(place), category: name, places: [] });
        types.get(type).places.push(place);
      }
      const byName = (a, b) => a.name.localeCompare(b.name);
      // The row of all the rest is the last one.
      const isRest = ({ key }) => key === categoryKeyOf({ category: 'other' });
      return [...categories.values()]
        .map((category) => ({ ...category, types: [...category.types.values()].sort(byName) }))
        .sort((a, b) => isRest(a) - isRest(b) || byName(a, b));
    },
  };
}
