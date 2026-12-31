-- The markers and the postal codes of other resources. They are kept here, so they are there each time the map opens, and
-- they go with the resource that set them.

Markers = {}

-- The game gives this icon to its own circles.
local CIRCLE_SPRITE = 9

-- By the name of the marker in the page: { owner = ..., id = ..., marker = ... }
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
    local owner = GetInvokingResource()
    local name = ('marker:%s:%s'):format(owner, id)
    local entry = {
        owner = owner,
        id = id,
        marker = {
            id = name,
            x = marker.x + 0.0,
            y = marker.y + 0.0,
            label = marker.label,
            icon = marker.icon,
            sprite = marker.sprite,
            color = marker.color,
            category = marker.category or CategoryOf(marker.sprite or marker.radius and CIRCLE_SPRITE),
            radius = marker.radius
        }
    }
    markers[name] = entry
    send({ action = 'markers', set = { entry.marker } })
end)

exports('RemoveMarker', function(id)
    local name = ('marker:%s:%s'):format(GetInvokingResource(), id)
    markers[name] = nil
    send({ action = 'markers', remove = { name } })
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
