import { useEffect, useState } from 'react';
import { useRnkMap } from './useRnkMap.js';

const GARAGES = [
  { id: 'legion', name: 'Legion Square', x: 215, y: -810 },
  { id: 'airport', name: 'Airport', x: -1037, y: -2738 },
  { id: 'sandy', name: 'Sandy Shores', x: 1737, y: 3710 },
  { id: 'paleto', name: 'Paleto Bay', x: 105, y: 6613 },
];
const PLAYER = { x: -268, y: -957, z: 31, heading: 205 };

// ?theme=light&language=ru
const query = new URLSearchParams(location.search);

export function App() {
  const [isOpen, setOpen] = useState(true);
  const [theme, setTheme] = useState(query.get('theme') ?? 'dark');

  return (
    <div className={`app ${theme}`}>
      <header>
        <h1>Garages</h1>
        <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>Light or dark</button>
        <button onClick={() => setOpen(!isOpen)}>{isOpen ? 'Close the map' : 'Open the map'}</button>
      </header>
      {isOpen && <GarageMap theme={theme} />}
    </div>
  );
}

function GarageMap({ theme }) {
  const [chosen, setChosen] = useState(null);
  const [route, setRoute] = useState(null);
  const { box, map } = useRnkMap({ theme, language: query.get('language') ?? 'en', center: PLAYER, zoom: 4 });

  useEffect(() => map?.setTheme(theme), [map, theme]);

  useEffect(() => {
    if (map === null) return;
    map.setPlayer(PLAYER);
    for (const { id, name, x, y } of GARAGES) map.setMarker(id, { x, y, label: name });
    return map.onMarkerClick(setChosen);
  }, [map]);

  // Another garage can be chosen before the route to the last one is there.
  useEffect(() => {
    if (map === null || chosen === null) return;
    let isOld = false;
    const garage = GARAGES.find(({ id }) => id === chosen);
    map.findRoute(PLAYER, garage).then((found) => {
      if (isOld) return;
      setRoute(found);
      map.setRoute(found);
      map.fitBounds(found?.points ?? [garage]);
    });
    return () => {
      isOld = true;
    };
  }, [map, chosen]);

  return (
    <main>
      <nav>
        {GARAGES.map(({ id, name }) => (
          <button key={id} aria-pressed={id === chosen} onClick={() => setChosen(id)}>
            {name}
          </button>
        ))}
        {route !== null && <p>{(route.distance / 1000).toFixed(1)} km by road</p>}
      </nav>
      <div ref={box} className="map" />
    </main>
  );
}
