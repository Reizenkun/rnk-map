-- /navigator shows a small map in the corner while you drive. /navigator again hides it.
-- It shows the way to the waypoint of the game. Without a waypoint it only follows you.

local isShown = false

local function readWaypoint()
    if not IsWaypointActive() then
        return false
    end
    local coords = GetBlipInfoIdCoord(GetFirstBlipInfoId(8))
    return { x = coords.x, y = coords.y }
end

-- Sends the position five times in a second. The arrow on the map glides from one to the next.
local function sendPositions()
    while isShown do
        local ped = PlayerPedId()
        local coords = GetEntityCoords(ped)
        SendNUIMessage({
            action = 'position',
            player = { x = coords.x, y = coords.y, z = coords.z, heading = GetEntityHeading(ped) },
            waypoint = readWaypoint()
        })
        Wait(200)
    end
end

RegisterCommand('navigator', function()
    isShown = not isShown
    SendNUIMessage({ action = isShown and 'show' or 'hide' })
    if isShown then
        CreateThread(sendPositions)
    end
end, false)
