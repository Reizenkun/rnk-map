// The page of the resource. client.lua sends the player and the waypoint, and the page sends the clicks back.
import { createMap } from './rnk-map.js';
import { createPlaces } from './places.js';
import { createSearch } from './search.js';

const TEXTS = {
  en: {
    clear: 'Clear',
    close: 'Close',
    follow: 'Follow me',
    noRoad: 'No route by road',
    postal: 'postal',
    search: 'Postal code',
    noPostal: 'No such code',
    places: 'Places',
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
    clear: 'Убрать',
    close: 'Закрыть',
    follow: 'Следить за мной',
    noRoad: 'Нет пути по дорогам',
    postal: 'индекс',
    search: 'Индекс',
    noPostal: 'Такого индекса нет',
    places: 'Места',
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
let waypoint = null;
let hasPostals = false;
/** The name of the marker under the waypoint, or its postal code, or an empty text. */
let waypointName = '';
let clickSetsWaypoint = true;

function open(message) {
  const { language, theme, postals, zoom, player } = message;
  close();
  clickSetsWaypoint = message.clickSetsWaypoint;
  texts = TEXTS[language] ?? TEXTS.en;
  byId('clear').textContent = texts.clear;
  byId('close').title = texts.close;
  byId('follow').title = texts.follow;
  page.dataset.theme = theme;
  page.hidden = false;

  hasPostals = postals === 'hover' || postals === 'always';
  map = createMap(byId('map'), { language, theme, postals, center: player, zoom });
  map.onFollowChange((isFollowing) => byId('follow').setAttribute('aria-pressed', isFollowing));
  map.onProgress(showProgress);
  search.use(hasPostals ? map : null, texts);
  changePostals(message.changedPostals);
  places.use(map, texts, [...Object.values(message.blips), ...Object.values(message.markers)]);
  if (clickSetsWaypoint) map.onClick(({ x, y }) => post('setWaypoint', { x, y }));
  map.onMarkerClick(clickPlace);
  map.setPlayer(player);
  map.setFollow(true);
  showWaypoint(message.waypoint);
}

function close() {
  search.use(null, texts);
  places.use(null, texts);
  map?.destroy();
  map = null;
  page.hidden = true;
  card.hidden = true;
}

/** Shows the waypoint of the game with the way to it. `false` takes both away. */
async function showWaypoint(place) {
  waypoint = place || null;
  card.hidden = true;
  map.setMarker('waypoint', waypoint);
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
  byId('turn').textContent = texts.noRoad;
  byId('rest').textContent = waypointName;
  card.hidden = false;
}

/** A click on a blip or on a marker of another resource. The pin of the waypoint has no place in the list. */
function clickPlace(name) {
  const place = places.get(name);
  if (place === undefined) return;
  if (name.startsWith('marker:')) post('clickMarker', { name });
  if (clickSetsWaypoint) post('setWaypoint', { x: place.x, y: place.y });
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
  card.hidden = arrived;
  const minutes = Math.max(1, Math.round(duration / 60));
  const isHere = nextTurn.distance < 5;
  byId('turn').textContent = isHere
    ? nextTurn.instruction
    : `${lengthText(nextTurn.distance)}: ${nextTurn.instruction}`;
  byId('rest').textContent = [lengthText(distance), `${minutes} ${texts.min}`, waypointName].filter(Boolean).join(', ');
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
  player: ({ player }) => map?.setPlayer(player),
  waypoint: ({ waypoint: place }) => map && showWaypoint(place),
  markers: (change) => map && places.change(change),
  postals: ({ postals }) => map && changePostals(postals),
};
window.addEventListener('message', ({ data }) => actions[data.action]?.(data));

const search = createSearch(showPostal);
const places = createPlaces();
byId('close').addEventListener('click', () => post('close'));
byId('clear').addEventListener('click', () => post('clearWaypoint'));
byId('follow').addEventListener('click', () => map.setFollow(true));
window.addEventListener('keydown', ({ key }) => {
  if (key === 'Escape' && map !== null && !search.clear()) post('close');
});

// Without the game ---------------------------------------------------------------------------------------------------------
// In a normal browser the page opens by itself, so you can work on it: ?theme=light&language=ru&postals=always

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
