-- The markers, the zones and the postal codes of other resources. They are kept here, so they are there each time the map
-- opens, and they go with the resource that set them.

Markers = {}

-- By the name of the marker or the zone in the page: { owner = ..., id = ..., marker = ... }
local markers = {}
-- Every change of a code in the order of the calls: { owner = ..., code = ..., x = ..., y = ... }. Without x the code is gone.
local postals = {}

local function send(message)
    if IsMapOpen() then
        SendNUIMessage(message)
    end
end

-- The last call for a code counts. When there is none any more, the code is as the map has it.
local function stateOf(code)
    for index = #postals, 1, -1 do
        local change = postals[index]
        if change.code == code then
            return { code = code, x = change.x, y = change.y, removed = change.x == nil }
        end
    end
    return { code = code, original = true }
end

local function forgetPostal(owner, code)
    for index = #postals, 1, -1 do
        if postals[index].owner == owner and postals[index].code == code then
            table.remove(postals, index)
        end
    end
end

local function changePostal(owner, code, x, y)
    code = tostring(code)
    forgetPostal(owner, code)
    postals[#postals + 1] = { owner = owner, code = code, x = x, y = y }
    send({ action = 'postals', postals = { stateOf(code) } })
end

-- kind: 'marker' or 'zone'
local function setMarker(kind, id, marker)
    local owner = GetInvokingResource()
    marker.id = ('%s:%s:%s'):format(kind, owner, id)
    markers[marker.id] = { owner = owner, id = id, marker = marker }
    send({ action = 'markers', set = { marker } })
end

local function removeMarker(kind, id)
    local name = ('%s:%s:%s'):format(kind, GetInvokingResource(), id)
    markers[name] = nil
    send({ action = 'markers', remove = { name } })
end

-- The points as the page takes them, and the middle between the outer ones. A script gives a point as a vector, as
-- { x = ..., y = ... } or as { x, y }.
local function readPoints(points)
    local list = {}
    local west, south, east, north = math.huge, math.huge, -math.huge, -math.huge
    for index, point in ipairs(points) do
        local x, y = (point.x or point[1]) + 0.0, (point.y or point[2]) + 0.0
        list[index] = { x, y }
        west, south, east, north = math.min(west, x), math.min(south, y), math.max(east, x), math.max(north, y)
    end
    return list, (west + east) / 2, (south + north) / 2
end

-- For client.lua -------------------------------------------------------------

function Markers.all()
    local list = {}
    for _, entry in pairs(markers) do
        list[#list + 1] = entry.marker
    end
    return list
end

function Markers.postals()
    local list, isKnown = {}, {}
    for _, change in ipairs(postals) do
        if not isKnown[change.code] then
            isKnown[change.code] = true
            list[#list + 1] = stateOf(change.code)
        end
    end
    return list
end

-- The player clicked on a marker of another resource.
function Markers.click(name)
    local entry = markers[name]
    if entry then
        TriggerEvent('rnk-map:markerClicked', entry.id, entry.owner)
    end
end

-- For other resources --------------------------------------------------------

exports('SetMarker', function(id, marker)
    setMarker('marker', id, {
        x = marker.x + 0.0,
        y = marker.y + 0.0,
        label = marker.label,
        icon = marker.icon,
        sprite = marker.sprite,
        color = marker.color,
        category = marker.category or CategoryOf(marker.sprite)
    })
end)

exports('RemoveMarker', function(id)
    removeMarker('marker', id)
end)

-- A circle has a radius, a rectangle a width and a height, and any other shape its points.
exports('SetZone', function(id, zone)
    local points, x, y = nil, zone.x, zone.y
    if zone.points then
        points, x, y = readPoints(zone.points)
    end
    setMarker('zone', id, {
        x = x + 0.0,
        y = y + 0.0,
        label = zone.label,
        color = zone.color,
        category = zone.category or 'areas',
        zone = {
            radius = zone.radius,
            width = zone.width,
            height = zone.height,
            heading = zone.width and (zone.heading or 0.0),
            points = points,
            opacity = zone.opacity
        }
    })
end)

exports('RemoveZone', function(id)
    removeMarker('zone', id)
end)

exports('SetPostal', function(code, x, y)
    changePostal(GetInvokingResource(), code, x + 0.0, y + 0.0)
end)

-- Also takes a code of the map away.
exports('RemovePostal', function(code)
    changePostal(GetInvokingResource(), code)
end)

AddEventHandler('onResourceStop', function(owner)
    local remove = {}
    for name, entry in pairs(markers) do
        if entry.owner == owner then
            markers[name] = nil
            remove[#remove + 1] = name
        end
    end
    if #remove > 0 then
        send({ action = 'markers', remove = remove })
    end
    local states = {}
    for index = #postals, 1, -1 do
        local change = postals[index]
        if change.owner == owner then
            table.remove(postals, index)
            states[#states + 1] = stateOf(change.code)
        end
    end
    if #states > 0 then
        send({ action = 'postals', postals = states })
    end
end)
