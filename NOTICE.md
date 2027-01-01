# Notices

Not affiliated with or endorsed by Rockstar Games or Cfx.re.

## The code

The code in this repository has the MIT licence: see [LICENSE](LICENSE). You can use it in free and in paid resources.

## The map files

The map files are `ground.bin`, `labels.json` and `roads.bin`. They are not in this repository. They come with each release, inside `rnk-map.zip`. The file `names.template.json` there is a list of the names in them.

- The drawing of the map, the road nodes and the names of the places belong to Rockstar Games. The MIT licence does not cover them, and this project gives no licence for them.
- The map files are free of charge, and they stay free. Do not sell them, and do not put them into a paid package.
- A paid resource can use the code. It must ask its users to download the map files from the release of this project.

## The postal codes

The file `postals.json` is a part of this repository and of each release. It holds nothing from the game.

- The codes and their places come from the [postal code map of Virus_City](https://forum.cfx.re/t/release-postal-code-map-minimap-new-improved-v1-3/147458), who allows other versions of it with credit. Here most codes are moved onto their houses. Keep this credit when you pass the file on.
- The list of [nearest-postal](https://github.com/DevBlocky/nearest-postal) served as a check of the codes. It has the MIT licence, copyright 2019 BlockBa5her.

## The icons of the page

The icons on the buttons, in the list and on the card of the route are from [Material Symbols](https://github.com/google/material-design-icons) by Google. They have the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) and stand in `index.html` of the resource. The icons of the blips are not in this repository and not in a release: the page takes them from the game of the player. You see them only in the pictures of `README.md`, which show the page as it looks in the game.

## Other software

The library contains [earcut](https://github.com/mapbox/earcut), which cuts the zones into triangles. It has the ISC licence, copyright 2026 Mapbox. Its text is at the top of `rnk-map.js` and of `rnk-map-leaflet.js`: keep it there when you copy a file. There is no other code of another project.

The layer for Leaflet works with the copy of [Leaflet](https://leafletjs.com) that your page already has. Leaflet has the BSD 2-Clause licence, copyright Volodymyr Agafonkin and CloudMade.
