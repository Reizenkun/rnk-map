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

Restart the resource after you add the file.

## All names in one file

The release holds a file with every text to translate: `names.template.json` in the folder `rnk-map`. Copy it to `web/data/names.de.json` and fill in the empty texts.

After an update you can add the new names to your file with a copy of this repository:

1. Run `npm install` and `npm run data` once.
2. Put your file into the folder `data` of the repository.
3. Run `npm run language -- de`. The command writes `data/names.de.json`: your translations stay, and new names are added.
4. Copy it to `web/data` of the resource and restart `rnk-map`.

Without a file of your own the command writes a new one.

If your language could help others, open a pull request or send us the file.
