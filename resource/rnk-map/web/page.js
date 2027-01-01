// The page of the resource. client.lua sends the player and the waypoint, and the page sends the clicks back.
import { createMap } from './rnk-map.js';
import { createPanel } from './panel.js';
import { createPlaces } from './places.js';
import { createSearch } from './search.js';

const TEXTS = {
  en: {
    clear: 'End the route',
    close: 'Close',
    follow: 'Follow me',
    noRoad: 'No route by road',
    postal: 'postal',
    find: 'Place or postal code',
    findPlace: 'Find a place',
    findPostal: 'Postal code',
    empty: 'Clear',
    nothing: 'Nothing found',
    noPostal: 'No such code',
    places: 'Places',
    all: 'All places',
    show: 'Show',
    hide: 'Hide',
    marker: 'Marker',
    zone: 'Zone',
    unnamed: 'Unnamed',
    categories: {
      areas: 'Areas',
      shops: 'Shops',
      services: 'Services',
      vehicles: 'Vehicles',
      style: 'Style',
      leisure: 'Food and leisure',
      work: 'Work',
      property: 'Property',
      other: 'Other',
    },
    m: 'm',
    km: 'km',
    min: 'min',
    numbers: 'en',
  },
  ru: {
    clear: 'Убрать маршрут',
    close: 'Закрыть',
    follow: 'Следить за мной',
    noRoad: 'Нет пути по дорогам',
    postal: 'индекс',
    find: 'Место или индекс',
    findPlace: 'Найти место',
    findPostal: 'Индекс',
    empty: 'Очистить',
    nothing: 'Ничего не найдено',
    noPostal: 'Такого индекса нет',
    places: 'Места на карте',
    all: 'Все места',
    show: 'Показать',
    hide: 'Скрыть',
    marker: 'Метка',
    zone: 'Зона',
    unnamed: 'Без названия',
    categories: {
      areas: 'Зоны',
      shops: 'Магазины',
      services: 'Службы',
      vehicles: 'Транспорт',
      style: 'Внешность',
      leisure: 'Еда и отдых',
      work: 'Работа',
      property: 'Недвижимость',
      other: 'Прочее',
    },
    m: 'м',
    km: 'км',
    min: 'мин',
    numbers: 'ru',
  },
};

/** Farther away than this many metres a code says nothing about the waypoint. */
const POSTAL_NEAR_M = 200;
/** The search comes at least this near. */
const SEARCH_ZOOM = 5.5;

const byId = (id) => document.getElementById(id);
const page = byId('page');
const card = byId('card');

/** The map while it is open. It goes when the page closes, so it takes no video memory then. */
let map = null;
let texts = TEXTS.en;
let player = null;
let waypoint = null;
let hasPostals = false;
/** The animation of a page that goes, or `null`. */
let closing = null;
/** The name of the marker under the waypoint, or its postal code, or an empty text. */
let waypointName = '';
let clickSetsWaypoint = true;

function open(message) {
  const { language, theme, postals, zoom, cayoPerico } = message;
  clear();
  ({ player, clickSetsWaypoint } = message);
  texts = TEXTS[language] ?? TEXTS.en;
  byId('clear').title = texts.clear;
  byId('close').title = texts.close;
  byId('follow').title = texts.follow;
  page.dataset.theme = theme;
  page.hidden = false;

  hasPostals = postals === 'hover' || postals === 'always';
  map = createMap(byId('map'), { language, theme, postals, cayoPerico, center: player, zoom });
  map.onFollowChange((isFollowing) => byId('follow').setAttribute('aria-pressed', isFollowing));
  map.onProgress(showProgress);
  panel.use(map, texts);
  search.use(map, texts, hasPostals);
  changePostals(message.changedPostals);
  places.use(map, texts, [...Object.values(message.blips), ...Object.values(message.markers)]);
  map.onClick(clickMap);
  map.onMarkerClick(clickPlace);
  map.setPlayer(player);
  map.setFollow(true);
  showWaypoint(message.waypoint);
}

/** The page and the map in it fade away together. */
function close() {
  if (map === null || closing !== null) return;
  const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timing = { duration: isCalm ? 0 : 140, easing: 'ease-in', fill: 'forwards' };
  closing = page.animate([{ opacity: 0, offset: 1 }], timing);
  closing.onfinish = clear;
}

