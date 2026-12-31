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

function CreateThread(run)
    local thread = { run = coroutine.create(run), at = 0 }
    local isGood, wait = coroutine.resume(thread.run)
    assert(isGood, wait)
    thread.at = now + (wait or 0)
    if coroutine.status(thread.run) ~= 'dead' then
        table.insert(threads, thread)
    end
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
function GetFirstBlipInfoId(sprite) return sprite end
function GetBlipInfoIdCoord() return Game.waypoint end
function SetNewWaypoint(x, y) Game.waypoint = { x = x, y = y } end
function SetWaypointOff() Game.waypoint = nil end
function DisableControlAction(_, control) Game.disabled[control] = true end
function IsDisabledControlPressed() return false end
function GetCurrentResourceName() return 'rnk-map' end
function TriggerEvent(name, ...) table.insert(Game.events, { name = name, ... }) end
function AddEventHandler(name, handler)
    handlers[name] = handlers[name] or {}
    table.insert(handlers[name], handler)
end
function exports(name, handler) Game.exports[name] = handler end
