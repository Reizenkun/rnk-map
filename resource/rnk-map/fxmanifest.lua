fx_version 'cerulean'
game 'gta5'

name 'rnk-map'
description 'A vector map with routes, for players and for other resources'
author 'Reizen'
version '1.1.1'
repository 'https://github.com/Reizenkun/rnk-map'

client_scripts {
    'config.lua',
    'categories.lua',
    'blips.lua',
    'markers.lua',
    'client.lua'
}

ui_page 'web/index.html'

-- Other resources load the library from https://cfx-nui-rnk-map/web/rnk-map.js, and one of the imports from
-- '@rnk-map/import.lua' or '@rnk-map/import.js'. So all of them must be in this list.
files {
    'import.lua',
    'import.js',
    'web/*.html',
    'web/*.js',
    'web/*.css',
    'web/data/*'
}
