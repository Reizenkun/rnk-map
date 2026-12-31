// The blips of the game and the markers of other resources, with the panel that hides them by category.
import { colourOf, createIcon } from './icons.js';

/** The browser keeps the categories that the player has turned off. */
const HIDDEN_KEY = 'rnk-map:hidden-categories';
/** A waypoint this near to a marker is set on it. */
const SAME_PLACE_M = 2;

function readHidden() {
  return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]'));
}

function imageOf(address) {
  const image = new Image();
  image.className = 'icon';
  image.src = address;
  return image;
}

/** What `setMarker` of the library takes. */
function markerOf({ x, y, label, icon, sprite, color, radius }) {
  let picture;
  if (icon !== undefined) picture = imageOf(icon);
  else if (sprite !== undefined) picture = createIcon(sprite, colourOf(color));
  const ownColour = color === undefined ? undefined : colourOf(color);
  return { x, y, label, labelMode: 'hover', icon: picture, color: ownColour, radius };
}

const isSameLook = (a, b) => ['label', 'icon', 'sprite', 'color'].every((key) => a[key] === b[key]);

export function createPlaces() {
  const [panel, fold, count, list] = ['places', 'fold', 'count', 'categories'].map((id) => document.getElementById(id));
  /** `{ place, marker }` by the name: the message of client.lua, and what the map has of it. */
  const places = new Map();
  const hidden = readHidden();
  let map = null;
  let texts = {};
  /** The rows of the panel as text: they are made anew only when one of them changes. */
  let shownRows = '';

  const isShown = ({ place }) => !hidden.has(place.category);

  function rowOf(category, number) {
    const row = document.createElement('label');
    const box = document.createElement('input');
    const name = document.createElement('span');
    box.type = 'checkbox';
    box.checked = !hidden.has(category);
    box.addEventListener('change', () => turn(category, box.checked));
    name.textContent = texts.categories[category] ?? category;
    row.append(box, name, String(number));
    return row;
  }

  function showPanel() {
    const numbers = new Map();
    for (const { place } of places.values()) numbers.set(place.category, (numbers.get(place.category) ?? 0) + 1);
    if (JSON.stringify([...numbers]) === shownRows) return;
    shownRows = JSON.stringify([...numbers]);
    const nameOf = ([category]) => texts.categories[category] ?? category;
    // The row of all the rest is the last one.
    const rows = [...numbers].sort(
      (a, b) => (a[0] === 'other') - (b[0] === 'other') || nameOf(a).localeCompare(nameOf(b)),
    );
    panel.hidden = rows.length === 0;
    count.textContent = String(places.size);
    list.replaceChildren(...rows.map((row) => rowOf(...row)));
  }

  function turn(category, isOn) {
    if (isOn) hidden.delete(category);
    else hidden.add(category);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hidden]));
    for (const [name, entry] of places) {
      if (entry.place.category === category) map.setMarker(name, isOn ? entry.marker : null);
    }
  }

  function set(place) {
    const known = places.get(place.id);
    // A marker that only moves keeps its picture.
    const marker =
      known !== undefined && isSameLook(known.place, place)
        ? { ...known.marker, x: place.x, y: place.y, radius: place.radius }
        : markerOf(place);
    const entry = { place, marker };
    places.set(place.id, entry);
    map.setMarker(place.id, isShown(entry) ? marker : null);
  }

  fold.addEventListener('click', () => {
    fold.setAttribute('aria-expanded', String(fold.getAttribute('aria-expanded') !== 'true'));
  });

  return {
    /** Shows these places on a new map. With `null` as the map there are none. */
    use(nextMap, nextTexts, first = []) {
      map = nextMap;
      texts = nextTexts;
      fold.title = texts.places;
      shownRows = '';
      places.clear();
      this.change({ set: first });
    },
    /** An empty list of Lua can come as an empty object. */
    change({ set: changed = [], remove = [] }) {
      for (const place of Object.values(changed)) set(place);
      for (const name of Object.values(remove)) {
        places.delete(name);
        map.setMarker(name, null);
      }
      showPanel();
    },
    /** The place with this name, or `undefined`. */
    get: (name) => places.get(name)?.place,
    /** The label of the marker at a point, or `undefined`. */
    labelAt(point) {
      const isHere = ({ x, y }) => Math.hypot(x - point.x, y - point.y) < SAME_PLACE_M;
      return [...places.values()].find((entry) => isHere(entry.place) && entry.place.label)?.place.label;
    },
  };
}
