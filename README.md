# RNK Map

A vector map of the world of GTA V for FiveM. It is sharp at every zoom, finds routes by road and works in phones, tablets, dispatch panels and any other NUI page.

[Русская версия](README.ru.md)

| Dark                                           | Light                                            |
| ---------------------------------------------- | ------------------------------------------------ |
| ![The city in the dark theme](images/dark.jpg) | ![The city in the light theme](images/light.jpg) |

- **A resource that is ready to use.** Players open a full map with a key, see where they are, click to set the waypoint of the game and get the way there. A postal code in the search field does the same.
- **A library for your own UI.** One call puts the map into an element of your page. It is a plain JavaScript module and needs no framework.
- **A layer for Leaflet.** If your phone or panel has a Leaflet map already, replace the tile layer and keep the rest of your code.
- **Routes by road** with one-way streets, the next turn and a new route when the player leaves the old one.
- **Postal codes** at the cursor or on the houses, a search for them, and functions that find the nearest one and the place of a code.
- **Cayo Perico.** If your server loads the island, one line puts it on the map with its roads and names.
- **The blips of your server** with the icons of the game, and a list of them: the player finds a type of places, goes to the nearest one or hides them. One line in a resource gives the blips their names, and exports add markers and coloured zones of your own.
- **Light and dark**, every colour is a CSS variable. Names in English and Russian, and one file adds a language.
- One download of 2.4 MB. Nothing is drawn while the map stands still.

![The map of the resource with the blips of a server, the list of places and a route](images/route.jpg)

## Install

