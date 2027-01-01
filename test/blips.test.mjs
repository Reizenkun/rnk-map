import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { colourOf, partsOf } from '../resource/rnk-map/web/icons.js';
import { read, start } from './support/lua.mjs';

/** Lua that lists markers as text, in the order of their names. */
const LIST = `
  function list(markers)
    local texts = {}
    for _, m in ipairs(markers) do
      texts[#texts + 1] = ('%s %s %s,%s %s %s %s'):format(m.id, m.sprite, m.x, m.y, m.color, m.category, m.label)
    end
    table.sort(texts)
    return table.concat(texts, '; ')
  end
  function surface(m)
    local z, points = m.zone, {}
    for _, point in ipairs(z.points or {}) do points[#points + 1] = point[1] .. ',' .. point[2] end
    return ('%s,%s r%s %sx%s/%s %s [%s]'):format(m.x, m.y, z.radius, z.width, z.height, z.heading, z.opacity,
      table.concat(points, ' '))
  end
`;
const SHOPS = `${LIST}
  Game.texts.BLIP_52 = 'Criminal Holdups'
  Game.blips[100] = { sprite = 52, x = 10.0, y = 20.0, colour = 2 }
  Game.blips[101] = { sprite = 52, x = 30.0, y = 40.0 }
`;

/** Loads import.lua as another resource does: \`env\` holds its own global natives. */
const IMPORT = `
  function loadImport(text)
    env = setmetatable({}, { __index = _G })
    env._G = env
    assert(load(text, 'import', 't', env))()
  end
`;
const LOAD_IMPORT = `loadImport([==[${read('resource', 'rnk-map', 'import.lua')}]==])`;
function startWithImport(options) {
  const run = start(options);
  run(`${LIST} ${NATIVES} ${IMPORT} ${LOAD_IMPORT}`);
  return run;
}

/** The natives that make and name blips. Each writes its call down, and gives results that nobody expects. */
const NATIVES = `
  Game.calls = {}
  Game.handle = 200 -- of the newest blip
  local function add(sprite, kind, x, y)
    Game.handle = Game.handle + 1
    Game.blips[Game.handle] = { sprite = sprite, type = kind, x = x, y = y }
    return Game.handle
  end
  function AddBlipForCoord(x, y) return add(1, 4, x, y) end
  function AddBlipForEntity() return add(1, 2, 0.0, 0.0) end
  function AddBlipForRadius(x, y) return add(9, 7, 0.0, 0.0) end
  function AddBlipForArea(x, y) return add(1, 11, 1.0, 2.0) end
  function SetBlipRotation() end
  function SetBlipSquaredRotation() end
  function RemoveBlip(blip) Game.blips[blip] = nil return nil, 'removed', nil end
  function SetBlipScale(...) Game.calls[#Game.calls + 1] = select('#', ...) end
  function SetBlipCategory() end
  function BeginTextCommandSetBlipName() end
  function AddTextComponentString() end
  function AddTextComponentInteger() end
  function EndTextCommandSetBlipName() end
  function SetBlipNameFromTextFile() end
`;
const named = (key, text) =>
  `env.BeginTextCommandSetBlipName('${key}') env.AddTextComponentString('${text}') env.EndTextCommandSetBlipName(blip)`;

test('the map opens with the blips that the game shows on its main map', () => {
  const run = start();
  run(`${SHOPS}
    Game.blips[1] = { sprite = 6, x = 0.0, y = 0.0 }
    Game.blips[2] = { sprite = 7, x = 0.0, y = 0.0 }
    Game.blips[102] = { sprite = 60, x = 1.0, y = 2.0, colour = 5, display = 8 }
    Game.blips[103] = { sprite = 60, x = 1.0, y = 2.0, alpha = 0 }
    Game.blips[104] = { sprite = 9, x = 1.0, y = 2.0, type = 7 }
    Game.blips[105] = { sprite = 5, x = 1.0, y = 2.0, type = 11 }
    for i, display in ipairs({ 0, 1, 5, 7, 9 }) do
      Game.blips[110 + i] = { sprite = 60, x = 1.0, y = 2.0, display = display }
    end
    Game.waypoint = { x = 5.0, y = 5.0 }
    Game.exports.Open()`);
  assert.equal(
    run("return list(Game.last('open').blips)"),
    [
      'blip:100 52 10.0,20.0 2 shops Criminal Holdups',
      'blip:101 52 30.0,40.0 0 shops Criminal Holdups',
      'blip:102 60 1.0,2.0 5 services nil',
    ].join('; '),
  );
});

