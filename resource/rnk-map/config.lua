Config = {}

-- false: no command and no key. Other resources can still open the map with exports and use the library.
Config.Standalone = true

-- The chat command that opens and closes the map: /map
Config.Command = 'map'

-- The key for the same. Each player can change it in the settings of the game. false: no key.
Config.Key = 'F7'

-- 'en', 'ru', or the code of your own language file in web/data:
-- https://github.com/Reizenkun/rnk-map/blob/main/docs/language.md
Config.Language = 'en'

-- 'dark' or 'light'
Config.Theme = 'dark'

-- Postal codes. 'hover': the code and the street under the cursor. 'always': the codes stand on the map, far away some of
-- them and near all of them. 'off': none, and the search finds places only.
Config.Postals = 'hover'

-- The zoom when the map opens: 2 shows all of San Andreas, 4 the centre of the city, 6 some streets
Config.Zoom = 4.5

-- true: the map also shows the island Cayo Perico, with its roads and names. For servers that load the island.
Config.CayoPerico = false

-- A click on the map sets the waypoint of the game.
Config.ClickSetsWaypoint = true

-- The map shows the blips of the game: those of all resources. false: none.
Config.Blips = true

-- The groups that a player can hide. Each line puts the blips with this icon into a group. The default is in categories.lua:
-- areas, shops, services, vehicles, style, leisure, work, property and other. A name of your own is shown as you write it.
Config.BlipCategories = {
    -- [280] = 'work',
    -- [304] = 'Gangs'
}

-- Milliseconds between two positions of the player. Only counts while the map is open.
Config.Interval = 100