function clear() {
  closing?.cancel();
  closing = null;
  panel.use(null, texts);
  search.use(null, texts, false);
  places.use(null, texts);
  map?.destroy();
  map = null;
  page.hidden = true;
  hideCard();
}

/** Each place has a pin of its own, so that the pin goes from the last place and comes at the new one. */
const pinOf = ({ x, y }) => `waypoint ${x} ${y}`;

/** Shows the waypoint of the game with the way to it. `false` takes both away. */
async function showWaypoint(place) {
  if (waypoint !== null) map.setMarker(pinOf(waypoint), null);
  waypoint = place || null;
  // The way to another place only changes what the card says.
  if (waypoint === null) hideCard();
  else map.setMarker(pinOf(waypoint), waypoint);
  const [shownMap, shownWaypoint] = [map, waypoint];
  // The map was closed or the waypoint changed while a file or the route was on its way.
  const isOld = () => map !== shownMap || waypoint !== shownWaypoint;
  const label = waypoint === null ? undefined : places.labelAt(waypoint);
  const hasCode = hasPostals && waypoint !== null && label === undefined;
  const near = hasCode ? await map.nearestPostal(waypoint).catch(() => null) : null;
  if (isOld()) return;
  waypointName = label ?? (near !== null && near.distance < POSTAL_NEAR_M ? `${texts.postal} ${near.code}` : '');
  const route = await map.navigateTo(waypoint);
  if (route !== null || waypoint === null || isOld()) return;
  showCard('pin', '', texts.noRoad, waypointName);
}

function clickMap({ x, y }) {
  panel.leave();
  if (clickSetsWaypoint) post('setWaypoint', { x, y });
}

/** A click on a place, or on the mark that the list has put on one. The pin of the waypoint is no place. */
function clickPlace(id) {
  const place = id === 'visit' ? panel.visited() : places.get(id);
  if (place === undefined) return;
  panel.leave();
  if (place.id.startsWith('marker:')) post('clickMarker', { name: place.id });
  if (clickSetsWaypoint) post('setWaypoint', { x: place.x, y: place.y });
}

/** A name that is cut off at the right edge of the map goes to the left side of its picture. */
function keepInside({ target }) {
  const name = target.closest('.rnk-map-marker')?.querySelector('.rnk-map-label');
  if (!name) return;
  name.removeAttribute('data-left');
  const isCut = name.getBoundingClientRect().right > page.getBoundingClientRect().right;
  name.toggleAttribute('data-left', isCut);
}

/** The codes that other resources have added, moved or removed. `original`: the code is as in the file again. */
function changePostals(codes) {
  for (const { code, x, y, original } of Object.values(codes)) {
    if (original) map.setPostal(code);
    else map.setPostal(code, x === undefined ? null : { x, y });
  }
}

/** Goes to the code that the player looked for and sets the waypoint there. `null`: the player emptied the field. */
function showPostal(found) {
  map.setMarker('postal', found && !clickSetsWaypoint ? { ...found.at, label: found.code } : null);
  if (found === null) return;
  map.setView(found.at, Math.max(map.getView().zoom, SEARCH_ZOOM));
  if (clickSetsWaypoint) post('setWaypoint', found.at);
}

function showProgress({ distance, duration, nextTurn, arrived }) {
  if (arrived) return hideCard();
  const minutes = Math.max(1, Math.round(duration / 60));
  const rest = [lengthText(distance), `${minutes} ${texts.min}`, waypointName].filter(Boolean).join(', ');
  const isHere = nextTurn.distance < 5;
  return showCard(`turn-${nextTurn.kind}`, isHere ? '' : lengthText(nextTurn.distance), nextTurn.instruction, rest);
}

/** `picture`: the name of an icon in index.html. */
function showCard(picture, distance, turn, rest) {
  byId('turn-picture').setAttribute('href', `#glyph-${picture}`);
  byId('distance').textContent = distance;
  byId('turn').textContent = turn;
  byId('rest').textContent = rest;
  card.hidden = false;
  // The list ends 8 pixels above it.
  byId('side').style.setProperty('--card', `${card.offsetHeight + 8}px`);
}

function hideCard() {
  card.hidden = true;
  byId('side').style.removeProperty('--card');
}

function lengthText(metres) {
  if (metres < 1000) return `${Math.round(metres / 10) * 10} ${texts.m}`;
  return `${(metres / 1000).toLocaleString(texts.numbers, { maximumFractionDigits: 1 })} ${texts.km}`;
}

