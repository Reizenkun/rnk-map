// Copy this file into your project: it is all that React needs.
import { useEffect, useRef, useState } from 'react';

// In the game the library comes from the resource rnk-map. `npm run dev` takes another address: see .env.development
// Without Vite there is no `import.meta.env`.
const LIBRARY = import.meta.env?.VITE_RNK_MAP ?? 'https://cfx-nui-rnk-map/web/';

let library = null;

/** Loads the library with its style sheet, once for the whole page. */
function loadLibrary() {
  library ??= Promise.all([
    // The comments tell Vite and webpack to leave the address alone.
    import(/* @vite-ignore */ /* webpackIgnore: true */ new URL(`${LIBRARY}rnk-map.js`, location.href).href),
    new Promise((resolve, reject) => {
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = `${LIBRARY}rnk-map.css`;
      style.onload = resolve;
      style.onerror = () => reject(new Error(`cannot load ${style.href}: is the resource rnk-map started?`));
      document.head.append(style);
    }),
  ]).then(([module]) => module);
  return library;
}

/**
 * Makes a map in the element that gets `box` as its ref, and removes it with the component.
 * `map` is null until the library is loaded. The options count once: use map.setTheme and the others for a change.
 */
export function useRnkMap(options) {
  const box = useRef(null);
  const [map, setMap] = useState(null);

  useEffect(() => {
    let made = null;
    let isGone = false;
    loadLibrary().then(({ createMap }) => {
      if (isGone) return;
      made = createMap(box.current, options);
      setMap(made);
    }, console.error);
    return () => {
      isGone = true;
      made?.destroy();
      setMap(null);
    };
    // The options of the first render make the map.
  }, []);

  return { box, map };
}
