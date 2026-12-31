import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import fengari from 'fengari';

const { lua, lauxlib, lualib, to_luastring: toLua, to_jsstring: toText } = fengari;
const read = (...path) => readFileSync(join(import.meta.dirname, '..', ...path), 'utf8');

const RESOURCE = [
  ['resource', 'rnk-map', 'config.lua'],
  ['resource', 'rnk-map', 'client.lua'],
];
const PAGE_LOADED = 'Game.callbacks.ready({}, function() end)';

/**
 * Starts a resource in a game that is not there. `config` changes its settings, and `page` is what the page does then. Answers
 * a function that runs Lua and gives its results as text.
 */
function start({ config = '', page = PAGE_LOADED, files = RESOURCE } = {}) {
  const state = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(state);
  const run = (code) => {
    lua.lua_settop(state, 0);
    if (lauxlib.luaL_dostring(state, toLua(code)) !== lua.LUA_OK) throw new Error(toText(lua.lua_tostring(state, -1)));
    return Array.from({ length: lua.lua_gettop(state) }, (_, i) => toText(lauxlib.luaL_tolstring(state, i + 1))).join(
      ' ',
    );
  };
  run(read('test', 'support', 'game.lua'));
  for (const [i, file] of files.entries()) {
    if (i === files.length - 1) run(config);
    run(read(...file));
  }
  run(page);
  return run;
}

test('the command opens the map with the player and closes it again', () => {
  const run = start();
  assert.equal(run('return Game.key, Game.focus, #Game.messages'), 'map F7 false 0');

  run('Game.waypoint = { x = 100.0, y = 200.0 } Game.commands.map()');
  assert.equal(
    run(
      "local m = Game.last('open') return Game.focus, m.theme, m.postals, m.player.x, m.player.heading, m.waypoint.x",
    ),
    'true dark hover 10.0 90.0 100.0',
  );
  run('Game.commands.map()');
  assert.equal(
    run("return Game.focus, (Game.last('close')).action, Game.events[1].name"),
    'false close rnk-map:closed',
  );
});

test('the map does not open over the pause menu or over the page of another resource', () => {
  const run = start();

  assert.equal(run('Game.pauseMenu = true return Game.exports.Open(), #Game.messages'), 'false 0');
  assert.equal(
    run('Game.pauseMenu = false Game.focus = true return Game.exports.Open(), Game.focus, #Game.messages'),
    'false true 0',
  );
  assert.equal(
    run('Game.focus = false return Game.exports.Open(), Game.exports.Open(), Game.exports.IsOpen()'),
    'true false true',
  );
});

test('a close from outside takes no focus that the map does not have', () => {
  const run = start();

  assert.equal(
    run(
      "Game.focus = true Game.exports.Close() Game.fire('onResourceStop', 'rnk-map') return Game.focus, #Game.events",
    ),
    'true 0',
  );
});

test('the stop of the resource gives the focus back, and the stop of another one changes nothing', () => {
  const run = start();
  run('Game.exports.Open()');

  assert.equal(run("Game.fire('onResourceStop', 'other') return Game.focus"), 'true');
  assert.equal(run("Game.fire('onResourceStop', 'rnk-map') return Game.focus"), 'false');
});

test('the position is sent only when it changes, and a vehicle gives the direction', () => {
  const run = start();
  run('Game.exports.Open() Game.pass(1000)');
  assert.equal(run("return select(2, Game.last('player'))"), '0');

  run('Game.ped.x = 12.0 Game.pass(300)');
  assert.equal(run("local m, count = Game.last('player') return m.player.x, count"), '12.0 1');
  run('Game.vehicle = { x = 12.0, y = 20.0, z = 30.0, heading = 180.0 } Game.pass(300)');
  assert.equal(run("local m, count = Game.last('player') return m.player.heading, count"), '180.0 2');
});

test('nothing runs while the map is closed, and a quick second opening has one loop', () => {
  const run = start();
  assert.equal(run('return Game.threads()'), '0');

  run('Game.exports.Open() Game.exports.Close() Game.exports.Open() Game.pass(1000)');
  assert.equal(run('return Game.threads()'), '1');
  run('Game.exports.Close() Game.pass(1000)');
  assert.equal(run('return Game.threads()'), '0');
});

test('the Escape key that closes the map does not reach the pause menu', () => {
  const run = start();
  run('Game.exports.Open() Game.callbacks.close({}, function() end) Game.pass(50)');
  assert.equal(run('return Game.focus, Game.disabled[200], Game.disabled[199]'), 'false true true');
  run('Game.pass(1000)');
  assert.equal(run('return Game.disabled[200]'), 'nil');
});

