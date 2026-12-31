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

-- Other resources load the library from https://cfx-nui-rnk-map/web/rnk-map.js, so it must be in this list.
files {
    'web/*.html',
    'web/*.js',
    'web/*.css',
    'web/data/*'
}
