-- Tells rnk-map the names of the blips that this resource makes, and what else no native can read. Write it into the
-- fxmanifest.lua of a resource with blips, before its own scripts:
--
--   client_scripts { '@rnk-map/import.lua', 'client.lua' }
--
-- Nothing changes for the resource: each native does the same as before, also when rnk-map does not run.

-- { name = ..., category = ..., scale = ..., radius = ..., size = { width, height }, heading = ... } by the handle of the blip
local notes = {}
local isMapOpen = false
-- The name that the script writes now: { key = ..., parts = { ... } }
local writing = nil
-- A script that begins a name and never ends it must not fill the memory.
local MOST_PARTS = 20

local function tell(blip)
    if isMapOpen then
        TriggerEvent('rnk-map:blipNotes', { [blip] = notes[blip] or false })
    end
end

local function note(blip, field, value)
    notes[blip] = notes[blip] or {}
    notes[blip][field] = value
    tell(blip)
end

-- The game gives the handle of a blip that is gone to a new one. The map hears of each new blip, because another resource can
-- have told something about the old one.
local function forget(blip)
    notes[blip] = nil
    tell(blip)
end

-- Calls `watch` with the first result and all arguments after the native. A fault in it does not reach the script.
local function wrap(name, watch)
    local native = _G[name]
    if not native then
        return
    end
    _G[name] = function(...)
        local results = table.pack(native(...))
        pcall(watch, results[1], ...)
        return table.unpack(results, 1, results.n)
    end
end

-- These natives write many other texts too, some in each frame. Outside of the name of a blip there is one test more.
local function wrapText(name, textOf)
    local native = _G[name]
    if not native then
        return
    end
    _G[name] = function(...)
        if writing and #writing.parts < MOST_PARTS then
            local isGood, text = pcall(textOf, ...)
            writing.parts[#writing.parts + 1] = isGood and text or ''
        end
        return native(...)
    end
end

for _, name in ipairs({ 'AddBlipForCoord', 'AddBlipForEntity', 'AddBlipForPickup' }) do
    wrap(name, forget)
end

wrap('AddBlipForRadius', function(blip, ...)
    forget(blip)
    -- The place can be one vector or three numbers, and the radius is the last value.
    note(blip, 'radius', (select(-1, ...)))
end)

wrap('AddBlipForArea', function(blip, ...)
    forget(blip)
    note(blip, 'size', { select(-2, ...) })
end)

for _, name in ipairs({ 'SetBlipRotation', 'SetBlipSquaredRotation' }) do
    wrap(name, function(_, blip, rotation)
        if notes[blip] and notes[blip].size then
            note(blip, 'heading', rotation)
        end
    end)
end

-- The scale of a circle is its radius, and that of a rectangle is the length of each side.
wrap('SetBlipScale', function(_, blip, scale)
    local known = notes[blip] or {}
    if known.radius then
        note(blip, 'radius', scale)
    elseif known.size then
        note(blip, 'size', { scale, scale })
    else
        note(blip, 'scale', scale)
    end
end)

wrap('SetBlipCategory', function(_, blip, category)
    note(blip, 'category', category)
end)

wrap('RemoveBlip', function(_, blip)
    if notes[blip] then
        forget(blip)
    end
end)

wrap('BeginTextCommandSetBlipName', function(_, key)
    writing = { key = key, parts = {} }
end)

wrapText('AddTextComponentSubstringPlayerName', tostring)
wrapText('AddTextComponentString', tostring)
wrapText('AddTextComponentInteger', tostring)
wrapText('AddTextComponentFormattedInteger', function(number)
    return tostring(number)
end)
wrapText('AddTextComponentSubstringTextLabel', function(key)
    return GetLabelText(key)
end)

wrap('EndTextCommandSetBlipName', function(_, blip)
    local name = writing
    writing = nil
    if not name then
        return
    end
    -- The text of a key has places for the parts: ~a~ for a text and ~1~ for a number. That of 'STRING' is one part.
    local text = name.key == 'STRING' and '~a~' or GetLabelText(name.key)
    local index = 0
    text = text:gsub('~[a1]~', function()
        index = index + 1
        return name.parts[index] or ''
    end)
    note(blip, 'name', text)
end)

wrap('SetBlipNameFromTextFile', function(_, blip, key)
    note(blip, 'name', GetLabelText(key))
end)

wrap('SetBlipNameToPlayerName', function(_, blip, player)
    note(blip, 'name', GetPlayerName(player))
end)

-- rnk-map asks when it opens. From then on the changes go to it by themselves, until it closes.
AddEventHandler('rnk-map:askBlips', function()
    isMapOpen = true
    for blip in pairs(notes) do
        if not DoesBlipExist(blip) then
            notes[blip] = nil
        end
    end
    TriggerEvent('rnk-map:blipNotes', notes)
end)

AddEventHandler('rnk-map:closed', function()
    isMapOpen = false
end)

-- This resource can start while the map is open. The call fails when rnk-map does not run.
pcall(function()
    isMapOpen = exports['rnk-map']:IsOpen()
end)
