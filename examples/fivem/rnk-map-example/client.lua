-- /navigator shows a small map in the corner while you drive. /navigator again hides it.
-- It shows the way to the waypoint of the game. Without a waypoint it only follows you.

local isShown = false
-- Counts the calls, so the loop of an old one ends.
local showing = 0

local function readWaypoint()
    local blip = GetFirstBlipInfoId(8)
    if not IsWaypointActive() or not DoesBlipExist(blip) then
        return false
    end
    local coords = GetBlipInfoIdCoord(blip)
    return { x = coords.x, y = coords.y }
end

-- Sends the position five times in a second. The arrow on the map glides from one to the next.
local function sendPositions(mine)
    while isShown and showing == mine do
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
        showing = showing + 1
        local mine = showing
        CreateThread(function()
            sendPositions(mine)
        end)
    end
end, false)
