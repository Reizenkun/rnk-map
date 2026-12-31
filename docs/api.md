# API

```js
import { createMap } from 'https://cfx-nui-rnk-map/web/rnk-map.js';

const map = createMap(element, options);
```

Every place is `{ x, y }` in metres of the game. `z` is optional. The type files `api.d.ts`, `rnk-map.d.ts` and `rnk-map-leaflet.d.ts` are in the folder `web` of the resource: copy them into a TypeScript project.

## Options

| Option     | Default                              |                                                                      |
| ---------- | ------------------------------------ | -------------------------------------------------------------------- |
| `theme`    | `'dark'`                             | `'dark'` or `'light'`.                                               |
| `language` | `'en'`                               | `'en'`, `'ru'` or the code of [your own language file](language.md). |
| `center`   | the whole island                     | The place in the middle of the first view.                           |
| `zoom`     | the whole island                     | The first zoom.                                                      |
| `dataUrl`  | the folder `data` beside the library | The address of the folder with the map files.                        |

## Zoom

Each step shows half as much of the world. The zoom can be any number up to 7, for example 4.5.

| Zoom | One pixel is | A map 1000 pixels wide shows |
| ---- | ------------ | ---------------------------- |
| 0    | 49 m         | more than the whole island   |
| 2    | 12 m         | the whole island             |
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

| Field    |                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------- |
| `x`, `y` | The place.                                                                                                           |
| `icon`   | The address of an image, or an element of your own. Its middle is on the place. Without an icon the marker is a pin. |
| `label`  | A text under the marker. It is shown as plain text, never as HTML.                                                   |
| `color`  | The colour of the pin, as in CSS.                                                                                    |

Give the same element as `icon` each time when a marker only moves. A new element makes the marker anew.

`heading` is in degrees as `GetEntityHeading` gives it: 0 is north, 90 is west. Without it the player is a dot. Give `z` too: it tells a bridge from the road below when a route starts.

## Routes

|                                 |                                                                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `await map.findRoute(from, to)` | The fastest way by road. It changes nothing on the map.                                                                                                                         |
| `map.setRoute(route)`           | Shows a route that stays as it is. `null` removes it.                                                                                                                           |
| `await map.navigateTo(target)`  | Leads the player to a place. The route gets shorter on the way, and a new one is found when the player leaves it. It needs a player, so call `setPlayer` first. `null` ends it. |

`findRoute` and `navigateTo` answer a route, or `null` when no road leads there or when both places are at the same point of the road.

| Field of a route |                                               |
| ---------------- | --------------------------------------------- |
| `distance`       | Metres by road.                               |
| `duration`       | Seconds.                                      |
| `points`         | The line.                                     |
| `nextTurn`       | `{ at, distance, kind, street, instruction }` |

In `nextTurn`, `at` is the place of the turn, `distance` the metres to it and `street` the street after the turn. `street` is empty when that road has no name.

`kind` is `left`, `right`, `slight-left`, `slight-right`, `back`, `exit`, `merge` or `arrive`. `instruction` is the turn as a sentence in the language of the map.

`setRoute` also takes a line of your own: `map.setRoute({ points: [{ x, y }, { x, y }] })`.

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

const world = createLeafletLayer(L, { theme, language, dataUrl }).addTo(map);
```

`L` is the Leaflet of your page, version 1.9. The layer is a normal layer of Leaflet with these additions: `ready`, `setTheme`, `setLanguage`, `findRoute` and `setRoute`. They do the same as above. When you add the layer again after you removed it, it has a new `ready`. Remove the layer, or call `map.remove()`, to give the video memory back.