test('only the changes of the blips are sent while the map is open', () => {
  const run = start();
  run(`${SHOPS} Game.exports.Open() Game.pass(3000)`);
  assert.equal(run("return select(2, Game.last('markers'))"), '0');

  run('Game.blips[101] = nil Game.blips[100].colour = 5 Game.blips[107] = { sprite = 900, x = 1.0, y = 1.0 }');
  run(`Game.pass(1500)
    set, remove = {}, {}
    for _, message in ipairs(Game.messages) do
      for _, m in ipairs(message.set or {}) do set[#set + 1] = m end
      for _, id in ipairs(message.remove or {}) do remove[#remove + 1] = id end
    end`);
  assert.equal(
    run("return list(set), table.concat(remove, ' ')"),
    'blip:100 52 10.0,20.0 5 shops Criminal Holdups; blip:107 900 1.0,1.0 0 property nil blip:101',
  );
});

test('a blip on a vehicle follows it at each interval, and one that is hidden goes', () => {
  const run = start();
  run('Game.blips[100] = { sprite = 225, x = 1.0, y = 1.0, type = 1 } Game.exports.Open() Game.pass(200)');
  run('Game.blips[100].x = 50.0 Game.pass(110)');
  assert.equal(run("local m = Game.last('markers') return m.set[1].x, #m.remove"), '50.0 0');
  run('Game.blips[100].alpha = 0 Game.pass(110)');
  assert.equal(run("local m = Game.last('markers') return #m.set, m.remove[1]"), '0 blip:100');
});

test('the blips are not read while the map is closed or when the server does not want them', () => {
  const closed = start();
  closed(`${SHOPS} Game.pass(3000) Game.exports.Open() Game.exports.Close() Game.reads = 0 Game.pass(3000)`);
  assert.equal(closed('return Game.reads'), '0');

  const off = start({ config: 'Config.Blips = false' });
  off(`${SHOPS} Game.exports.SetMarker('a', { x = 1, y = 2 }) Game.exports.Open() Game.pass(3000)`);
  assert.equal(off("local m = Game.last('open') return Game.reads, #m.blips, #m.markers"), 'nil 0 1');
});

test('an old config.lua shows the blips, and own lines change their groups', () => {
  const old = start({ config: 'Config.Blips = nil Config.BlipCategories = nil' });
  old(`${SHOPS} Game.exports.Open()`);
  assert.equal(old("local m = Game.last('open') return #m.blips, m.blips[1].category"), '2 shops');

  const own = start({ config: "Config.BlipCategories = { [52] = 'Food' }" });
  own(`${SHOPS} Game.blips[102] = { sprite = 110, x = 1.0, y = 2.0 } Game.exports.Open()`);
  assert.match(own("return list(Game.last('open').blips)"), /blip:100 52 .* Food .*blip:102 110 .* shops/);
});

test('the page knows the colours and the pictures of the numbers', () => {
  // A great number is the colour itself, and the game can give it as a negative one.
  assert.deepEqual([1, 0xff8000ff, -8388353, 'red'].map(colourOf), ['#e03232', '#ff8000ff', '#ff8000ff', 'red']);
  // A cell of the first sheet, one of the second, two over each other, and none.
  assert.deepEqual(partsOf(52), [[0, 576, 0, 64, 64]]);
  assert.deepEqual(partsOf(63), [[1, 640, 576, 64, 64]]);
  assert.equal(partsOf(350).length, 2);
  assert.deepEqual(partsOf(1), []);
});

test('each icon is in one group only', () => {
  const lists = [...read('resource', 'rnk-map', 'categories.lua').matchAll(/= \{([\d,\s]+)\}/g)];
  const sprites = lists.flatMap(([, list]) => list.split(',').map(Number));
  assert.ok(sprites.length > 100);
  assert.equal(new Set(sprites).size, sprites.length);
});

