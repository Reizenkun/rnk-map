import { createMap } from 'https://cfx-nui-rnk-map/web/rnk-map.js';

const navigator = document.getElementById('navigator');
const turn = document.getElementById('turn');

let map = null;
let waypoint = false;

const actions = {
  show() {
    navigator.hidden = false;
    map = createMap(document.getElementById('map'), { zoom: 5.5, postals: 'always' });
    map.setFollow(true);
    map.onProgress(({ nextTurn, arrived }) => {
      const metres = Math.round(nextTurn.distance / 10) * 10;
      const text = metres === 0 ? nextTurn.instruction : `${metres} m: ${nextTurn.instruction}`;
      turn.textContent = arrived ? '' : text;
    });
  },

  // Without the map its video memory is free again.
  hide() {
    navigator.hidden = true;
    map?.destroy();
    map = null;
    waypoint = false;
    turn.textContent = '';
  },

  position({ player, waypoint: place }) {
    if (map === null) return;
    map.setPlayer(player);
    if (place.x === waypoint.x && place.y === waypoint.y) return;
    waypoint = place;
    turn.textContent = '';
    map.setMarker('waypoint', place || null);
    map.navigateTo(place || null);
  },
};

window.addEventListener('message', ({ data }) => actions[data.action]?.(data));