1. Download `rnk-map.zip` from the [latest release](https://github.com/Reizenkun/rnk-map/releases/latest) and unpack it into `resources`. The folder must keep the name `rnk-map`.
2. Add this line to `server.cfg`, above the resources that use the map:

   ```cfg
   ensure rnk-map
   ```

3. Restart the server. In the game, press **F7** or type `/map`. Escape closes the map.

Take the zip of the release and not the source code of this page: the source code has no map files in it.

## Settings

They are in `config.lua`.

| Setting             | Default   |                                                                                                                                                                                                  |
| ------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Standalone`        | `true`    | `false`: no command and no key. Use this when only your other resources need the map.                                                                                                            |
| `Command`           | `'map'`   | The chat command.                                                                                                                                                                                |
| `Key`               | `'F7'`    | The key. Each player can change it in the settings of the game. `false`: no key.                                                                                                                 |
| `Language`          | `'en'`    | `'en'`, `'ru'` or [your own](docs/language.md).                                                                                                                                                  |
| `Theme`             | `'dark'`  | `'dark'` or `'light'`.                                                                                                                                                                           |
| `Zoom`              | `4.5`     | The zoom when the map opens.                                                                                                                                                                     |
| `CayoPerico`        | `false`   | `true`: the map also shows the island [Cayo Perico](#cayo-perico).                                                                                                                               |
| `Postals`           | `'hover'` | `'hover'`: the postal code and the street under the cursor. `'always'`: the codes stand on the map, far away some of them and near all of them. `'off'`: none, and the search finds places only. |
| `ClickSetsWaypoint` | `true`    | A click sets the waypoint of the game.                                                                                                                                                           |
| `Blips`             | `true`    | The map shows [the blips of the game](#blips-and-markers). `false`: none.                                                                                                                        |
| `BlipCategories`    | `{}`      | [Your own groups](#groups) for the blips.                                                                                                                                                        |
| `Interval`          | `100`     | Milliseconds between two positions of the player, only while the map is open.                                                                                                                    |

## Blips and markers

The map shows the blips of all your resources that the main map of the game shows, with the same icons and colours. A click on a blip sets the waypoint on it. `Config.Blips = false` turns the blips off.

The icons come from the game itself. A blip whose icon is no picture there is a dot.

### The list of places

![The list with an open group, and the map at the second police station](images/list.jpg)

The button beside the search field opens a list of all blips, markers and zones, also when there are hundreds of them. It has [groups](#groups) that open, and in a group one row for each type: the places with the same name, icon and colour.

- A click on the name of a type brings the map to its nearest place, and the next click to the next one.
- A click on the icon of a type hides its places or shows them again. A check box does the same for a group or for all places. The map keeps the choice.
- The search field finds types and groups by their names, and postal codes.
- The arrow keys work too. Up and down go through the list, and left and right open a group or go from place to place.

### The names of your blips

The game does not tell the name of a blip to other scripts, so the map shows the usual name of the icon. One line in the `fxmanifest.lua` of the resource that makes the blips tells it the right one:

```lua
client_scripts {
    '@rnk-map/import.lua',   -- above your own scripts
    'client.lua'
}
```

It also tells the category of a blip and its scale from `SetBlipScale`, and the size of the circles of `AddBlipForRadius` and of the rectangles of `AddBlipForArea` with their `SetBlipRotation`. The game tells this size to nobody else, so without the line the map leaves these zones out. The map takes the opacity of a zone from `SetBlipAlpha`. If the script sets none, the streets stay visible under the zone.

- `shared_script '@rnk-map/import.lua'` works too.
- Scripts in JavaScript need `'@rnk-map/import.js'`. A resource with scripts in both languages needs both lines.
- Nothing else changes for the resource. It needs no `dependency` for this.
- The import does not see scripts in C#, natives that are called by their hash, and natives that a script put into a variable before the import. Their blips stand on the map with the usual name of the icon.

### Groups

The map puts each blip into a group by its icon: `areas`, `shops`, `services`, `vehicles`, `style`, `leisure`, `work`, `property` or `other`. You can change it in `config.lua`. A name of your own is shown as you write it:

```lua
Config.BlipCategories = {
    [280] = 'work',
    [304] = 'Gangs'
}
```

If a script gives a blip its own category with `SetBlipCategory` (12 or higher) and the text `BLIP_CAT_12` for it, the map uses that name.

### Markers of your own

Your resource can also put markers on this map only, without a blip on the minimap:

```lua
local function addToMap()
    exports['rnk-map']:SetMarker('bakery', {
        x = 215.0, y = -810.0, label = 'Bakery', sprite = 52, color = 2, category = 'Jobs'
    })
end

-- At the start of this resource, and again after a restart of the map, because it loses the markers then.
AddEventHandler('onClientResourceStart', function(name)
    if name == GetCurrentResourceName() or name == 'rnk-map' then
        addToMap()
    end
end)

-- A click on a marker, also with ClickSetsWaypoint = false. All resources get this event.
AddEventHandler('rnk-map:markerClicked', function(id, resource)
    if resource == GetCurrentResourceName() then
        print('clicked', id)
    end
end)
```

| Field      |                                                                                                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `x`, `y`   | The place.                                                                                                                                          |
| `label`    | The text under the cursor.                                                                                                                          |
| `sprite`   | The number of a [blip icon](https://docs.fivem.net/docs/game-references/blips/).                                                                    |
| `color`    | The number of a [blip colour](https://docs.fivem.net/docs/game-references/blips/#blip-colors), or a colour as in CSS.                               |
| `icon`     | The address of your own picture in place of `sprite`: `https://cfx-nui-my-resource/web/icon.png`. The file must be in the `files` of your resource. |
| `category` | The group: one of the names above, or your own. Without it, that of the icon.                                                                       |

Without `sprite` and `icon` the marker is a pin. `SetMarker` with the same name changes the marker, and `RemoveMarker('bakery')` removes it. Two resources can use the same name. The markers of a resource go when it stops.

### Zones of your own

![Three zones of gangs, and the name of the one under the cursor](images/zones.jpg)

`SetZone` puts a coloured zone on the ground of this map: a circle, a box or any other shape.

```lua
-- A circle: its middle and its radius in metres
exports['rnk-map']:SetZone('base', { x = 120.0, y = -1940.0, radius = 150.0, color = '#ff8000', label = 'Our base' })

-- A box: its middle, its side from west to east, its side from south to north,
-- and how far it is turned counter-clockwise in degrees
exports['rnk-map']:SetZone('market', { x = 195.0, y = -930.0, width = 250.0, height = 190.0, heading = 70.0, color = 2 })

-- Any other shape: its corners one after the other, as vectors or as { x, y }
exports['rnk-map']:SetZone('turf', {
    points = { vector2(-90.0, -1180.0), vector2(110.0, -1120.0), vector2(250.0, -1250.0), vector2(120.0, -1400.0) },
    color = 46, opacity = 0.5, category = 'Gangs'
})

exports['rnk-map']:RemoveZone('market')
```

The other fields are the same for each shape, and you can leave them out:

| Field      |                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| `label`    | The name at the cursor. Where zones lie over each other, it is that of the smallest one.                  |
| `color`    | The number of a blip colour, or a colour as in CSS.                                                       |
| `opacity`  | How much of the ground the zone covers, from 0 to 1. Without it, the streets stay visible under the zone. |
| `category` | The group: one of the names above, or your own. Without it, `areas`.                                      |

A click on a zone sets the waypoint on this place, as everywhere on the map. `SetZone` with the same name changes the zone. Set your zones where you set your markers: the map loses both when it restarts, and they go when your resource stops. A marker and a zone can have the same name.

## Use it in your own UI

Other resources load the library from the address of this one, so you copy nothing. The page needs three things: the style sheet, an element **with a height**, and the call.

`fxmanifest.lua` of your resource:

```lua
fx_version 'cerulean'
game 'gta5'

dependency 'rnk-map'

client_script 'client.lua'
ui_page 'web/index.html'
files { 'web/*' }
```

`web/index.html`:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="https://cfx-nui-rnk-map/web/rnk-map.css" />
    <style>
      #map {
        position: fixed;
        right: 32px;
        bottom: 32px;
        width: 400px;
        height: 300px;
      }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script type="module">
      import { createMap } from 'https://cfx-nui-rnk-map/web/rnk-map.js';

      const map = createMap(document.getElementById('map'), { theme: 'dark', zoom: 5 });
      map.setMarker('garage', { x: 215, y: -810, label: 'Garage' });
      map.setFollow(true);

      // The client script sends the position.
      window.addEventListener('message', ({ data }) => {
        if (data.action === 'player') map.setPlayer(data.player);
      });
    </script>
  </body>