test('markers and codes of other resources hold with the map closed, and two resources can use one id', () => {
  const run = start();
  run(`${LIST}
    Game.caller = 'jobs' Game.exports.SetMarker('a', { x = 1, y = 2, label = 'Job', sprite = 60, category = 'Jobs' })
    Game.exports.SetPostal('0101', 5, 6)
    Game.caller = 'shops' Game.exports.SetMarker('a', { x = 3, y = 4, color = '#fff' })
    Game.exports.SetZone('a', { x = 5, y = 6, radius = 50 })
    Game.exports.SetPostal('0101', 7, 8) Game.exports.RemovePostal(1000)
    Game.exports.Open()`);
  assert.equal(
    run("return list(Game.last('open').markers)"),
    'marker:jobs:a 60 1.0,2.0 nil Jobs Job; marker:shops:a nil 3.0,4.0 #fff other nil; ' +
      'zone:shops:a nil 5.0,6.0 nil areas nil',
  );
  const codes = `
    local texts = {}
    for _, p in ipairs(codes) do texts[#texts + 1] = ('%s %s %s %s'):format(p.code, p.x, p.removed, p.original) end
    return table.concat(texts, '; ')`;
  assert.equal(run(`local codes = Game.last('open').changedPostals ${codes}`), '0101 7.0 false nil; 1000 nil true nil');

  // The end of a resource takes only its own things away, and the code goes back to the change before.
  run("Game.fire('onResourceStop', 'shops')");
  assert.equal(
    run("local gone = Game.last('markers').remove table.sort(gone) return table.concat(gone, ' ')"),
    'marker:shops:a zone:shops:a',
  );
  assert.equal(run(`local codes = Game.last('postals').postals ${codes}`), '1000 nil nil true; 0101 5.0 false nil');
  run("Game.caller = 'jobs' Game.exports.RemoveMarker('a')");
  assert.equal(run("return Game.last('markers').remove[1]"), 'marker:jobs:a');
});

test('a zone of another resource is a circle, a box or any shape, and its points can have each form', () => {
  const run = start();
  run(`${LIST} Game.caller = 'jobs' Game.exports.Open()
    Game.exports.SetZone('a', { x = 1, y = 2, radius = 50, opacity = 0.5, category = 'Jobs', label = 'Job', color = 2 })`);
  const last = "local m = Game.last('markers').set[1]";
  assert.equal(
    run(`${last} return list({ m }), surface(m)`),
    ['zone:jobs:a nil 1.0,2.0 2 Jobs Job 1.0,2.0 r50 nilxnil/nil 0.5 []'].join(),
  );
  run("Game.exports.SetZone('a', { x = 1, y = 2, width = 20, height = 10 })");
  assert.equal(run(`${last} return m.category, surface(m)`), 'areas 1.0,2.0 rnil 20x10/0.0 nil []');
  run("Game.exports.SetZone('a', { x = 1, y = 2, width = 20, height = 10, heading = 45 })");
  assert.equal(run(`${last} return surface(m)`), '1.0,2.0 rnil 20x10/45 nil []');
  run(
    "Game.exports.SetZone('a', { points = { { 0, 10 }, { x = 40, y = 10, z = 30 }, { x = 40, y = 50 }, { 20, 20 } } })",
  );
  assert.equal(
    run(`${last} return surface(m)`),
    '20.0,30.0 rnil nilxnil/nil nil [0.0,10.0 40.0,10.0 40.0,50.0 20.0,20.0]',
  );
  run("Game.exports.RemoveZone('a')");
  assert.equal(run("return Game.last('markers').remove[1], #Markers.all()"), 'zone:jobs:a 0');
});

