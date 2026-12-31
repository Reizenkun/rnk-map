Config = {}

-- false: no command and no key. Other resources can still open the map with exports and use the library.
Config.Standalone = true

-- The chat command that opens and closes the map: /map
Config.Command = 'map'

-- The key for the same. Each player can change it in the settings of the game. false: no key.
Config.Key = 'F7'

-- 'en', 'ru', or the code of your own language file in web/data (see docs/language.md)
Config.Language = 'en'

-- 'dark' or 'light'
Config.Theme = 'dark'

-- The zoom when the map opens: 2 shows a county, 4 a district, 6 a crossing
Config.Zoom = 4.5

-- A click on the map sets the waypoint of the game.
Config.ClickSetsWaypoint = true

-- Milliseconds between two positions of the player. Only counts while the map is open.
Config.Interval = 100
