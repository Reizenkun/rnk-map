// The same as import.lua, for a resource in JavaScript:
//
//   client_scripts { '@rnk-map/import.js', 'client.js' }
(() => {
  /** `{ name, category, scale, radius, size: [width, height], heading }` by the handle of the blip. */
  const notes = new Map();
  let isMapOpen = false;
  /** The name that the script writes now: `{ key, parts }`. */
  let writing = null;
  /** A script that begins a name and never ends it must not fill the memory. */
  const MOST_PARTS = 20;

  function tell(blip) {
    if (isMapOpen) emit('rnk-map:blipNotes', { [blip]: notes.get(blip) ?? false });
  }

  function note(blip, field, value) {
    notes.set(blip, { ...notes.get(blip), [field]: value });
    tell(blip);
  }

  /**
   * The game gives the handle of a blip that is gone to a new one. The map hears of each new blip, because another resource
   * can have told something about the old one.
   */
  function forget(blip) {
    notes.delete(blip);
    tell(blip);
  }

  /** Calls `watch` with the result and all arguments after the native. A fault in it does not reach the script. */
  function wrap(name, watch) {
    const native = globalThis[name];
    if (typeof native !== 'function') return;
    globalThis[name] = function (...args) {
      const result = native.apply(this, args);
      try {
        watch(result, ...args);
      } catch {
        // The map then shows the usual name of the icon.
      }
      return result;
    };
  }

  /** These natives write many other texts too, some in each frame. Outside of the name of a blip there is one test more. */
  function wrapText(name, textOf) {
    const native = globalThis[name];
    if (typeof native !== 'function') return;
    globalThis[name] = function (...args) {
      if (writing !== null && writing.parts.length < MOST_PARTS) {
        try {
          writing.parts.push(textOf(...args));
        } catch {
          writing.parts.push('');
        }
      }
      return native.apply(this, args);
    };
  }

  for (const name of ['AddBlipForCoord', 'AddBlipForEntity', 'AddBlipForPickup']) wrap(name, forget);
  wrap('AddBlipForRadius', (blip, ...args) => {
    forget(blip);
    note(blip, 'radius', args[args.length - 1]);
  });
  wrap('AddBlipForArea', (blip, ...args) => {
    forget(blip);
    note(blip, 'size', args.slice(-2));
  });
  for (const name of ['SetBlipRotation', 'SetBlipSquaredRotation']) {
    wrap(name, (_, blip, rotation) => {
      if (notes.get(blip)?.size !== undefined) note(blip, 'heading', rotation);
    });
  }
  // The scale of a circle is its radius, and that of a rectangle is the length of each side.
  wrap('SetBlipScale', (_, blip, scale) => {
    const known = notes.get(blip);
    if (known?.radius !== undefined) note(blip, 'radius', scale);
    else if (known?.size !== undefined) note(blip, 'size', [scale, scale]);
    else note(blip, 'scale', scale);
  });
  wrap('SetBlipCategory', (_, blip, category) => note(blip, 'category', category));
  wrap('RemoveBlip', (_, blip) => {
    if (notes.has(blip)) forget(blip);
  });

  wrap('BeginTextCommandSetBlipName', (_, key) => {
    writing = { key, parts: [] };
  });
  wrapText('AddTextComponentSubstringPlayerName', String);
  wrapText('AddTextComponentString', String);
  wrapText('AddTextComponentInteger', String);
  wrapText('AddTextComponentFormattedInteger', (number) => String(number));
  wrapText('AddTextComponentSubstringTextLabel', (key) => GetLabelText(key));
  wrap('EndTextCommandSetBlipName', (_, blip) => {
    const name = writing;
    writing = null;
    if (name === null) return;
    // The text of a key has places for the parts: ~a~ for a text and ~1~ for a number. That of 'STRING' is one part.
    const text = name.key === 'STRING' ? '~a~' : GetLabelText(name.key);
    let index = 0;
    note(
      blip,
      'name',
      text.replace(/~[a1]~/g, () => name.parts[index++] ?? ''),
    );
  });
  wrap('SetBlipNameFromTextFile', (_, blip, key) => note(blip, 'name', GetLabelText(key)));
  wrap('SetBlipNameToPlayerName', (_, blip, player) => note(blip, 'name', GetPlayerName(player)));

  // rnk-map asks when it opens. From then on the changes go to it by themselves, until it closes.
  on('rnk-map:askBlips', () => {
    isMapOpen = true;
    for (const blip of notes.keys()) if (!DoesBlipExist(blip)) notes.delete(blip);
    emit('rnk-map:blipNotes', Object.fromEntries(notes));
  });
  on('rnk-map:closed', () => {
    isMapOpen = false;
  });
  // This resource can start while the map is open. The call fails when rnk-map does not run.
  try {
    isMapOpen = exports['rnk-map'].IsOpen();
  } catch {
    isMapOpen = false;
  }
})();
