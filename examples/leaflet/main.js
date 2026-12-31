// A map that runs on Leaflet, with RNK Map in place of the picture tiles. `L` is the Leaflet of this page.
// In a resource of yours the address is https://cfx-nui-rnk-map/web/rnk-map-leaflet.js
import { createLeafletLayer } from '../../dist/rnk-map-leaflet.js';

// ?theme=light&language=ru
const query = new URLSearchParams(location.search);
const theme = query.get('theme') ?? 'dark';
const language = query.get('language') ?? 'en';

// Leaflet wants [y, x]. With CRS.Simple one metre is one pixel at zoom 0, and each step down shows twice as much.
const map = L.map('map', { crs: L.CRS.Simple, minZoom: -5, maxZoom: 2, attributionControl: false });
map.setView([-900, 0], -2);

// Before: L.tileLayer('tiles/{z}/{x}/{y}.png').addTo(map)
const world = createLeafletLayer(L, { theme, language, postals: 'hover' }).addTo(map);

// Everything else of Leaflet works as before.
const garage = L.marker([-810, 215]).addTo(map).bindTooltip('Garage', { permanent: true, direction: 'top' });
L.circle([-1400, -400], { radius: 250, color: '#e5484d' }).addTo(map).bindPopup('A closed area');

// A click shows the way from the garage.
let target = null;
map.on('click', async ({ latlng }) => {
  const from = { x: garage.getLatLng().lng, y: garage.getLatLng().lat };
  const to = { x: latlng.lng, y: latlng.lat };
  const route = await world.findRoute(from, to);
  world.setRoute(route);
  target?.remove();
  const text = route === null ? 'No road leads there' : `${(route.distance / 1000).toFixed(1)} km`;
  target = L.circleMarker(latlng, { radius: 7 }).addTo(map).bindTooltip(text, { permanent: true });
});
