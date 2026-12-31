/** Runs the Lua files of the resource without the game. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fengari from 'fengari';

const { lua, lauxlib, lualib, to_luastring: toLua, to_jsstring: toText } = fengari;
export const read = (...path) => readFileSync(join(import.meta.dirname, '..', '..', ...path), 'utf8');

const RESOURCE = ['config', 'categories', 'blips', 'markers', 'client'].map((name) => {
  return ['resource', 'rnk-map', `${name}.lua`];
});
export const PAGE_LOADED = 'Game.callbacks.ready({}, function() end)';

/**
 * Starts a resource in a game that is not there. `config` changes its settings, and `page` is what the page does then. Answers
 * a function that runs Lua and gives its results as text.
 */
export function start({ config = '', page = PAGE_LOADED, files = RESOURCE } = {}) {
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
  for (const file of files) {
    run(read(...file));
    if (file.at(-1) === 'config.lua') run(config);
  }
  run(page);
  return run;
}