test('the import tells the size of the circles and the rectangles of the game, and a change of them is sent', () => {
  const run = startWithImport();
  run(`Game.texts.BLIP_9 = 'Radius'
    circle = env.AddBlipForRadius({ x = 1.0 }, 150.0) Game.blips[circle].colour = -8388353
    area = env.AddBlipForArea(1.0, 2.0, 3.0, 200.0, 60.0) Game.blips[area].alpha = 102
    vector = env.AddBlipForArea({ x = 1.0 }, 20.0, 30.0) env.SetBlipRotation(vector, 330)
    blip = vector ${named('STRING', 'Gang')}
    icon = env.AddBlipForCoord(1.0, 2.0) env.SetBlipRotation(icon, 90)
    Game.exports.Open() found = {}
    for _, m in ipairs(Game.last('open').blips) do found[m.id] = m end`);
  const look = (id) => run(`local m = found['blip:${id}'] return m.category, m.label, m.sprite, m.color, surface(m)`);
  // A zone has no name of its icon.
  assert.equal(look(201), 'areas nil nil -8388353 0.0,0.0 r150.0 nilxnil/nil nil []');
  assert.equal(look(202), 'areas nil nil 0 1.0,2.0 rnil 200.0x60.0/0.0 0.4 []');
  assert.equal(look(203), 'areas Gang nil 0 1.0,2.0 rnil 20.0x30.0/330 nil []');
  assert.equal(run("return found['blip:204'].zone"), 'nil');

  const change = (code) =>
    run(`Game.messages = {} ${code} Game.pass(1500)
    local m, count = Game.last('markers') return count, #m.set, m.set[1].id, surface(m.set[1])`);
  assert.equal(change('env.SetBlipRotation(area, 45)'), '1 1 blip:202 1.0,2.0 rnil 200.0x60.0/45 0.4 []');
  assert.equal(change('env.SetBlipSquaredRotation(area, 12.5)'), '1 1 blip:202 1.0,2.0 rnil 200.0x60.0/12.5 0.4 []');
  assert.equal(change('Game.blips[area].alpha = 51'), '1 1 blip:202 1.0,2.0 rnil 200.0x60.0/12.5 0.2 []');
  assert.equal(change('env.SetBlipScale(circle, 80.0)'), '1 1 blip:201 0.0,0.0 r80.0 nilxnil/nil nil []');
  // A colour of its own has an opacity, and the zone gets both apart from each other.
  const red = 'Game.blips[area].alpha = 255 Game.blips[area].colour = 0xFF000033';
  assert.equal(change(red), '1 1 blip:202 1.0,2.0 rnil 200.0x60.0/12.5 0.2 []');
  assert.equal(run("return Game.last('markers').set[1].color == 0xFF0000FF & 0xFFFFFFFF"), 'true');
});

test('the import tells the scale of a blip, and that of a zone is its size', () => {
  const run = startWithImport();
  run(`icon = env.AddBlipForCoord(1.0, 2.0) env.SetBlipScale(icon, 0.6)
    area = env.AddBlipForArea(1.0, 2.0, 3.0, 200.0, 60.0) env.SetBlipScale(area, 90.0)
    Game.exports.Open() found = {}
    for _, m in ipairs(Game.last('open').blips) do found[m.id] = m end`);
  assert.equal(run("return found['blip:201'].scale, found['blip:202'].scale"), '0.6 nil');
  assert.equal(run("return surface(found['blip:202'])"), '1.0,2.0 rnil 90.0x90.0/0.0 nil []');
  run('Game.messages = {} env.SetBlipScale(icon, 1.2) Game.pass(1500)');
  assert.equal(run("local set = Game.last('markers').set return #set, set[1].scale"), '1 1.2');
});

test('a blip that is gone without a word leaves nothing for a new one with its handle', () => {
  const run = startWithImport();
  const zones = `area = env.AddBlipForArea(1.0, 2.0, 3.0, 200.0, 60.0) circle = env.AddBlipForRadius({ x = 1.0 }, 150.0)`;
  const look = (code) =>
    run(`Game.messages = {} ${code} Game.pass(1500)
      local m = Game.last('markers') table.sort(m.remove) return list(m.set), table.concat(m.remove, ' ')`);
  // The map does not show the last one, so it is not in the list of those that go.
  run(`${zones} blip = env.AddBlipForCoord(3.0, 4.0) ${named('STRING', 'Old')} Game.blips[blip].display = 0
    Game.exports.Open()`);
  assert.equal(look('Game.blips = {}'), ' blip:201 blip:202');
  const again = `Game.blips[area] = { sprite = 5, x = 1.0, y = 2.0, type = 11 }
    Game.blips[circle] = { sprite = 9, x = 1.0, y = 2.0, type = 7 } Game.blips[blip] = { sprite = 1, x = 3.0, y = 4.0 }`;
  assert.equal(look(again), 'blip:203 1 3.0,4.0 0 other nil ');

  // The handle can come again before the next look: a circle then has no use for the size of a rectangle.
  run(`${zones} Game.pass(1500)`);
  assert.equal(
    look('Game.blips[area], Game.blips[circle] = Game.blips[circle], Game.blips[area]'),
    ' blip:204 blip:205',
  );
});

test('a click on a marker of another resource tells its id and its resource, and one on a blip tells nothing', () => {
  const run = start({ config: 'Config.ClickSetsWaypoint = false' });
  run(`Game.caller = 'jobs' Game.exports.SetMarker('a', { x = 1, y = 2 }) Game.exports.Open()
    Game.callbacks.clickMarker({ name = 'marker:jobs:a' }, function() end)
    Game.callbacks.clickMarker({ name = 'blip:100' }, function() end)`);
  assert.equal(
    run('local e = Game.events[1] return #Game.events, e.name, e[1], e[2]'),
    '1 rnk-map:markerClicked a jobs',
  );
});

