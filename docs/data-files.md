# The map files

Three files hold the world: `ground.bin`, `roads.bin` and `labels.json`. They come with each release and are not in the repository: see [NOTICE.md](../NOTICE.md). The program that makes them is not a part of this project. A fourth file, `postals.json`, holds the postal codes and is in the repository. The library reads all of them from the folder `data`.

All numbers are little-endian. All places are in metres of the game. The three files of the world have a version, and the library refuses another one.

Both lands are in the same files: San Andreas and the island Cayo Perico. Nothing belongs to both, and no road joins them. The island is what lies in the box of `src/data/cayo-perico.ts`: a chunk by the middle of its box, a road by its first node, a name by its place. A map without the option `cayoPerico` leaves this part out while it reads. In each group and in each list the island comes last, so the chunks of San Andreas stay together: one draw call for each group.

## ground.bin

The drawing as triangles and lines.

| Bytes         |                                                             |
| ------------- | ----------------------------------------------------------- |
| 4             | The letters `GMAP`                                          |
| 4             | The length of the head                                      |
|               | The head: JSON with spaces at its end up to a multiple of 4 |
| `corners` × 4 | x and y of each corner of a triangle, 16 bits each          |
| `indices` × 2 | Three indices for each triangle                             |
| `points` × 12 | The points of the lines                                     |
| `shades` × 1  | The colour of the first corners                             |

The head:

```json
{
  "version": 3,
  "corners": 0,
  "indices": 0,
  "points": 0,
  "shades": 0,
  "groups": [{ "name": "road", "form": "mesh", "chunks": [[0, 0, 0, 0, 0, 0]] }]
}
```

A group is one kind of shape. A chunk is the part of it in one area, so the map draws only what the screen shows. A chunk is `[first, count, west, south, east, north]`.

- `mesh`: triangles with a colour for each corner. `first` is the count of corners, `count` that of indices. A corner is the distance from the south-west of the chunk in steps of 1/30 m. An index counts from the first corner of the chunk. A shade is a place on the list of colours `RAMP` in `src/ground/paint.ts`, 25 from one colour to the next. A shade between two colours mixes them: a pit is 118, between `land` and `building`, and a covered canal is 40, between `sea-middle` and `sea`.
- `area`: the same without a colour for each corner. The whole group has one colour. All groups of the form `mesh` come before those of the form `area`.
- `line`: `first` is the first point, `count` the count of points. A point is x and y as 32-bit floats, the width in quarter metres, a 1 at the end of a line, and 2 empty bytes.

What each group is drawn with, and in which order, is in `src/ground/paint.ts`.

## roads.bin

The roads as a graph.

The drawing of the game is up to 14 m beside the real road in some places. So the road nodes of the game are moved onto the roads that `ground.bin` draws, and the line of a route lies on its road. A road that the drawing does not show keeps its real place. The road nodes and one `ground.bin` always give the same bytes: for a new drawing the file is made again from the real places of the nodes, never from the moved ones. On Cayo Perico the roads are drawn along their nodes, so nothing is moved there.

| Bytes   |                                                                 |
| ------- | --------------------------------------------------------------- |
| 4       | The letters `GTAR`                                              |
| 4       | The version, 1                                                  |
| 4, 4, 4 | The count of nodes, the count of edges, the length of the names |
|         | The names: JSON, a list of `[English, Russian]`                 |
|         | The nodes                                                       |
|         | The edges                                                       |
|         | The real directions of some edges                               |

Nodes and edges are whole numbers of variable length: seven bits in a byte, the lowest first, and the high bit says that more follow. A signed number `n` is stored as `2n`, a negative one as `-2n - 1`.

- A node is a crossing or the end of a road: x and y in steps of 0.1 m and the height in steps of 0.5 m, each as the signed difference to the node before.
- An edge is the road between two nodes:

|          |                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| unsigned | The first node, as the difference to that of the edge before                                                                                           |
| signed   | The second node, as the difference to the first one                                                                                                    |
| byte     | Bits 0 to 2: 0 motorway, 1 ramp, 2 main road, 3 street, 4 minor road, 5 track. 32: the navigation avoids the road. 64: no route of its land reaches it |
| byte     | The lanes from the first node to the second in the high four bits, the lanes back in the low four. 0 closes a direction                                |
| byte     | The width of the drawn road in metres, 0 without one. Where a strip lies between the two directions, the width of its own side                         |
| unsigned | The name: 0 for none, or its place in the list plus 1                                                                                                  |
| unsigned | The count of points between the two nodes                                                                                                              |
|          | The points: x and y in steps of 0.1 m, each as the signed difference to the point before                                                               |

- A moved road can leave its crossing in another direction than the real one, and the turns of a route need the real one. So the count of these edges follows, unsigned, and then each of them. Without them the file ends here, as in the releases before 1.2.0.

|          |                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------- |
| unsigned | The edge, as the difference to the one before                                                            |
| unsigned | The direction of the real road over its first 14 m, in steps of 0.1 degrees from east, counter-clockwise |
| unsigned | The same over its last 14 m. Both directions lead from the first node to the second                      |

## labels.json

```json
{
  "version": 1,
  "places": [{ "kind": "city", "text": ["Los Santos", "Лос-Сантос"], "x": 60, "y": -930, "zoom": 0, "until": 3.3 }],
  "streets": [["Senora Rd", "Сенора-роуд"]],
  "spots": [[0, 1300, 1120, 87, 3.4, 2, 11.5]]
}
```

- `places`: the names of cities, districts, waters and so on. `kind` is `city`, `town`, `district`, `nature`, `water` or `place`. The name comes at the zoom `zoom` and goes at the zoom `until`.
- `streets`: the names of the streets. The build adds the full stop of a shortened word here and in `roads.bin`: `Ave.`, `St.`, `Mt.`.
- `spots`: where a street can carry its name: the index in `streets`, x, y, the slant in degrees, the zoom where it comes, the class of the road as above, and the width of the drawn road in metres. A name does not grow wider than its road. The build finds a straight piece of the drawn road near the spot, puts the name into the middle of it, measures the width there and writes both into the file of the release. A name without room is left out: see `scripts/street-names.mjs`.

## postals.json

```json
[
  ["1000", 1643, 6455],
  ["1001", 1536, 6345]
]
```

The code as a text, then x and y of the middle of its text on the map. You can replace this file with the codes of your server. A code is a text of any kind, but the short ones find more room on the map.
