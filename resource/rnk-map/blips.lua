-- Reads the blips of the game for the map, while it is open. No native tells the name, the category and the radius of a blip:
-- they come from the scripts that load import.lua or import.js.

Blips = {}

local LAST_SPRITE = 965
-- One tick reads the blips of this many sprites, so a full pass takes about a second.
local SPRITES_IN_A_TICK = 100
local WAYPOINT_SPRITE = 8
-- Numbers of GetBlipInfoIdType. The other ones are blips on a vehicle, a person, an object or a pickup, and those move.
local TYPE_COORDS, TYPE_RADIUS, TYPE_AREA = 4, 7, 11
-- The values of SetBlipDisplay that show a blip on the main map
local ON_MAIN_MAP = { [2] = true, [3] = true, [4] = true, [6] = true, [8] = true, [10] = true }

-- What the page shows: a marker for each handle
local shown = {}
-- What the imports tell: { name = ..., category = ..., radius = ... } for each handle
local notes = {}
local nextSprite = 0

-- A text of the game without its codes for colours and pictures, such as ~r~. nil when nothing is left.
local function clean(text)
    text = text and text:gsub('~[^~]*~', ''):match('^%s*(.-)%s*$')
    return text ~= '' and text ~= 'NULL' and text or nil
end

local function nameOf(blip, sprite)
    return clean(notes[blip] and notes[blip].name) or clean(GetLabelText('BLIP_' .. sprite))
end

local function categoryOf(blip, sprite)
    local number = notes[blip] and notes[blip].category
    if number == 10 or number == 11 then
        return 'property'
    end
    -- A script names a category of its own with AddTextEntry.
    return number and number > 11 and clean(GetLabelText('BLIP_CAT_' .. number)) or CategoryOf(sprite)
end

-- The marker of a blip, or nil when the main map does not show it.
local function read(blip, sprite)
    local kind = GetBlipInfoIdType(blip)
    local radius = kind == TYPE_RADIUS and notes[blip] and notes[blip].radius or nil
    if not ON_MAIN_MAP[GetBlipInfoIdDisplay(blip)]
        or GetBlipAlpha(blip) == 0
        or blip == GetMainPlayerBlipId()
        or blip == GetNorthRadarBlip()
        or kind == TYPE_AREA
        or (kind == TYPE_RADIUS and not radius) then
        return nil
    end
    local coords = GetBlipInfoIdCoord(blip)
    return {
        id = 'blip:' .. blip,
        x = coords.x,
        y = coords.y,
        label = nameOf(blip, sprite),
        sprite = not radius and sprite or nil,
        -- A colour of its own is 0xRRGGBBAA, and the native can give it as a negative number.
        color = GetBlipColour(blip) & 0xFFFFFFFF,
        category = categoryOf(blip, sprite),
        radius = radius,
        moves = kind ~= TYPE_COORDS and kind ~= TYPE_RADIUS
    }
end

local function isSame(a, b)
    return math.abs(a.x - b.x) < 0.5
        and math.abs(a.y - b.y) < 0.5
        and a.label == b.label
        and a.sprite == b.sprite
        and a.color == b.color
        and a.category == b.category
        and a.radius == b.radius
end

local function show(blip, marker, set, remove)
    local before = shown[blip]
    if marker and not (before and isSame(before, marker)) then
        shown[blip] = marker
        set[#set + 1] = marker
    elseif before and not marker then
        shown[blip] = nil
        remove[#remove + 1] = before.id
    end
end

local function readSprites(from, to, set, remove)
    for sprite = from, to do
        -- The game counts from the first blip of a sprite to the next one, so nothing may come between.
        local blip = sprite ~= WAYPOINT_SPRITE and GetFirstBlipInfoId(sprite)
        while blip and DoesBlipExist(blip) do
            show(blip, read(blip, sprite), set, remove)
            blip = GetNextBlipInfoId(sprite)
        end
    end
end

-- Reads all blips anew, for a map that opens. Answers the list of their markers.
function Blips.readAll()
    shown, notes, nextSprite = {}, {}, 0
    if Config.Blips == false then
        return {}
    end
    -- Each import answers at once with 'rnk-map:blipNotes'.
    TriggerEvent('rnk-map:askBlips')
    local set = {}
    readSprites(0, LAST_SPRITE, set, {})
    return set
end

-- Reads a part of the blips. Answers the markers that are new or changed, and the ids of those that are gone.
function Blips.readNext()
    local set, remove = {}, {}
    if Config.Blips == false then
        return set, remove
    end
    for blip, marker in pairs(shown) do
        if not DoesBlipExist(blip) then
            show(blip, nil, set, remove)
        elseif marker.moves then
            show(blip, read(blip, marker.sprite), set, remove)
        end
    end
    readSprites(nextSprite, math.min(nextSprite + SPRITES_IN_A_TICK - 1, LAST_SPRITE), set, remove)
    nextSprite = nextSprite + SPRITES_IN_A_TICK
    if nextSprite > LAST_SPRITE then
        nextSprite = 0
    end
    return set, remove
end

-- JavaScript gives the handles as text. false: the script has removed the blip, or its number belongs to a new one.
AddEventHandler('rnk-map:blipNotes', function(told)
    for blip, note in pairs(told) do
        notes[tonumber(blip)] = note or nil
    end
end)

-- The page takes the pictures of the icons from this dictionary of the game.
RequestStreamedTextureDict('minimap', false)
