fx_version 'cerulean'
game 'gta5'

name 'rnk-map-example'
description 'A small navigator in the corner of the screen: how your own resource uses RNK Map'
version '1.0.0'

-- The library and the map files come from this resource, so there is no copy of them here.
dependency 'rnk-map'

client_script 'client.lua'
ui_page 'web/index.html'
files { 'web/*' }