test('the import tells the names, the category and the radius, and the script does not notice it', () => {
  const run = startWithImport();
  run(`Game.texts.SHOP_KEY = 'Shop ~a~ No. ~1~' Game.texts.BANK = '~g~Bank~s~' Game.texts.BLIP_CAT_12 = 'Stores'
    blip = env.AddBlipForCoord(1.0, 2.0) ${named('STRING', '~r~Bakery')} env.SetBlipCategory(blip, 12)
    blip = env.AddBlipForCoord(3.0, 4.0) env.BeginTextCommandSetBlipName('SHOP_KEY')
    env.AddTextComponentString('LTD') env.AddTextComponentInteger(7) env.EndTextCommandSetBlipName(blip)
    blip = env.AddBlipForCoord(5.0, 6.0) env.SetBlipNameFromTextFile(blip, 'BANK')
    circle = env.AddBlipForRadius({ x = 1.0 }, 150.0)
    env.AddTextComponentString('a text of the screen')
    Game.exports.Open()`);
  assert.equal(
    run("return list(Game.last('open').blips)"),
    [
      'blip:201 1 1.0,2.0 0 Stores Bakery',
      'blip:202 1 3.0,4.0 0 other Shop LTD No. 7',
      'blip:203 1 5.0,6.0 0 other Bank',
      'blip:204 nil 0.0,0.0 0 areas nil',
    ].join('; '),
  );
  assert.equal(
    run('return (function(...) return select("#", ...), ... end)(env.RemoveBlip(203))'),
    '3 nil removed nil',
  );
  run('env.SetBlipScale(circle, 80.0, nil) Game.pass(1500)');
  assert.equal(run("return Game.calls[1], Game.last('markers').set[1].zone.radius"), '3 80.0');
});

test('what two resources tell about a blip goes together, whichever tells it last', () => {
  const run = startWithImport();
  run(`first = env ${LOAD_IMPORT}
    area = first.AddBlipForArea(1.0, 2.0, 3.0, 200.0, 60.0)
    blip = env.AddBlipForCoord(3.0, 4.0) ${named('STRING', 'Shop')}
    Game.exports.Open()
    env.SetBlipCategory(area, 10) first.SetBlipCategory(blip, 10) Game.messages = {} Game.pass(1500)`);
  const look = (markers) =>
    run(`local zone for _, m in ipairs(${markers}) do zone = m.zone and surface(m) or zone end
      return list(${markers}), zone`);
  const both =
    'blip:201 nil 1.0,2.0 0 property nil; blip:202 1 3.0,4.0 0 property Shop 1.0,2.0 rnil 200.0x60.0/0.0 nil []';
  assert.equal(look("Game.last('markers').set"), both);
  run('Game.exports.Close() Game.exports.Open()');
  assert.equal(look("Game.last('open').blips"), both);

  // The end of a blip takes away what all of them have told.
  run(`first.RemoveBlip(area) Game.blips[area] = { sprite = 1, x = 5.0, y = 6.0 } Game.messages = {} Game.pass(1500)`);
  assert.equal(look("Game.last('markers').set"), 'blip:201 1 5.0,6.0 0 other nil nil');
});

test('a new blip with the handle of an old one does not take its name', () => {
  const run = startWithImport();
  run(`blip = env.AddBlipForCoord(1.0, 2.0) ${named('STRING', 'Old')} env.RemoveBlip(blip)
    Game.exports.Open() Game.exports.Close()
    Game.blips[201] = { sprite = 1, x = 1.0, y = 2.0 } Game.exports.Open()`);
  assert.equal(run("return Game.last('open').blips[1].label"), 'nil');
});

test('a new blip takes nothing that another resource has told about an old one with its handle', () => {
  const run = startWithImport();
  run(`blip = env.AddBlipForCoord(1.0, 2.0) ${named('STRING', 'Old')} Game.exports.Open()
    ${LOAD_IMPORT} Game.blips[blip] = nil Game.handle = blip - 1 env.AddBlipForRadius({ x = 1.0 }, 50.0)
    Game.messages = {} Game.pass(1500)`);
  assert.equal(run("local m = Game.last('markers').set[1] return m.id, m.label, m.zone.radius"), 'blip:201 nil 50.0');
});