</html>
```

`client.lua`:

```lua
CreateThread(function()
    while true do
        local ped = PlayerPedId()
        local coords = GetEntityCoords(ped)
        SendNUIMessage({
            action = 'player',
            player = { x = coords.x, y = coords.y, z = coords.z, heading = GetEntityHeading(ped) }
        })
        Wait(200)
    end
end)
```

All places are `{ x, y }` in metres, the same numbers that `GetEntityCoords` gives. The arrow glides from one position to the next, so five positions in a second are enough. This example keeps the map on the screen all the time. If your page opens and closes, send them only while it shows the map.

A small navigator that you can put on your server is in [examples/fivem](examples/fivem/rnk-map-example). A phone needs a few more details: see [docs/integration.md](docs/integration.md).

### React

Copy [useRnkMap.js](examples/react/src/useRnkMap.js) into your project. It loads the library with its style sheet and removes the map with the component.

```jsx
import { useEffect } from 'react';
import { useRnkMap } from './useRnkMap.js';

export function PhoneMap({ player, theme }) {
  const { box, map } = useRnkMap({ theme, center: player, zoom: 5 });

  useEffect(() => map?.setPlayer(player), [map, player]);
  useEffect(() => map?.setTheme(theme), [map, theme]);

  return <div ref={box} style={{ height: 400 }} />;
}
```

The whole project with Vite is in [examples/react](examples/react).

### Vue

Put the style sheet into your `index.html`: `<link rel="stylesheet" href="https://cfx-nui-rnk-map/web/rnk-map.css" />`

```vue
<script setup>
import { onMounted, onUnmounted, useTemplateRef, watch } from 'vue';

const props = defineProps({ player: Object, theme: String });
const box = useTemplateRef('box');
// A plain variable. The map does not work inside ref() or reactive().
let map = null;
let isGone = false;

onMounted(async () => {
  // The comment tells Vite to leave the address alone.
  const { createMap } = await import(/* @vite-ignore */ 'https://cfx-nui-rnk-map/web/rnk-map.js');
  if (isGone) return;
  map = createMap(box.value, { theme: props.theme, center: props.player, zoom: 5 });
  map.setPlayer(props.player);
  map.setFollow(true);
});

onUnmounted(() => {
  isGone = true;
  map?.destroy();
});

watch(
  () => props.player,
  (player) => map?.setPlayer(player),
);
watch(
  () => props.theme,
  (theme) => map?.setTheme(theme),
);
</script>

<template>
  <div ref="box" style="height: 400px"></div>
</template>
```

## Replace the tiles in Leaflet

The layer works with the Leaflet that your page has already. Add the style sheet, then change one line:

```js
import { createLeafletLayer } from 'https://cfx-nui-rnk-map/web/rnk-map-leaflet.js';

