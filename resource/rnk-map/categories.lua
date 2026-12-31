-- The groups of blips on the map, by the number of their icon. This is the default: your own lines in Config.BlipCategories
-- count before it. An icon that is in no list belongs to 'other'.

local SPRITES = {
    areas = { 4, 5, 9, 10, 482 },
    shops = {
        52, 59, 110, 140, 469, 521, 617, 628, 671, 844, 925
    },
    services = {
        41, 60, 61, 108, 137, 153, 188, 237, 272, 277, 278, 285, 407, 419, 436, 498, 500, 525, 526, 817, 893, 942
    },
    vehicles = {
        50, 64, 72, 100, 225, 226, 326, 348, 356, 357, 359, 360, 361, 376, 402, 404, 410, 427, 446, 512, 523, 524, 755,
        778, 779, 782, 810, 812, 830, 831, 832, 856, 872, 931
    },
    style = { 71, 73, 75, 362, 366 },
    leisure = {
        38, 74, 85, 87, 89, 90, 92, 93, 94, 95, 97, 98, 99, 101, 102, 103, 109, 117, 119, 121, 122, 126, 127, 135, 136, 141,
        197, 266, 309, 311, 313, 314, 315, 316, 377, 546, 614, 679, 680, 681, 682, 683, 684, 740, 747, 748, 777, 827, 889
    },
    work = {
        67, 68, 198, 317, 318, 477, 478, 479, 496, 497, 499, 501, 513, 527, 568, 615, 616, 780, 801, 843, 846, 851, 867, 924,
        940, 941, 944
    },
    property = {
        40, 267, 350, 369, 370, 371, 372, 374, 375, 455, 473, 474, 475, 476, 492, 557, 569, 590, 826, 845, 900, 903, 939,
        948
    }
}

local categoryOfSprite = {}
for category, sprites in pairs(SPRITES) do
    for _, sprite in ipairs(sprites) do
        categoryOfSprite[sprite] = category
    end
end

-- sprite: the number of the icon, or nil
function CategoryOf(sprite)
    return (Config.BlipCategories or {})[sprite] or categoryOfSprite[sprite] or 'other'
end