test('the import talks only while the map is open, and also when it starts then', () => {
  const run = startWithImport();
  run("told = 0 AddEventHandler('rnk-map:blipNotes', function() told = told + 1 end)");
  run(`blip = env.AddBlipForCoord(1.0, 2.0) ${named('STRING', 'Bakery')}`);
  assert.equal(run('return told'), '0');
  run(`Game.exports.Open() told = 0 ${named('STRING', 'Butcher')} Game.pass(1500)`);
  assert.equal(run("return told, Game.last('markers').set[1].label"), '1 Butcher');
  run(`Game.exports.Close() ${named('STRING', 'Baker')}`);
  assert.equal(run('return told'), '1');
  run(`Game.exports.Open() told = 0 ${LOAD_IMPORT}
    blip = env.AddBlipForCoord(1.0, 2.0) ${named('STRING', 'Late')} Game.pass(1500)`);
  // The new blip, and its name.
  assert.equal(run("return told, Game.last('markers').set[1].label"), '2 Late');
});

test('a fault of the import or of the map does not reach the script', () => {
  const run = startWithImport();
  run(`function GetLabelText() error('no text') end
    blip = env.AddBlipForCoord(1.0, 2.0)
    env.SetBlipNameFromTextFile(blip, 'BANK') env.BeginTextCommandSetBlipName(nil) env.EndTextCommandSetBlipName(blip)
    Game.exports.IsOpen = nil
    ${LOAD_IMPORT}`);
  assert.equal(run('return env.AddBlipForCoord(3.0, 4.0)'), '202');
});

test('the import for JavaScript does the same', () => {
  const events = {};
  const told = [];
  const alive = new Set([1, 2, 3, 4, 5]);
  let last = 0;
  const game = {
    on: (name, handler) => (events[name] = handler),
    emit: (name, notes) => told.push(JSON.parse(JSON.stringify(notes))),
    // rnk-map does not run.
    exports: {},
    AddBlipForCoord: () => (last += 1),
    AddBlipForRadius: () => (last += 1),
    RemoveBlip: (...args) => ['removed', ...args],
    DoesBlipExist: (blip) => alive.has(blip),
    GetLabelText: (key) => ({ SHOP_KEY: 'Shop ~a~ No. ~1~' })[key] ?? 'NULL',
    BeginTextCommandSetBlipName() {},
    AddTextComponentString() {},
    AddTextComponentInteger() {},
    EndTextCommandSetBlipName() {},
    AddBlipForArea: () => (last += 1),
    SetBlipRotation() {},
    SetBlipScale() {},
    SetBlipCategory() {
      return this;
    },
  };
  vm.runInNewContext(read('resource', 'rnk-map', 'import.js'), game);

  const shop = game.AddBlipForCoord(1, 2);
  game.BeginTextCommandSetBlipName('SHOP_KEY');
  game.AddTextComponentString('LTD');
  game.AddTextComponentInteger(7);
  game.EndTextCommandSetBlipName(shop);
  const circle = game.AddBlipForRadius(1, 2, 3, 150);
  game.SetBlipScale(circle, 80);
  game.AddBlipForRadius(1, 2, 3, 150);
  game.SetBlipRotation(game.AddBlipForArea([1, 2, 3], 200, 60), 30);
  game.SetBlipRotation(shop, 90);
  game.SetBlipScale(shop, 0.7);
  game.SetBlipScale(game.AddBlipForArea([1, 2, 3], 200, 60), 90);
  alive.delete(3);
  const self = {};
  assert.equal(game.SetBlipCategory.call(self, shop, 10), self);
  assert.deepEqual(told, []);

  events['rnk-map:askBlips']();
  assert.deepEqual(told, [
    {
      1: { name: 'Shop LTD No. 7', scale: 0.7, category: 10 },
      2: { radius: 80 },
      4: { size: [200, 60], heading: 30 },
      5: { size: [90, 90] },
    },
  ]);
  assert.deepEqual(game.RemoveBlip(shop, 'more'), ['removed', shop, 'more']);
  assert.deepEqual(told[1], { 1: false });
  // Another resource can have told something about the last blip with this handle.
  assert.equal(game.AddBlipForCoord(1, 2), 6);
  assert.deepEqual(told[2], { 6: false });
  events['rnk-map:closed']();
  game.RemoveBlip(circle);
  assert.equal(told.length, 3);
  // A fault inside stays inside.
  game.GetLabelText = () => {
    throw new Error('no text');
  };
  game.BeginTextCommandSetBlipName('SHOP_KEY');
  game.EndTextCommandSetBlipName(circle);
});
