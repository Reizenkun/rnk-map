-- Opens the map, tells it where the player is, and keeps its waypoint and that of the game the same.

local WAYPOINT_SPRITE = 8
-- Milliseconds that the page has to load, when the map is opened right after the start of the resource
local PAGE_LOADS_WITHIN = 5000

local isOpen = false
-- The page has loaded and listens. A message that comes before is lost.
local isPageReady = false
-- The page has the mouse and the keys.
local hasFocus = false
-- Counts the openings, so the loop of an old one ends.
local opening = 0
-- The waypoint that the map shows: { x = ..., y = ... } or nil
local waypoint = nil
-- The game needs a moment after a change of the waypoint. Until this time it is not read.
local waypointFreeAt = 0

-- Player and waypoint --------------------------------------------------------

local function readPlayer()
    local entity = PlayerPedId()
    local vehicle = GetVehiclePedIsIn(entity, false)
    if vehicle ~= 0 then
        entity = vehicle
    end
    local coords = GetEntityCoords(entity)
    return { x = coords.x, y = coords.y, z = coords.z, heading = GetEntityHeading(entity) }
end

local function hasMoved(a, b)
    return math.abs(a.x - b.x) > 0.05
        or math.abs(a.y - b.y) > 0.05
        or math.abs(a.z - b.z) > 0.5
        or math.abs(a.heading - b.heading) > 0.5
end

local function readWaypoint()
    local blip = GetFirstBlipInfoId(WAYPOINT_SPRITE)
    if not IsWaypointActive() or not DoesBlipExist(blip) then
        return nil
    end
    local coords = GetBlipInfoIdCoord(blip)
    return { x = coords.x, y = coords.y }
end

local function isSamePlace(a, b)
    if a == nil or b == nil then
        return a == b
    end
    return math.abs(a.x - b.x) < 2.0 and math.abs(a.y - b.y) < 2.0
end

-- Tells the page and the other resources about a new waypoint. nil: there is none any more.
local function showWaypoint(place)
    if isSamePlace(place, waypoint) then
        return
    end
    waypoint = place
    if isOpen then
        SendNUIMessage({ action = 'waypoint', waypoint = place or false })
    end
    TriggerEvent('rnk-map:waypointChanged', place and place.x, place and place.y)
end

local function setWaypoint(x, y)
    SetNewWaypoint(x + 0.0, y + 0.0)
    waypointFreeAt = GetGameTimer() + 500
    showWaypoint({ x = x + 0.0, y = y + 0.0 })
end

local function clearWaypoint()
    SetWaypointOff()
    waypointFreeAt = GetGameTimer() + 500
    showWaypoint(nil)
end

-- Open and close -------------------------------------------------------------

-- While the map is open: sends the position when it changes, and looks for a new waypoint and for changes of the blips.
local function updateLoop(player, mine)
    while isOpen and opening == mine do
        Wait(Config.Interval)
        if isOpen and opening == mine then
            local now = readPlayer()
            if hasMoved(now, player) then
                player = now
                SendNUIMessage({ action = 'player', player = now })
            end
            if GetGameTimer() >= waypointFreeAt then
                showWaypoint(readWaypoint())
            end
            local set, remove = Blips.readNext()
            if #set > 0 or #remove > 0 then
                SendNUIMessage({ action = 'markers', set = set, remove = remove })
            end
        end
    end
end

local function showPage()
    opening = opening + 1
    local mine = opening
    if GetGameTimer() >= waypointFreeAt then
        waypoint = readWaypoint()
    end
    local player = readPlayer()
    hasFocus = true
    SetNuiFocus(true, true)
    SendNUIMessage({
        action = 'open',
        language = Config.Language,
        theme = Config.Theme,
        postals = Config.Postals,
        zoom = Config.Zoom,
        cayoPerico = Config.CayoPerico,
        clickSetsWaypoint = Config.ClickSetsWaypoint,
        player = player,
        waypoint = waypoint or false,
        blips = Blips.readAll(),
        markers = Markers.all(),
        changedPostals = Markers.postals()
    })
    CreateThread(function()
        updateLoop(player, mine)
    end)
end

-- The Escape key that closes the map must not open the pause menu too.
local function holdPauseMenu()
    CreateThread(function()
        local endsAt = GetGameTimer() + 300
        while GetGameTimer() < endsAt or IsDisabledControlPressed(0, 200) do
            DisableControlAction(0, 199, true)
            DisableControlAction(0, 200, true)
            Wait(0)
        end
    end)
end

local function close()
    if not isOpen then
        return
    end
    isOpen = false
    SendNUIMessage({ action = 'close' })
    if hasFocus then
        hasFocus = false
        SetNuiFocus(false, false)
        holdPauseMenu()
    end
    TriggerEvent('rnk-map:closed')
end

function IsMapOpen()
    return isOpen
end

-- Not over the pause menu, and not while another resource uses the mouse.
local function isScreenTaken()
    return IsPauseMenuActive() or IsNuiFocused()
end

local function open()
    if isOpen or isScreenTaken() then
        return false
    end
    isOpen = true
    if isPageReady then
        showPage()
        return true
    end
    -- The resource has just started. The page shows the map as soon as it has loaded: see 'ready'.
    opening = opening + 1
    local mine = opening
    CreateThread(function()
        Wait(PAGE_LOADS_WITHIN)
        if isOpen and opening == mine then
            print('[rnk-map] The page of the map did not load. Restart the resource and look for errors above.')
            close()
        end
    end)
    return true
end

-- Messages from the page -----------------------------------------------------

RegisterNUICallback('ready', function(_, answer)
    isPageReady = true
    -- Something asked for the map before the page was there, or the page was loaded anew.
    if isOpen then
        if hasFocus or not isScreenTaken() then
            showPage()
        else
            close()
        end
    end
    answer('ok')
end)

RegisterNUICallback('close', function(_, answer)
    close()
    answer('ok')
end)

RegisterNUICallback('setWaypoint', function(data, answer)
    if isOpen and Config.ClickSetsWaypoint then
        setWaypoint(data.x, data.y)
    end
    answer('ok')
end)

RegisterNUICallback('clickMarker', function(data, answer)
    Markers.click(data.name)
    answer('ok')
end)

RegisterNUICallback('clearWaypoint', function(_, answer)
    if isOpen then
        clearWaypoint()
    end
    answer('ok')
end)

-- For the player -------------------------------------------------------------

if Config.Standalone then
    RegisterCommand(Config.Command, function()
        if isOpen then
            close()
        else
            open()
        end
    end, false)

    if Config.Key then
        RegisterKeyMapping(Config.Command, 'Map', 'keyboard', Config.Key)
    end
end

-- For other resources --------------------------------------------------------

exports('Open', open)
exports('Close', close)
exports('IsOpen', IsMapOpen)
exports('SetWaypoint', setWaypoint)
exports('ClearWaypoint', clearWaypoint)

AddEventHandler('onResourceStop', function(name)
    if name == GetCurrentResourceName() then
        close()
    end
end)
