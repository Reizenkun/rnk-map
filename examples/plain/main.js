// A small dispatch panel: units that move, calls to click, and the way from the nearest unit to a call.
// In a resource of yours the address is https://cfx-nui-rnk-map/web/rnk-map.js
import { createMap } from '../../dist/rnk-map.js';

// ?theme=light&language=ru
const query = new URLSearchParams(location.search);
const theme = query.get('theme') ?? 'dark';
const language = query.get('language') ?? 'en';
document.body.classList.toggle('light', theme === 'light');

const calls = [
  { id: 'call-1', title: 'Shots fired', place: 'Legion Square', x: 195, y: -934 },
  { id: 'call-2', title: 'Store robbery', place: 'Little Seoul', x: -711, y: -912 },
  { id: 'call-3', title: 'Car accident', place: 'La Mesa', x: 818, y: -1290 },
];
const units = [
  { id: 'unit-12', name: '12-A', x: 428, y: -981, z: 30 },
  { id: 'unit-14', name: '14-B', x: -560, y: -140, z: 38 },
  { id: 'unit-31', name: '31-C', x: -1096, y: -834, z: 20 },
];

const map = createMap(document.getElementById('map'), { theme, language, postals: 'hover' });
map.fitBounds([...calls, ...units]);
map.onMarkerClick((id) => {
  const call = calls.find((one) => one.id === id);
  if (call !== undefined) choose(call);
});

for (const { id, title, x, y } of calls) map.setMarker(id, { x, y, label: title });
for (const unit of units) map.setMarker(unit.id, { x: unit.x, y: unit.y, icon: (unit.icon = unitIcon(unit.name)) });

const list = document.getElementById('calls');
for (const call of calls) {
  const button = document.createElement('button');
  button.dataset.id = call.id;
  button.innerHTML = `<b>${call.title}</b><small>${call.place}</small>`;
  button.addEventListener('click', () => choose(call));
  list.append(document.createElement('li'));
  list.lastElementChild.append(button);
  map.nearestPostal(call).then(({ code }) => (button.querySelector('small').textContent = `${code}, ${call.place}`));
}

/** Shows the way of the unit that needs the least time. */
async function choose(call) {
  for (const button of list.querySelectorAll('button')) button.ariaPressed = String(button.dataset.id === call.id);
  const routes = await Promise.all(units.map((unit) => map.findRoute(unit, call)));
  const ways = units.map((unit, i) => ({ unit, route: routes[i] })).filter(({ route }) => route !== null);
  const best = ways.sort((a, b) => a.route.duration - b.route.duration)[0];
  if (best === undefined) return;
  map.setRoute(best.route);
  map.fitBounds(best.route.points);
  const kilometres = (best.route.distance / 1000).toFixed(1);
  document.getElementById('route').textContent = `Unit ${best.unit.name} is ${kilometres} km away.`;
}

/** A marker can be any element, so it can also come from a framework. */
function unitIcon(name) {
  const icon = document.createElement('div');
  icon.className = 'unit';
  icon.textContent = name;
  return icon;
}

// In a resource the server sends the positions. Here the units walk around a little. The same `icon` element is used again.
setInterval(() => {
  for (const unit of units) {
    unit.x += Math.random() * 6 - 3;
    unit.y += Math.random() * 6 - 3;
    map.setMarker(unit.id, { x: unit.x, y: unit.y, icon: unit.icon });
  }
}, 1000);
