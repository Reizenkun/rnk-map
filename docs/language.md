# Your own language

English and Russian are built in. Another language is one file, `names.<code>.json`, in the folder `web/data` of the resource. The code is yours to choose: `de`, `fr`, `pl`.

```json
{
  "turns": {
    "left": "Links abbiegen",
    "right": "Rechts abbiegen",
    "slight-left": "Links halten",
    "slight-right": "Rechts halten",
    "back": "Wenden",
    "exit": "Ausfahrt nehmen",
    "merge": "Auf die Autobahn",
    "arrive": "Ziel",
    "street": "{turn} auf {street}"
  },
  "names": {
    "Alamo Sea": "Alamo-See",
    "Vespucci Beach": "Vespucci-Strand"
  }
}
```

- `turns` holds the instructions of a route. `street` joins a turn with the street behind it.
- `names` holds the names on the map, with the English name on the left.
- What you leave out, or leave empty, stays English.

Then set the language: `Config.Language = 'de'` in `config.lua`, or `createMap(element, { language: 'de' })` in your own page. The buttons of the full map have their own texts: add yours to `TEXTS` in `web/page.js`.

## All names in one file

In a copy of this repository, with the map files in `data/`, this command writes a file with every name to translate:

```sh
npm run language -- de
```

Run it again after an update: your translations stay, and new names are added.

If your language could help others, open a pull request or send us the file.
