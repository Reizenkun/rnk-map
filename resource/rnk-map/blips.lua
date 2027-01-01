-- Reads the blips of the game for the map, while it is open. No native tells the name, the category and the scale of a blip:
-- they come from the scripts that load import.lua or import.js.

Blips = {}

local LAST_SPRITE = 965
-- One tick reads the blips of this many sprites, so a full pass takes about a second.
local SPRITES_IN_A_TICK = 100
local WAYPOINT_SPRITE = 8
-- The game gives a rectangle the sprite of a dot. This one of the game is for rectangles, and it stands in the group of zones.
local AREA_SPRITE = 5
-- Numbers of GetBlipInfoIdType. The other ones are blips on a vehicle, a person, an object or a pickup, and those move.
local TYPE_COORDS, TYPE_RADIUS, TYPE_AREA = 4, 7, 11
-- The values of SetBlipDisplay that show a blip on the main map
local ON_MAIN_MAP = { [2] = true, [3] = true, [4] = true, [6] = true, [8] = true, [10] = true }

-- What the page shows: a marker or a zone for each handle
local shown = {}
-- What the imports tell for each handle:
-- { name = ..., category = ..., scale = ..., radius = ..., size = { ..., ... }, heading = ... }
local notes = {}
local nextSprite = 0

-- A text of the game without its codes for colours and pictures, such as ~r~. nil when nothing is left.
local function clean(text)
    text = text and text:gsub('~[^~]*~', ''):match('^%s*(.-)%s*$')
    return text ~= '' and text ~= 'NULL' and text or nil
end

-- sprite: false for a zone, which shows no icon that could give it a name
local function nameOf(blip, sprite)
    return clean(notes[blip] and notes[blip].name) or sprite and clean(GetLabelText('BLIP_' .. sprite)) or nil
end

local function categoryOf(blip, sprite)
    local number = notes[blip] and notes[blip].category
    if number == 10 or number == 11 then
        return 'property'
    end
    -- A script names a category of its own with AddTextEntry.
    return number and number > 11 and clean(GetLabelText('BLIP_CAT_' .. number)) or CategoryOf(sprite)
end

-- A script gives a colour of its own as 0xRRGGBBAA. The other ones are small numbers.
local function isOwnColour(colour)
    return colour & ~0xFF ~= 0
end

-- The circle or the rectangle of a blip for the page, or nil when no import has told its size. Only this function knows how
-- the game counts: the first length of a rectangle runs from west to east, the second one from south to north, both from side
-- to side, and a rotation is in degrees counter-clockwise.
local function zoneOf(blip, kind)
    local note = notes[blip] or {}
    local colour = GetBlipColour(blip)
    local alpha = GetBlipAlpha(blip) / 255 * (isOwnColour(colour) and (colour & 0xFF) / 255 or 1)
    -- A script that sets no opacity gets that of the map: a full colour would hide the streets.
    local opacity = alpha < 1 and alpha or nil
    if kind == TYPE_AREA and note.size then
        return { width = note.size[1], height = note.size[2], heading = note.heading or 0.0, opacity = opacity }
    elseif kind == TYPE_RADIUS and note.radius then
        return { radius = note.radius, opacity = opacity }
    end
    return nil
end

-- The marker or the zone of a blip, or nil when the main map does not show it.
local function read(blip, sprite)
    local kind = GetBlipInfoIdType(blip)
    local isZone = kind == TYPE_RADIUS or kind == TYPE_AREA
    local zone = isZone and zoneOf(blip, kind) or nil
    if not ON_MAIN_MAP[GetBlipInfoIdDisplay(blip)]
        or GetBlipAlpha(blip) == 0
        or blip == GetMainPlayerBlipId()
        or blip == GetNorthRadarBlip()
        or (isZone and not zone) then
        return nil
    end
    local coords, colour = GetBlipInfoIdCoord(blip), GetBlipColour(blip)
    return {
        id = 'blip:' .. blip,
        x = coords.x,
        y = coords.y,
        label = nameOf(blip, not isZone and sprite),
        sprite = not isZone and sprite or nil,
        scale = not isZone and notes[blip] and notes[blip].scale or nil,
        -- The native can give a colour of its own as a negative number. The opacity of a zone stands in the zone.
        color = (isZone and isOwnColour(colour) and colour | 0xFF or colour) & 0xFFFFFFFF,
        category = categoryOf(blip, kind == TYPE_AREA and AREA_SPRITE or sprite),
        zone = zone,
        moves = kind ~= TYPE_COORDS and not isZone
    }
end

local function isSameZone(a, b)
    if not a or not b then
        return a == b
    end
    return a.radius == b.radius
        and a.width == b.width
        and a.height == b.height
        and a.heading == b.heading
        and a.opacity == b.opacity
end

local function isSame(a, b)
    return math.abs(a.x - b.x) < 0.5
        and math.abs(a.y - b.y) < 0.5
        and a.label == b.label
        and a.sprite == b.sprite
        and a.scale == b.scale
        and a.color == b.color
        and a.category == b.category
        and isSameZone(a.zone, b.zone)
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
    -- A new blip can get the handle of one that is gone. Those that are still shown were there a moment ago.
    for blip in pairs(notes) do
        if not shown[blip] and not DoesBlipExist(blip) then
            notes[blip] = nil
        end
    end
    readSprites(nextSprite, math.min(nextSprite + SPRITES_IN_A_TICK - 1, LAST_SPRITE), set, remove)
    nextSprite = nextSprite + SPRITES_IN_A_TICK
    if nextSprite > LAST_SPRITE then
        nextSprite = 0
    end
    return set, remove
end

-- An import knows only what its own resource has said about a blip, so the fields of all of them go together. false: the
-- script has removed the blip, or its number belongs to a new one. JavaScript gives the handles as text.
AddEventHandler('rnk-map:blipNotes', function(told)
    for handle, note in pairs(told) do
        local blip = tonumber(handle)
        if note then
            notes[blip] = notes[blip] or {}
            for field, value in pairs(note) do
                notes[blip][field] = value
            end
        else
            notes[blip] = nil
        end
    end
end)

-- The page takes the pictures of the icons from this dictionary of the game.
RequestStreamedTextureDict('minimap', false)
