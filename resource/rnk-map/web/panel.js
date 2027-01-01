// The list of places: categories that open, and in them a row for each type of places. A click on the picture of a type
// shows or hides it. A click on its name brings the map to the nearest place of this type, and the next click to the next one.
import { colourOf, pictureOf } from './icons.js';

/** The map comes at least this near to a place of the list. */
const NEAR_ZOOM = 5;
/** At most this many pictures stand in the row of a closed category. */
const PEEKS = 5;
/** At most this many types come out of a search: each row takes time, and one more letter finds the others. */
const HITS = 50;
const STEPS = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
/** The types of a category that is closed, and how they come and go: as `--opening` in page.css. */
const CLOSED = { height: '0px', padding: '0px', marginBottom: '0px', opacity: 0 };
const SLIDE = { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
const isCalm = matchMedia('(prefers-reduced-motion: reduce)');

const byId = (id) => document.getElementById(id);
/** A copy of a `<template>` in index.html. */
const copyOf = (id) => byId(id).content.firstElementChild.cloneNode(true);
/** For a search: capitals do not count, and many people write the Russian letter `ё` as `е`. */
const plain = (text) => text.toLowerCase().replaceAll('ё', 'е');

/** The elements become the children of `parent`. Those that stand in their place already are not touched and keep the focus. */
function fill(parent, elements) {
  for (const child of [...parent.children]) if (!elements.includes(child)) child.remove();
  elements.forEach((element, i) => {
    if (parent.children[i] !== element) parent.insertBefore(element, parent.children[i]);
  });
}

/** The picture of a place in the list. A marker without one has the pin of the map. */
function createPicture(place) {
  const picture = pictureOf(place);
  if (picture !== undefined) return picture;
  const pin = copyOf('pin-picture');
  if (place.color !== undefined) pin.style.color = colourOf(place.color);
  return pin;
}

/** The corners of a zone, or of a box around it. */
function cornersOf({ x, y, zone }) {
  if (zone.points !== undefined) return zone.points.map(([east, north]) => ({ x: east, y: north }));
  const reach = zone.radius ?? Math.hypot(zone.width, zone.height) / 2;
  return [-reach, reach].map((more) => ({ x: x + more, y: y + more }));
}

/** `getPlayer` answers where the player is. */
export function createPanel(places, getPlayer) {
  const [side, fold, box, all, list] = ['side', 'fold', 'places', 'all', 'categories'].map(byId);
  /** The elements by the key of their type or category. They stay while the list changes. */
  const rows = new Map();
  const openCategories = new Set();
  /** Those that open or close right now. Their rows are there until the end. */
  const moving = new Set();
  let isOpen = false;
  let categories = [];
  let map = null;
  let texts = {};
  /** The text of the search. Without one the list shows the categories. */
  let wanted = '';
  /** The place that the list has brought the map to: `{ key, from, place, picture }`. `from`: the player at the first step. */
  let visit = null;

  const allTypes = () => categories.flatMap(({ types }) => types);
  const typeOf = (wantedKey) => allTypes().find(({ key }) => key === wantedKey);

  /** The types with this text. A name that starts with it comes first, then one with a word that does. */
  function find(text) {
    const start = ` ${plain(text)}`;
    const rankOf = (type) => {
      const [name, category] = [type.name, type.category].map((one) => ` ${plain(one)}`);
      if (name.startsWith(start)) return 0;
      if (name.includes(start)) return 1;
      if (name.includes(plain(text))) return 2;
      return category.includes(start) ? 3 : 4;
    };
    return allTypes()
      .map((type) => ({ type, rank: rankOf(type) }))
      .filter(({ rank }) => rank < 4)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, HITS)
      .map(({ type }) => type);
  }

  // The rows -----------------------------------------------------------------------------------------------------------------

  /** Lights a row up or turns it dark. Of the types of a category some can be on and some off. */
  function showState(row, types) {
    const isOn = types.map(({ key }) => places.isOn(key));
    const state = !isOn.includes(false) ? 'true' : isOn.includes(true) ? 'mixed' : 'false';
    row.dataset.on = state;
    (row.querySelector('.switch') ?? row).setAttribute('aria-checked', state);
    row.querySelector('.hint').textContent = state === 'true' ? texts.hide : texts.show;
    row.querySelector('.number').textContent = types.reduce((sum, type) => sum + type.places.length, 0);
  }

  const turn = (key, row) => places.turn(key, row.dataset.on !== 'true');

  function createCategory({ key, name }) {
    const section = copyOf('category-row');
    const row = section.querySelector('.row');
    row.dataset.key = key;
    row.querySelector('.name').textContent = name;
    row.querySelector('.switch').setAttribute('aria-label', name);
    row.querySelector('.switch').addEventListener('click', () => turn(key, row));
    row.querySelector('.main').addEventListener('click', () => unfold(key, !openCategories.has(key)));
    return section;
  }

  function createType({ key, name, category, places: [place] }) {
    const row = copyOf('type-row');
    row.dataset.key = key;
    row.querySelector('.name').textContent = name;
    row.querySelector('.note').textContent = category;
    row.querySelector('.tile').append(createPicture(place));
    row.querySelector('.switch').setAttribute('aria-label', name);
    row.querySelector('.switch').addEventListener('click', () => turn(key, row));
    row.querySelector('.main').addEventListener('click', () => go(key, 1));
    row.querySelector('.back').addEventListener('click', () => go(key, -1));
    row.querySelector('.next').addEventListener('click', () => go(key, 1));
    return row;
  }

  function rowOf(one, create) {
    if (!rows.has(one.key)) rows.set(one.key, create(one));
    return rows.get(one.key);
  }

  function typeRow(type) {
    const row = rowOf(type, createType);
    const isHere = visit?.key === type.key;
    const count = type.places.length;
    showState(row, [type]);
    row.toggleAttribute('data-here', isHere);
    row.toggleAttribute('data-steps', isHere && count > 1);
    if (isHere) row.querySelector('.at').textContent = `${orderOf(type).indexOf(visit.place) + 1}/${count}`;
    return row;
  }

  function categoryRow(category) {
    const { key, types } = category;
    const section = rowOf(category, createCategory);
    const isUnfolded = openCategories.has(key);
    showState(section.querySelector('.row'), types);
    showPeek(section.querySelector('.peek'), types);
    section.querySelector('.main').setAttribute('aria-expanded', isUnfolded);
    fill(section.querySelector('.types'), isUnfolded || moving.has(key) ? types.map(typeRow) : []);
    return section;
  }

  /** The different pictures of a category, the most frequent first. */
  function showPeek(peek, types) {
    const pictures = new Map();
    for (const { places: ones } of [...types].sort((a, b) => b.places.length - a.places.length)) {
      const look = JSON.stringify([ones[0].icon ?? ones[0].sprite, ones[0].color]);
      if (!pictures.has(look)) pictures.set(look, ones[0]);
    }
    const shown = [...pictures].slice(0, PEEKS);
    const looks = shown.map(([look]) => look).join();
    if (peek.dataset.looks === looks) return;
    peek.dataset.looks = looks;
    peek.replaceChildren(...shown.map(([, place]) => createPicture(place)));
  }

  function show() {
    const types = allTypes();
    const known = new Set([...categories, ...types].map(({ key }) => key));
    for (const key of rows.keys()) if (!known.has(key)) rows.delete(key);
    fold.hidden = types.length === 0;
    fold.setAttribute('aria-expanded', isOpen);
    side.toggleAttribute('data-open', isOpen && types.length > 0);
    box.toggleAttribute('data-found', wanted !== '');
    all.hidden = types.length === 0 || wanted !== '';
    showState(all, types);
    fill(list, wanted === '' ? categories.map(categoryRow) : find(wanted).map(typeRow));
  }

  /** Opens or closes a category: its types slide out of its row, or back under it. On their way they take no other click. */
  function unfold(key, isUnfolded) {
    if (moving.has(key) || openCategories.has(key) === isUnfolded) return;
    if (isUnfolded) openCategories.add(key);
    else openCategories.delete(key);
    moving.add(key);
    show();

    // Only what is in view moves. The rows that have gone by under the row of the category stay there.
    const section = rows.get(key);
    const types = section.querySelector('.types');
    const above = isUnfolded ? 0 : Math.max(0, box.scrollTop - section.offsetTop);
    const scroll = box.scrollTop - above;
    const open = { height: `${Math.min(types.offsetHeight - above, box.clientHeight)}px`, opacity: 1 };
    const duration = isCalm.matches ? 0 : SLIDE.duration;
    const slide = types.animate(isUnfolded ? [CLOSED, open] : [open, CLOSED], { ...SLIDE, duration });
    types.scrollTop = above;
    box.scrollTop = scroll;
    void slide.finished.then(() => {
      moving.delete(key);
      show();
    });
    // A category that opens stays in view.
    const follow = () => {
      section.scrollIntoView({ block: 'nearest' });
      if (moving.has(key)) requestAnimationFrame(follow);
    };
    if (isUnfolded) follow();
  }

  // From place to place ------------------------------------------------------------------------------------------------------

  /** The places of the type that the player visits, from the nearest one on. */
  function orderOf({ places: ones }) {
    const farOf = ({ x, y }) => Math.hypot(x - visit.from.x, y - visit.from.y);
    return [...ones].sort((a, b) => farOf(a) - farOf(b));
  }

  /** Brings the map to the nearest place of a type, or from the one that it shows to the next one. */
  function go(key, step) {
    if (!places.isOn(key)) places.turn(key, true);
    if (visit?.key !== key) visit = { key, from: getPlayer() };
    const order = orderOf(typeOf(key));
    const at = order.indexOf(visit.place);
    visit.place = order[at === -1 ? 0 : (at + step + order.length) % order.length];
    visit.picture = pictureOf(visit.place);
    mark();
    if (visit.place.zone !== undefined) map.fitBounds(cornersOf(visit.place));
    else map.setView(visit.place, Math.max(map.getView().zoom, NEAR_ZOOM));
    show();
  }

  /** Puts the picture with the name on the place. */
  function mark() {
    const { x, y, color } = visit.place;
    const ownColour = color === undefined ? undefined : colourOf(color);
    map.setMarker('visit', { x, y, label: typeOf(visit.key).name, icon: visit.picture, color: ownColour });
  }

  function leave() {
    if (visit === null) return;
    visit = null;
    map.setMarker('visit', null);
    show();
  }

  // The keys -----------------------------------------------------------------------------------------------------------------

  /** As in a menu of the game: up and down go from row to row, left and right from place to place of a type. */
  function pressKey(event) {
    const step = STEPS[event.key];
    const row = event.target.closest('.row');
    if (step === undefined) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const stops = [...side.querySelectorAll('#code, button.row, .main')].filter((stop) => stop.offsetParent !== null);
      stops[stops.indexOf(row?.querySelector('.main') ?? event.target) + step]?.focus();
    } else if (row?.matches('.type')) go(row.dataset.key, step);
    else if (row?.matches('.category')) unfold(row.dataset.key, step > 0);
    else return;
    event.preventDefault();
  }

  side.addEventListener('keydown', pressKey);
  all.addEventListener('click', () => turn('', all));
  fold.addEventListener('click', () => {
    isOpen = !isOpen;
    show();
  });

  return {
    /** With `null` as the map there is no list. */
    use(nextMap, nextTexts) {
      map = nextMap;
      texts = nextTexts;
      visit = null;
      rows.clear();
      fold.title = texts.places;
      all.querySelector('.name').textContent = texts.all;
    },
    /** The places have changed. `isListNew`: not only by a move of one of them. */
    change(isListNew) {
      categories = places.list();
      if (visit !== null) {
        const place = typeOf(visit.key)?.places.find(({ id }) => id === visit.place.id);
        if (place === undefined || !places.isOn(visit.key)) return leave();
        visit.place = place;
        mark();
      }
      if (isListNew) show();
    },
    hasPlaces: () => categories.length > 0,
    /** Shows the types with this text, from the first one on. An empty text brings the categories back. */
    search(text) {
      if (text !== wanted) box.scrollTop = 0;
      wanted = text;
      show();
    },
    /** Brings the map to a place of the first type with this text. */
    goToFirst(text) {
      const [first] = find(text);
      if (first !== undefined) go(first.key, 1);
    },
    /** The place that the list has brought the map to, or `undefined`. */
    visited: () => visit?.place,
    /** Takes the mark off this place. */
    leave,
  };
}
