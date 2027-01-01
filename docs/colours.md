# Your own colours

Every colour is a CSS variable. Set it on the element of your map. A rule of yours always wins over the ones of the map.

```css
#map {
  --rnk-map-sea-deep: #0d1b2a;
  --rnk-map-route: #3ecf8e;
}
```

The canvas does not follow the styles by itself. When you change a variable later, call `map.setTheme(...)` with the present theme.

To change a colour in one theme only:

```css
#map[data-rnk-theme='light'] {
  --rnk-map-land: #dfe8cf;
}
```

| Variable                                                       |                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `--rnk-map-sea-deep`, `-sea-middle`, `-sea`, `-sea-shore`      | Water, from the deep sea to the shore. Rivers and lakes too.             |
| `--rnk-map-land`                                               | Land without another colour.                                             |
| `--rnk-map-city`                                               | Ground of the city.                                                      |
| `--rnk-map-sand`, `-dirt`, `-rock`, `-marsh`, `-wood`, `-park` | Kinds of ground.                                                         |
| `--rnk-map-hill-low`, `-hill-high`                             | Hills. They lie over the other colours, so keep them nearly transparent. |
| `--rnk-map-building`                                           | Buildings.                                                               |
| `--rnk-map-road-small`                                         | Small roads, paths and parking lots.                                     |
| `--rnk-map-road`, `-road-shade`                                | Roads, and roads under a bridge.                                         |
| `--rnk-map-rail`, `-rail-shade`                                | Rails, and rails under a bridge.                                         |
| `--rnk-map-name`, `-name-road`, `-name-water`, `-name-nature`  | Names.                                                                   |
| `--rnk-map-name-postal`                                        | The postal codes on the map.                                             |
| `--rnk-map-name-halo`                                          | The edge around the letters, and the ground of the label at the cursor.  |
| `--rnk-map-font`                                               | The font of the names.                                                   |
| `--rnk-map-route`, `-route-edge`                               | The route.                                                               |
| `--rnk-map-player`, `--rnk-map-pin`                            | The arrow of the player, and the default pin and zone.                   |
| `--rnk-map-zone-opacity`                                       | How much of the ground a zone without an `opacity` covers, from 0 to 1.  |
| `--rnk-map-zone-white`                                         | In place of a nearly white zone, which a light map would hide.           |

The values of both themes are at the top of [rnk-map.css](../src/styles/rnk-map.css). For the full map of the resource, add your rule to `web/page.css`. The colours of its buttons, its list and its card are variables at the top of that file.
