-- The part of the game that client.lua needs, for a test without the game.
local now = 0
local threads = {}
local handlers = {}

Game = {
    messages = {}, -- what the page got
    events = {}, -- what other resources got
    exports = {},
    callbacks = {},
    commands = {},
    focus = false,
    pauseMenu = false,
    waypoint = nil,
    -- By the handle: { sprite = ..., x = ..., y = ..., colour = ..., alpha = ..., display = ..., type = ... }
    blips = {},
    texts = {}, -- the texts of the game by their key
    caller = 'other', -- the resource that calls an export
    printed = {}, -- the lines in the console
    disabled = {}, -- the controls that are off in this frame
    ped = { x = 10.0, y = 20.0, z = 30.0, heading = 90.0 },
    vehicle = nil
}

-- Runs the threads for a time, with a frame each 10 milliseconds.
function Game.pass(milliseconds)
    local ends = now + milliseconds
    while now < ends do
        now = now + 10
        Game.disabled = {}
        for index = #threads, 1, -1 do
            local thread = threads[index]
            if now >= thread.at then
                local isGood, wait = coroutine.resume(thread.run)
                assert(isGood, wait)
                thread.at = now + (wait or 0)
                if coroutine.status(thread.run) == 'dead' then
                    table.remove(threads, index)
                end
            end
        end
    end
end

function Game.threads()
    return #threads
end

function Game.fire(name, ...)
    for _, handler in ipairs(handlers[name] or {}) do
        handler(...)
    end
end

-- The last message with this action, and how many there were.
function Game.last(action)
    local found, count = nil, 0
    for _, message in ipairs(Game.messages) do
        if message.action == action then
            found, count = message, count + 1
        end
    end
    return found, count
end

-- As in the game, a new thread starts with the next frame.
function CreateThread(run)
    table.insert(threads, { run = coroutine.create(run), at = 0 })
end

Wait = coroutine.yield
function GetGameTimer() return now end
function PlayerPedId() return 1 end
function GetVehiclePedIsIn() return Game.vehicle and 2 or 0 end
function GetEntityCoords(entity) return entity == 2 and Game.vehicle or Game.ped end
function GetEntityHeading(entity) return GetEntityCoords(entity).heading end
function IsPauseMenuActive() return Game.pauseMenu end
function IsNuiFocused() return Game.focus end
function SetNuiFocus(hasFocus) Game.focus = hasFocus end
function SendNUIMessage(message) table.insert(Game.messages, message) end
function RegisterNUICallback(name, handler) Game.callbacks[name] = handler end
function RegisterCommand(name, handler) Game.commands[name] = handler end
function RegisterKeyMapping(command, _, _, key) Game.key = command .. ' ' .. key end
function IsWaypointActive() return Game.waypoint ~= nil end
function RequestStreamedTextureDict() end
function GetInvokingResource() return Game.caller end
function GetLabelText(key) return Game.texts[key] or 'NULL' end

-- The waypoint is the blip 8. The other ones come in the order of their handles.
local lastBlip = 0
function GetNextBlipInfoId(sprite)
    local after = lastBlip
    lastBlip = 0
    for handle, blip in pairs(Game.blips) do
        if blip.sprite == sprite and handle > after and (lastBlip == 0 or handle < lastBlip) then
            lastBlip = handle
        end
    end
    return lastBlip
end
function GetFirstBlipInfoId(sprite)
    if sprite == 8 then
        return Game.hasBlip == false and 0 or 8
    end
    Game.reads = (Game.reads or 0) + 1
    lastBlip = 0
    return GetNextBlipInfoId(sprite)
end
function DoesBlipExist(blip) return blip == 8 or Game.blips[blip] ~= nil end
function GetBlipInfoIdCoord(blip)
    return Game.blips[blip] or blip == 8 and Game.waypoint or { x = 0.0, y = 0.0 }
end
function GetBlipColour(blip) return Game.blips[blip].colour or 0 end
function GetBlipAlpha(blip) return Game.blips[blip].alpha or 255 end
function GetBlipInfoIdDisplay(blip) return Game.blips[blip].display or 4 end
function GetBlipInfoIdType(blip) return Game.blips[blip].type or 4 end
function GetMainPlayerBlipId() return 1 end
function GetNorthRadarBlip() return 2 end
function SetNewWaypoint(x, y) Game.waypoint = { x = x, y = y } end
function SetWaypointOff() Game.waypoint = nil end
function DisableControlAction(_, control) Game.disabled[control] = true end
function IsDisabledControlPressed() return false end
function print(line) table.insert(Game.printed, line) end
function GetCurrentResourceName() return 'rnk-map' end
function TriggerEvent(name, ...)
    -- The talk with the imports is not for other resources.
    if name ~= 'rnk-map:askBlips' and name ~= 'rnk-map:blipNotes' then
        table.insert(Game.events, { name = name, ... })
    end
    Game.fire(name, ...)
end
function AddEventHandler(name, handler)
    handlers[name] = handlers[name] or {}
    table.insert(handlers[name], handler)
end
exports = setmetatable({}, {
    __call = function(_, name, handler) Game.exports[name] = handler end,
    __index = function()
        return setmetatable({}, {
            __index = function(_, name)
                return function(_, ...) return Game.exports[name](...) end
            end
        })
    end
})