/** Sends a message to client.lua. */
function post(name, data = {}) {
  if (isBrowser) return answerInBrowser(name, data);
  return fetch(`https://${GetParentResourceName()}/${name}`, { method: 'POST', body: JSON.stringify(data) });
}

/** Tells client.lua that this page listens. It can load before client.lua does, so it asks until there is an answer. */
async function tellReady() {
  for (let tries = 0; tries < 40; tries += 1) {
    const answer = await post('ready').catch(() => null);
    if (answer?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

const actions = {
  open,
  close,
  player: (message) => {
    player = message.player;
    map?.setPlayer(player);
  },
  waypoint: ({ waypoint: place }) => map && showWaypoint(place),
  markers: (change) => map && places.change(change),
  postals: ({ postals }) => map && changePostals(postals),
};
window.addEventListener('message', ({ data }) => actions[data.action]?.(data));

/** The page is made for a screen of 1920 by 1080. On a larger one it grows with the screen, on a smaller one it does not shrink. */
function fitScreen() {
  page.style.setProperty('--scale', Math.max(1, Math.min(innerWidth / 1920, innerHeight / 1080)));
}
window.addEventListener('resize', fitScreen);
fitScreen();

const places = createPlaces((isListNew) => {
  panel.change(isListNew);
  search.rename();
});
const panel = createPanel(places, () => player);
const search = createSearch(panel, showPostal);
byId('close').addEventListener('click', () => post('close'));
byId('clear').addEventListener('click', () => post('clearWaypoint'));
byId('follow').addEventListener('click', () => map.setFollow(true));
byId('map').addEventListener('pointerover', keepInside);
window.addEventListener('keydown', ({ key }) => {
  if (key === 'Escape' && map !== null && !search.clear()) post('close');
});

// Without the game ---------------------------------------------------------------------------------------------------------
// In a normal browser the page opens by itself, so you can work on it:
// ?theme=light&language=ru&postals=always&cayoPerico=true

/** Some places to work with: [icon, colour, label, x, y, category, zone]. */
const SAMPLES = [
  [52, 2, '24/7 Supermarket', 26, -1347, 'shops'],
  [52, 2, '24/7 Supermarket', 374, 326, 'shops'],
  [110, 1, 'Ammu-Nation', 22, -1107, 'shops'],
  [60, 29, 'Police Station', 425, -980, 'services'],
  [61, 1, 'Hospital', 299, -585, 'services'],
  [108, 69, 'Fleeca Bank', 150, -1041, 'services'],
  [361, 5, 'Gas Station', -47, -1758, 'vehicles'],
  [357, 3, 'Parking', 215, -810, 'vehicles'],
  [446, 47, 'Mechanic', -337, -137, 'vehicles'],
  [73, 47, 'Clothes Shop', 72, -1399, 'style'],
  [93, 27, 'Bahama Mamas', -1388, -586, 'leisure'],
  [undefined, 1, undefined, -560, -930, 'areas', { radius: 150 }],
  [undefined, 2, 'Safe Zone', 195, -930, 'areas', { width: 250, height: 190, heading: 70 }],
  [
    undefined,
    46,
    'Gang Turf',
    80,
    -1260,
    'Gangs',
    {
      points: [
        [-90, -1180],
        [110, -1120],
        [250, -1250],
        [120, -1400],
        [60, -1290],
        [-70, -1360],
      ],
    },
  ],
  [1, 0xff8000ff, 'Meeting', -160, -1000, 'other'],
];

const isBrowser = typeof GetParentResourceName !== 'function';

function answerInBrowser(name, data) {
  if (name === 'close') close();
  else if (name !== 'clickMarker') showWaypoint(name === 'setWaypoint' && data);
}

if (!isBrowser) void tellReady();
else {
  const query = new URLSearchParams(location.search);
  open({
    language: query.get('language') ?? 'en',
    theme: query.get('theme') ?? 'dark',
    postals: query.get('postals') ?? 'hover',
    zoom: Number(query.get('zoom') ?? 4.5),
    cayoPerico: query.get('cayoPerico') === 'true',
    clickSetsWaypoint: true,
    player: { x: 215, y: -810, z: 30, heading: 160 },
    waypoint: false,
    blips: SAMPLES.map(([sprite, color, label, x, y, category, zone], i) => {
      return { id: `blip:${i}`, sprite, color, label, x, y, category, zone };
    }),
    markers: [],
    changedPostals: [],
  });
}
