# Put the map into your phone, tablet or panel

## The map in an app that opens and closes

Make the map when your app opens, and destroy it when it closes. A map that you only hide keeps its video memory, and a new one opens in a fraction of a second.

```js
import { createMap } from 'https://cfx-nui-rnk-map/web/rnk-map.js';

let map = null;

export function openMapApp(element, player) {
  map = createMap(element, { theme: 'dark', center: player, zoom: 5 });
  map.setPlayer(player);
  map.setFollow(true);
}

export function closeMapApp() {
  map?.destroy();
  map = null;
}
```

- **The element needs a height.** `height: 100%` works only when each parent has a height too.
- **The style sheet comes first.** Link it in your page. When you add it with JavaScript, wait for its `load` event before you call `createMap`.
- **Rounded corners:** set `overflow: hidden` and `border-radius` on the element.
- **A phone that is drawn larger or smaller with `transform: scale()`:** clicks and drags still hit the right place. Drawn larger, the map stays sharp. Drawn smaller, it is sharper when you use `zoom` or a real size.
- **Buttons over the map:** put them beside the element of the map, not into it, and give them `position: absolute`.

## Vite, webpack and other bundlers

The library comes from another resource while the game runs, so your bundler must leave its address alone. In Vite this is a comment:

```js
const { createMap } = await import(/* @vite-ignore */ 'https://cfx-nui-rnk-map/web/rnk-map.js');
```

In webpack it is `/* webpackIgnore: true */`. A normal `import ... from 'https://...'` at the top of a file also works in most bundlers when you mark the address as external.

## Work outside the game

In your normal browser there is no address `cfx-nui-rnk-map`. Serve the folder `rnk-map` of the release with a static web server that sends `Access-Control-Allow-Origin: *`. Run this command in the folder that holds `rnk-map`:

```sh
npx http-server rnk-map --cors -p 8080
```

Import `http://localhost:8080/web/rnk-map.js` and link `http://localhost:8080/web/rnk-map.css`. The map finds `data` beside the library. Open your page over http, not as a file.

[examples/react](../examples/react) changes between the two addresses with the file `.env.development`.

## Vue and Svelte

Keep the map in a plain variable or in `shallowRef()`. `ref()` and `reactive()` wrap an object, and the wrapped map does not work.

## Set the waypoint of the game

```js
map.onClick(({ x, y }) => {
  map.setMarker('target', { x, y });
  fetch(`https://${GetParentResourceName()}/setWaypoint`, { method: 'POST', body: JSON.stringify({ x, y }) });
});
```

```lua
RegisterNUICallback('setWaypoint', function(data, answer)
    SetNewWaypoint(data.x + 0.0, data.y + 0.0)
    answer('ok')
end)
```

## A Leaflet map with other units

The layer needs places as `[y, x]` in metres. It reads the scale from the map, so your zooms and your `L.Transformation` can stay as they are. The x axis must go straight to the east and the y axis straight to the north, each with an even scale: the layer refuses a turned map and a projection of the earth, such as the one that Leaflet takes without the option `crs`.

A CRS like this one, which many maps of the game use, works without a change:

```js
const crs = L.extend({}, L.CRS.Simple, {
  transformation: new L.Transformation(0.02072, 117.3, -0.0205, 172.8),
});
```

If your map counts in pixels of a picture, move that calculation into the CRS. You need two places far apart that you know in both units:

```js
// The same two places in metres of the game and in pixels of your picture at zoom 0.
const a = { x: -3500, y: -3500, left: 40, top: 230 };
const b = { x: 4000, y: 7000, left: 200, top: 20 };

const scaleX = (b.left - a.left) / (b.x - a.x);
const scaleY = (b.top - a.top) / (b.y - a.y);
const crs = L.extend({}, L.CRS.Simple, {
  transformation: new L.Transformation(scaleX, a.left - scaleX * a.x, scaleY, a.top - scaleY * a.y),
});
```

After that every marker takes `[y, x]` in metres, and your old tiles still lie where they were.

To check it, put a marker on a place that you can see: the middle of Legion Square is at `x = 195, y = -934`, and the end of the pier of Del Perro is at `x = -1850, y = -1250`.

## Your own tiles with the layer

The layer draws the ground under the tiles of Leaflet and the names over them. So a tile layer covers the drawing and leaves the names. It also covers the route. Draw that with Leaflet then:

```js
const satellite = L.tileLayer('https://cfx-nui-my-phone/web/satellite/{z}/{x}/{y}.jpg').addTo(map);

const route = await world.findRoute(from, to);
if (route) L.polyline(route.points.map(({ x, y }) => [y, x])).addTo(map);
```

## A copy in your own resource

The address of the resource `rnk-map` is the best way: one copy on the server, and one update for all pages. If you need a copy, take these files from its folder `web`, all from one release:

```text
rnk-map.js            or rnk-map-leaflet.js
rnk-map.css
data/ground.bin
data/labels.json
data/postals.json     only for the postal codes
data/roads.bin
```

Keep the folder `data` beside the library, and add all of them to `files` in your `fxmanifest.lua`. When a bundler packs the library into your own script, the library cannot know its place any more: give the option `dataUrl`.

Do not put the map files into a paid resource: see [NOTICE.md](../NOTICE.md). Ask your users to install `rnk-map`, and use its address.

The library and the map files carry a version. When they do not fit, the map says so.
