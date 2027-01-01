# API

```js
import { createMap } from 'https://cfx-nui-rnk-map/web/rnk-map.js';

const map = createMap(element, options);
```

Every place is `{ x, y }` in metres of the game. `z` is optional. The type files `api.d.ts`, `rnk-map.d.ts` and `rnk-map-leaflet.d.ts` are in the folder `web` of the resource: copy them into a TypeScript project.

## Options

| Option       | Default                              |                                                                                                                                   |
| ------------ | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `theme`      | `'dark'`                             | `'dark'` or `'light'`.                                                                                                            |
| `language`   | `'en'`                               | `'en'`, `'ru'` or the code of [your own language file](language.md).                                                              |
| `center`     | the whole world                      | The place in the middle of the first view.                                                                                        |
| `zoom`       | the whole world                      | The first zoom.                                                                                                                   |
| `postals`    | `'off'`                              | The [postal codes](#postal-codes): `'off'`, `'hover'` or `'always'`.                                                              |
| `cayoPerico` | `false`                              | `true`: the island Cayo Perico is a part of the world, with its names and roads. It cannot change later: make a new map for that. |
| `dataUrl`    | the folder `data` beside the library | The address of the folder with the map files.                                                                                     |

## Zoom

Each step shows half as much of the world. The zoom can be any number up to 7, for example 4.5.

| Zoom | One pixel is | A map 1000 pixels wide shows |
| ---- | ------------ | ---------------------------- |
| 0    | 49 m         | more than the whole world    |
| 2    | 12 m         | the whole world              |
| 3    | 6 m          | the city                     |
| 4    | 3 m          | the centre of the city       |
| 5    | 1.5 m        | some blocks                  |
| 7    | 0.4 m        | one crossing and its houses  |

## View

|                              |                                                                                                                                                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `map.ready`                  | A promise. It settles when the first picture is on the screen, and fails when a file or WebGL2 is missing. It does not settle while the element has no height. You need not wait for it: every other function works at once. |
| `map.getView()`              | `{ center, zoom }`                                                                                                                                                                                                           |
| `map.setView(center, zoom?)` | Glides to a place.                                                                                                                                                                                                           |
| `map.fitBounds(points)`      | Glides to the view that shows all points.                                                                                                                                                                                    |
| `map.setFollow(enabled)`     | Keeps the player in the middle. It ends when the user drags the map, and with `setView` and `fitBounds`.                                                                                                                     |

## Markers and the player

|                             |                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `map.setMarker(id, marker)` | Adds a marker or changes the one with this id.                                                                |
| `map.setMarker(id, null)`   | Removes it.                                                                                                   |
| `map.setPlayer(player)`     | The position of the player: `{ x, y, z, heading }`. Call it with each new position. `null` removes the arrow. |

A marker has these fields:

| Field       |                                                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------------------------------- |
| `x`, `y`    | The place.                                                                                                           |
| `icon`      | The address of an image, or an element of your own. Its middle is on the place. Without an icon the marker is a pin. |
| `label`     | A text under the marker. It is shown as plain text, never as HTML.                                                   |
| `labelMode` | `'always'`, or `'hover'`: the label is there only while the cursor is on the marker. Default: `'always'`.            |
| `color`     | The colour of the pin, as in CSS.                                                                                    |

Give the same element as `icon` each time when a marker only moves. A new element makes the marker anew.

The box of the map has the zoom as a whole number, rounded down, in `data-zoom`. So your CSS can make the icons smaller when the map is far: `.rnk-map-box[data-zoom='2'] .my-icon { width: 18px; }`. The layer for Leaflet does not have it.

`heading` is in degrees as `GetEntityHeading` gives it: 0 is north, 90 is west. Without it the player is a dot. Give `z` too: it tells a bridge from the road below when a route starts.

## Zones

A zone is a coloured surface on the ground. It lies over the roads and under the route, the names and the markers.

```js
map.setZone('circle', { x: 120, y: -1940, radius: 150, color: '#ff8000', label: 'Grove Street' });
map.setZone('box', { x: 215, y: -810, width: 120, height: 60, heading: 20, color: 'rgb(0, 160, 255)' });
map.setZone('shape', {
  points: [
    { x: 0, y: 0 },
    { x: 300, y: 0 },
    { x: 0, y: 200 },
  ],
  opacity: 0.5,
});
map.setZone('box', null); // removes it
```

`setZone` with the same id changes the zone. Each zone has one of these forms:

| Fields                                    |                                                                                                                                                                  |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `x`, `y`, `radius`                        | A circle in metres around its middle.                                                                                                                            |
| `x`, `y`, `width`, `height` and `heading` | A box around its middle. The two lengths are metres from side to side, the width from west to east. `heading` turns it counter-clockwise in degrees. Default: 0. |
| `points`                                  | Any shape: its corners in their order, three at least, in either direction. The sides must not cross each other, and a shape has no holes.                       |

The other fields are optional:

| Field     |                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `label`   | The name of the zone. It comes at the cursor, above the postal code.                                                                       |
| `color`   | As in CSS. Default: the colour of the pin.                                                                                                 |
| `opacity` | How much of the ground the zone covers, from 0 to 1. With 0 it is not visible. Default: `0.36` in the dark theme, `0.44` in the light one. |

A small zone lies on a large one. The cursor names the smallest zone that has a name, and the colour of this zone gets a little stronger. A marker with a name of its own goes first. A click on a zone is a click on the map.

## Routes

|                                 |                                                                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `await map.findRoute(from, to)` | The fastest way by road. It changes nothing on the map.                                                                                                                         |
| `map.setRoute(route)`           | Shows a route that stays as it is. `null` removes it.                                                                                                                           |
| `await map.navigateTo(target)`  | Leads the player to a place. The route gets shorter on the way, and a new one is found when the player leaves it. It needs a player, so call `setPlayer` first. `null` ends it. |

`findRoute` and `navigateTo` answer a route, or `null` when no road leads there or when both places are at the same point of the road. No road leads from San Andreas to Cayo Perico.

| Field of a route |                                               |
| ---------------- | --------------------------------------------- |
| `distance`       | Metres by road.                               |
| `duration`       | Seconds.                                      |
| `points`         | The line.                                     |
| `nextTurn`       | `{ at, distance, kind, street, instruction }` |

In `nextTurn`, `at` is the place of the turn, `distance` the metres to it and `street` the street after the turn. `street` is empty when that road has no name, and when the player is on that street already. The game itself writes these names without a full stop, `Strawberry Ave` and not `Strawberry Ave.`, so take that into account when you compare them.

`kind` is `left`, `right`, `slight-left`, `slight-right`, `back`, `exit`, `merge` or `arrive`. `instruction` is the turn as a sentence in the language of the map.

`setRoute` also takes a line of your own: `map.setRoute({ points: [{ x, y }, { x, y }] })`.

## Postal codes

|                                  |                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `map.setPostals(mode)`           | `'off'`, `'hover'` or `'always'`.                                                                                                                 |
| `await map.nearestPostal(point)` | The nearest code to a place: `{ code, at, street, distance }`. `null` only when the file has no codes.                                            |
| `await map.findPostal(code)`     | Where a code is: `{ code, at, street }`. `null` when there is no such code.                                                                       |
| `await map.searchPostals(text)`  | The codes that start with a text, five at the most: a list of `{ code, at, street }`. Capitals do not matter.                                     |
| `map.setPostal(code, place)`     | Adds a code of your own to this map, or moves the code with the same text. `null` removes it. Without a `place` the code is again as in the file. |

- `'hover'` shows the code and the nearest street in a small label at the cursor, at every zoom. The label is not there while the map is dragged, for a finger, and more than 200 m away from the nearest code.
- `'always'` writes the codes on the map: far away some of them, near all of them. The other names go before them.

`at` is the place of the code, `street` the nearest street in the language of the map, and `distance` the metres from the point to the code. `street` is empty when no street is within 200 m. Both functions work in each mode.

`nearestPostal` answers a code also when it is far away, so look at `distance` when a place can lie in the sea, in the mountains or on Cayo Perico, which has no codes.

A code is a text, so `setPostal('LS-12', { x: 215, y: -810 })` is as good as a number. The change counts for this map only: for both modes, for `nearestPostal`, `findPostal` and `searchPostals`. The file stays as it is.

The library has no search field. The one of the resource is in [search.js](../resource/rnk-map/web/search.js), and it uses `searchPostals`.

## Events

Each function returns another one that removes the handler.

|                                       |                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `map.onClick((point) => {})`          | A click on the map, but not on a marker.                                                                                                                                       |
| `map.onMarkerClick((id) => {})`       | A click on a marker.                                                                                                                                                           |
| `map.onFollowChange((enabled) => {})` | `setFollow` started or ended, also when a drag ended it.                                                                                                                       |
| `map.onProgress((progress) => {})`    | After each `setPlayer` while `navigateTo` leads the player: `{ distance, duration, nextTurn, arrived }`. With `arrived: true` the route goes away and no further call follows. |

## Look and end

|                               |                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------ |
| `map.setTheme(theme)`         | Also reads the colours again after a change of the CSS variables.                                |
| `await map.setLanguage(code)` | Fails when the language file cannot be read. The map then keeps its language.                    |
| `map.destroy()`               | Removes the map and gives its video memory back. You can call it at any time and more than once. |

## The layer for Leaflet

```js
import { createLeafletLayer } from 'https://cfx-nui-rnk-map/web/rnk-map-leaflet.js';

const world = createLeafletLayer(L, { theme, language, postals, cayoPerico, dataUrl }).addTo(map);
```

`L` is the Leaflet of your page, version 1.9. The layer is a normal layer of Leaflet with these additions: `ready`, `setTheme`, `setLanguage`, `setPostals`, `nearestPostal`, `findPostal`, `searchPostals`, `setPostal`, `setZone`, `findRoute` and `setRoute`. They do the same as above. When you add the layer again after you removed it, it has a new `ready`. Remove the layer, or call `map.remove()`, to give the video memory back.

The view and its limits belong to your Leaflet map. To keep it at the world, set `maxBounds` to `[[-4000, -4000], [8400, 4500]]`, and with `cayoPerico` to `[[-6600, -4000], [8400, 6600]]`.