// Before: L.tileLayer('tiles/{z}/{x}/{y}.png').addTo(map);
const world = createLeafletLayer(L, { theme: 'dark' }).addTo(map);
```

Your markers, popups, zooms and events stay as they are. The layer reads the scale from your map. The one condition: the places of your map are `[y, x]` in metres of the game, as `L.latLng(coords.y, coords.x)`. If your map counts in other units, read [docs/integration.md](docs/integration.md#a-leaflet-map-with-other-units).

For a new Leaflet map use `L.CRS.Simple` and set `minZoom: -6`, or use the CRS from [docs/integration.md](docs/integration.md#a-leaflet-map-with-other-units).

Your own tiles still work together with the layer. A satellite layer, for example, covers the drawing, and the names stay on top of it. This project ships no satellite tiles. See [docs/integration.md](docs/integration.md#your-own-tiles-with-the-layer).

## Markers and routes

![A dispatch panel with markers and a route](images/dispatch.jpg)

```js
// Add or move a marker. The icon can be an image or an element of your own. null removes the marker.
map.setMarker('unit-12', { x: 428, y: -981, icon: 'police.png', label: '12-A' });
map.onMarkerClick((id) => console.log(id));

// A route between two places, for example for a taxi or for a dispatch panel.
const route = await map.findRoute({ x: 428, y: -981 }, { x: -711, y: -912 });
if (route) {
  console.log(route.distance, 'metres', route.duration, 'seconds', route.nextTurn.instruction);
  map.setRoute(route);
  map.fitBounds(route.points);
}

// Navigation: the route follows the player, who comes from setPlayer.
map.onProgress(({ distance, nextTurn, arrived }) => {
  console.log(arrived ? 'You are there' : `${Math.round(nextTurn.distance)} m: ${nextTurn.instruction}`);
});
await map.navigateTo({ x: -711, y: -912 });
```

Every function is in [docs/api.md](docs/api.md).

## Postal codes

![Postal codes on the map](images/postals.jpg)

The map knows 1,688 postal codes. They are off until you ask for them:

```js
// 'hover': the code and the street under the cursor. 'always': the codes stand on the map, far away some of them. 'off': none.
const map = createMap(element, { postals: 'always' });
map.setPostals('hover');

// The nearest code to a place, for example for a call in a dispatch panel.
const { code, street, distance } = await map.nearestPostal({ x: 215, y: -810 });

// The place of a code, for example for a search field. null when there is no such code.
const found = await map.findPostal('8053');
if (found) map.setView(found.at, 6);
```

Both functions also work with `'off'`. The layer for Leaflet has the same option and the same functions.

Your own codes can be numbers or texts. In your own page they belong to one map:

```js
map.setPostal('LS-12', { x: 215, y: -810 }); // Adds the code or moves it. null removes it, also a code of the map.
```

For the map of the resource there are exports, and the search field finds these codes too:

```lua
exports['rnk-map']:SetPostal('LS-12', 215.0, -810.0)   -- adds the code or moves it
exports['rnk-map']:RemovePostal('8053')                -- also removes a code of the map
```

When your resource stops, the codes are as before. After a restart of `rnk-map` call the exports again, as in [the example above](#markers-of-your-own).

The codes and their places come from the [postal code map of Virus_City](https://forum.cfx.re/t/release-postal-code-map-minimap-new-improved-v1-3/147458). If your server uses other codes everywhere, replace the file `web/data/postals.json`: it is a list of `["1000", x, y]`.

What the routes do not know:

- They follow the roads for cars. There are no footpaths, boats and planes.
- They know the roads of the original game, and those of [Cayo Perico](#cayo-perico) when it is on the map. A road, a gate or an island that your server added is not in them, and a road that you closed is still open for them.
- They start and end at the nearest road, up to 1000 m away.
- The line of the game on the minimap can go another way.
- The time is an estimate from the kind of road. It knows no traffic.

## Cayo Perico

![Cayo Perico with a route from the airstrip to the compound](images/cayo-perico.jpg)

The map can show the island at its place in the sea, with its roads and its names. Many servers do not load it, so the map leaves it out until you ask for it:

- **The map of the resource:** `Config.CayoPerico = true` in `config.lua`.
- **Your own page:** `createMap(element, { cayoPerico: true })`.
- **The layer for Leaflet:** `createLeafletLayer(L, { cayoPerico: true })`.

This changes the map only. The island in the game comes from another resource.

Routes work on the island as in the city. No road crosses the sea, so no route leads from one land to the other. The island has no street names and no postal codes, but you can [add your own codes](#postal-codes).

## Colours and languages

Set a variable on the element of the map, and call `map.setTheme(...)` when you change it later:

```css
#map {
  --rnk-map-route: #3ecf8e;
  --rnk-map-player: #ff9f0a;
}
```

All variables are in [docs/colours.md](docs/colours.md). A new language is one JSON file: [docs/language.md](docs/language.md).

## Exports and events

For Lua and JavaScript client scripts. They use the full map of the resource.

```lua
exports['rnk-map']:Open()                 -- true, or false when another page has the mouse or the pause menu is open
exports['rnk-map']:Close()
exports['rnk-map']:IsOpen()
exports['rnk-map']:SetWaypoint(x, y)      -- the waypoint of the game
exports['rnk-map']:ClearWaypoint()

