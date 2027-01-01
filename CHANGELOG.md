# Changes

## 1.3.0

- Cayo Perico: `Config.CayoPerico = true` in `config.lua` puts the island on the map of the resource, with its beaches, woods, buildings, roads and names. Routes work on it. Without this line the map is as before.
- Library: the option `cayoPerico` of `createMap` and of the layer for Leaflet does the same.

If you keep your own `config.lua`, it works as it is, without the island. The new line is `Config.CayoPerico = false`.

If you have a language file of your own, it needs six new names for the island: `npm run language -- <code>` adds them and keeps your translations. Without them these names are in English.

## 1.2.0

- The map of the resource shows the blips of the game with their icons and colours. A click on one sets the waypoint on it.
- A list of all places in the resource, also for a server with hundreds of blips. It has groups that open, and in a group one row for each type with its icon and its number. A click on the name brings the map to the nearest place of this type, and the next click to the next one. The player hides a type, a group or everything, and the map keeps the choice.
- The search field finds places by their name too, and the arrow keys go through the list.
- The controls of the resource have a new look in both themes. The card of the route shows the next turn as a picture, and the name of a blip stands beside its icon on a plain ground. The colours are variables at the top of `web/page.css`.
- Coloured zones, as the pause map of the game has them: the circles of `AddBlipForRadius`, the rectangles of `AddBlipForArea`, and zones of any shape from other resources. They lie over the roads and under the route, and the name of a zone comes at the cursor.
- `import.lua` and `import.js`: one line in a resource with blips tells the map their names, their categories and their scales, and the size of its zones.
- Exports for other resources: `SetMarker` and `RemoveMarker` for markers of your own, `SetZone` and `RemoveZone` for zones, `SetPostal` and `RemovePostal` for postal codes. The event `rnk-map:markerClicked` tells a click on such a marker.
- The icons are smaller when the map is far, and the arrow of the player is smaller too.
- On a screen larger than 1920 × 1080 the whole page grows with the screen: buttons, names and icons look as large at 1440p and 4K as at 1080p.
- What comes and goes does so smoothly: the map itself, the icons, the zones, the line of the route, the postal codes, the list and the card. A player who wants no motion gets the map, the icons and the page at once.
- With `Config.Postals = 'always'` the postal codes stand on the map at every zoom: far away some of them, near all of them.
- `rnk-map:closed` also comes when `rnk-map` stops while the map is open.
- Library: `setPostal` adds a postal code of your own to a map, moves one or removes it, and `searchPostals` finds the codes that start with a text. The layer for Leaflet has both.
- Library: `setZone` puts a coloured circle, box or any other shape on the ground. The layer for Leaflet has it too. `--rnk-map-zone-opacity` and `--rnk-map-zone-white` are new CSS variables.
- Library: a marker can show its label only under the cursor (`labelMode: 'hover'`).
- Library: a map in an element that CSS draws larger, with `transform: scale()`, stays sharp.
- Library: the box of the map has the zoom as a whole number in `data-zoom`, so your CSS can change the size of the icons with it.
- The next turn names the street behind the crossing. About 2.5 % of the texts had no name or a wrong one: that of a short piece of road inside the crossing, or that of a street behind the turn after it.
- The line of a route stays on its road. The drawing of the game is up to 14 m beside the real road in some places, and the line ran there beside the drawn road.
- Tunnels of the railway and the metro, a covered canal and pits do not look like roads any more: each kind has its own colour. A road under a bridge or in a tunnel has nearly the colour of the other roads. An alley below a freeway does not cut it any more, and some tracks and streets have the right colour now.

If you keep your own `config.lua`, it works as it is, and the map shows the blips. The new lines are `Config.Blips = true`, where `false` turns the blips off, and `Config.BlipCategories = {}` for your own groups.

If you changed `web/page.css` or `web/index.html`, make your changes again in the new files: the elements and the variables of the page have other names.

## 1.1.1

- The next turn: a street that goes straight on over a crossing is no turn any more. The nodes of a crossing stand beside the lane, so about every third text said `Turn right` or `Keep left` there. The line of the route was right.

## 1.1.0

- Postal codes: the option `postals` and `setPostals` with `'off'`, `'hover'` and `'always'`. `nearestPostal` answers the nearest code to a place, `findPostal` the place of a code. The layer for Leaflet has them too.
- The resource shows the code and the street under the cursor, and the card of the waypoint names its code: `Config.Postals` in `config.lua`.
- A search field in the resource: type a postal code, and the map goes there and sets the waypoint.
- Names grow with the zoom. A street name is up to 2.2 times as large as before when you are near, but never wider than its road.
- Street names stand in the middle of the road, on a straight piece of it and beside the crossings. Tram rails count as a part of the street.
- Shortened words in the English street names have their full stop: `Strawberry Ave.`. The game writes them without it. A language file of your own needs the new names on its left side: `npm run language -- <code>` changes them and keeps your translations.
- The next turn: a street that only bends is no turn any more, and a turn that stays on the street does not name it again.
- The names of districts are in capitals. They go when the map is so near that it shows only a few streets.

If you keep your own `config.lua`, add the line `Config.Postals = 'hover'`. If you copied the files of the library into your own resource, take all of them again, with the new `data/postals.json`.

## 1.0.0

The first release.