test('a click sets the waypoint of the game, and the game does not send it back', () => {
  const run = start();
  run('Game.exports.Open() Game.callbacks.setWaypoint({ x = 50, y = 60 }, function() end) Game.pass(2000)');
  assert.equal(
    run("local m, count = Game.last('waypoint') return Game.waypoint.x, m.waypoint.x, count"),
    '50.0 50.0 1',
  );
  assert.equal(
    run('local e = Game.events[1] return #Game.events, e.name, e[1], e[2]'),
    '1 rnk-map:waypointChanged 50.0 60.0',
  );

  run('Game.callbacks.clearWaypoint({}, function() end)');
  assert.equal(
    run("local m = Game.last('waypoint') return Game.waypoint, m.waypoint, Game.events[2][1]"),
    'nil false nil',
  );
});

test('a waypoint that the player sets or reaches in the game shows on the open map', () => {
  const run = start();
  run('Game.exports.Open() Game.waypoint = { x = 5.0, y = 6.0 } Game.pass(300)');
  assert.equal(run("return Game.last('waypoint').waypoint.y"), '6.0');
  run('Game.waypoint = nil Game.pass(300)');
  assert.equal(run("return Game.last('waypoint').waypoint"), 'false');
});

test('without the standalone map there is no command, but the exports work', () => {
  const run = start({ config: 'Config.Standalone = false' });

  assert.equal(run('return Game.commands.map, Game.key, Game.exports.Open()'), 'nil nil true');
});

test('a click changes nothing when the server does not want it', () => {
  const run = start({ config: 'Config.ClickSetsWaypoint = false' });
  run('Game.exports.Open() Game.callbacks.setWaypoint({ x = 50, y = 60 }, function() end)');

  assert.equal(run('return Game.waypoint'), 'nil');
});

test('an opening before the page has loaded waits for it and takes no mouse until then', () => {
  const run = start({ page: '' });
  assert.equal(run('return Game.exports.Open(), Game.focus, #Game.messages'), 'true false 0');

  run(`Game.pass(1000) ${PAGE_LOADED} Game.pass(6000)`);
  assert.equal(
    run("return Game.focus, (Game.last('open')).action, Game.exports.IsOpen(), #Game.printed"),
    'true open true 0',
  );
});

test('without an answer of the page the opening ends after 5 seconds with one line in the console', () => {
  const run = start({ page: '' });
  run('Game.exports.Open() Game.pass(4900)');
  assert.equal(run('return Game.exports.IsOpen(), #Game.printed'), 'true 0');

  run('Game.pass(3000)');
  assert.equal(
    run('return Game.exports.IsOpen(), Game.focus, #Game.printed, Game.events[1].name'),
    'false false 1 rnk-map:closed',
  );
  assert.match(run('return Game.printed[1]'), /page/);
});

test('a page that loads late does not take the mouse from another one', () => {
  const run = start({ page: '' });
  run(`Game.exports.Open() Game.focus = true ${PAGE_LOADED} Game.pass(6000)`);

  assert.equal(run('return Game.exports.IsOpen(), Game.focus, #Game.messages, #Game.printed'), 'false true 1 0');
  assert.equal(run('return Game.messages[1].action'), 'close');
});

test('a page that is loaded anew while the map is open shows the map again', () => {
  const run = start();
  run(`Game.exports.Open() Game.pass(500) ${PAGE_LOADED} Game.pass(500)`);

  assert.equal(run("return select(2, Game.last('open')), Game.focus, Game.threads()"), '2 true 1');
});

test('an opening right after SetWaypoint shows the new waypoint, not the one that the game still tells', () => {
  const run = start();
  run('Game.waypoint = { x = 1.0, y = 2.0 } Game.exports.SetWaypoint(50, 60) Game.waypoint = { x = 1.0, y = 2.0 }');
  run('Game.exports.Open()');
  assert.equal(run("return (Game.last('open')).waypoint.x"), '50.0');

  run('Game.waypoint = { x = 50.0, y = 60.0 } Game.pass(1000)');
  assert.equal(run("return select(2, Game.last('waypoint')), #Game.events"), '0 1');
});

test('a waypoint without a blip is no waypoint', () => {
  const run = start();
  run('Game.waypoint = { x = 5.0, y = 6.0 } Game.hasBlip = false Game.exports.Open()');

  assert.equal(run("return (Game.last('open')).waypoint"), 'false');
});

test('the example has one loop after a quick second call', () => {
  const run = start({ page: '', files: [['examples', 'fivem', 'rnk-map-example', 'client.lua']] });
  run('for _ = 1, 3 do Game.commands.navigator() end Game.pass(1000)');
  assert.equal(run('return Game.threads()'), '1');

  run('Game.commands.navigator() Game.pass(1000)');
  assert.equal(run('return Game.threads()'), '0');
});