exports['rnk-map']:SetMarker(id, marker)  -- see "Markers of your own"
exports['rnk-map']:RemoveMarker(id)
exports['rnk-map']:SetPostal(code, x, y)  -- see "Postal codes"
exports['rnk-map']:RemovePostal(code)

AddEventHandler('rnk-map:markerClicked', function(id, resource) end)
AddEventHandler('rnk-map:waypointChanged', function(x, y) end)   -- x is nil when the waypoint is gone
AddEventHandler('rnk-map:closed', function() end)
```

`waypointChanged` comes when the map or an export changes the waypoint. A waypoint that the player sets in the pause menu is noticed only while the map is open.

## Questions

**The map is empty.** Look at the bottom of the map: a red line there names the problem, and so does the console (F8). No red line and no map: the element has no height. Give it one in your CSS.

**"cannot load .../ground.bin".** The map files are missing. Take `rnk-map.zip` from the release and not the source code.

**Nothing loads in my own page.** `rnk-map` must be started, and its folder must have this name, because the name is a part of the address `https://cfx-nui-rnk-map/`.

**My resource is stopped after `restart rnk-map`.** FiveM stops each resource that names `rnk-map` as its `dependency`. Start yours again with `ensure`.

**"needs WebGL2".** The browser inside the game has no hardware acceleration. This happens with old graphics drivers and on virtual machines.

**How much memory does it take?** About 20 to 40 MB of video memory in a phone and about 100 MB on a whole full HD screen. `map.destroy()` gives it back, so destroy the map when your page hides it.

**Can I have several maps?** Yes. A page can hold up to 16 WebGL canvases, and each map takes one.

**Is there an npm package?** No. The files come from the resource, so all pages on your server have the same version.

**Can I put a copy into my own resource?** Yes, if it is free. See [docs/integration.md](docs/integration.md#a-copy-in-your-own-resource) and the terms below.

## Work on the code

You need Node 22.18 or newer.

```sh
npm install
npm run data     # the map files from the release of this version
npm run build    # dist/ and release/
npm start        # the page of the resource and the examples in your browser
npm run check    # format, types, tests and build
```

`npm run test:browser` checks the pages in Chromium 103, the browser inside FiveM. Set `RNK_MAP_CHROMIUM` to the path of its `chrome.exe` first. The build and the tests also work without the map files.

| Folder            |                                                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src`             | The library in TypeScript.                                                                                                                          |
| `resource`        | The FiveM resource. The build puts the library and the map files into it.                                                                           |
| `examples`        | Plain JavaScript, Leaflet, React and a FiveM resource.                                                                                              |
| `docs`            | [API](docs/api.md), [integration](docs/integration.md), [languages](docs/language.md), [colours](docs/colours.md), [map files](docs/data-files.md). |
| `scripts`, `test` | The build and the tests.                                                                                                                            |

## Terms

The code has the [MIT licence](LICENSE). Use it in free and in paid resources.

The map files (`ground.bin`, `labels.json`, `roads.bin`) are free of charge, and they stay free. The drawing, the road nodes and the names in them belong to Rockstar Games, and this project gives no licence for them. Do not sell the map files, and do not put them into a paid package. A paid resource can use the code and ask its users to download the map files from our release. The full text is in [NOTICE.md](NOTICE.md).

The postal codes come from the [postal code map of Virus_City](https://forum.cfx.re/t/release-postal-code-map-minimap-new-improved-v1-3/147458). Keep this credit when you pass them on.

By Reizen. Questions: [Discord](https://discord.gg/Sh8aZhGzQ2).

Not affiliated with or endorsed by Rockstar Games or Cfx.re.
