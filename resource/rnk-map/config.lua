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

-- Postal codes. 'hover': the code and the street under the cursor. 'always': all codes stand on the map when it is near
-- enough. 'off': none, and no search field.
Config.Postals = 'hover'

-- The zoom when the map opens: 2 shows the island, 4 the centre of the city, 6 some streets
Config.Zoom = 4.5

-- A click on the map sets the waypoint of the game.
Config.ClickSetsWaypoint = true

-- Milliseconds between two positions of the player. Only counts while the map is open.
Config.Interval = 100
