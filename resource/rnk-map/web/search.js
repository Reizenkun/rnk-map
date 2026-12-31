// The field that finds a postal code. What the player types gives up to five codes, and Enter takes the first one.
const MOST_CODES = 5;

/** The rows `["1000", x, y]` of the file, read with the first search. */
let file = null;
function readCodes() {
  file ??= fetch(new URL('data/postals.json', import.meta.url)).then((answer) => answer.json());
  return file;
}

/** `choose` gets the code that the player takes, and `null` when the field is empty again. */
export function createSearch(choose) {
  const [form, field, list] = ['search', 'code', 'codes'].map((id) => document.getElementById(id));
  let map = null;
  let texts = {};

  async function find() {
    const text = field.value.trim();
    if (text === '') return [];
    const rows = (await readCodes()).filter(([code]) => code.startsWith(text)).slice(0, MOST_CODES);
    return Promise.all(rows.map(([code]) => map.findPostal(code)));
  }

  function take(postal) {
    field.value = postal.code;
    // The list is there only while the field or a row of it has the focus.
    document.activeElement.blur();
    choose(postal);
  }

  function rowOf(postal) {
    const row = document.createElement('button');
    const code = document.createElement('strong');
    row.type = 'button';
    code.textContent = postal.code;
    row.append(code, postal.street);
    row.addEventListener('click', () => take(postal));
    return row;
  }

  async function show() {
    const [shownMap, text] = [map, field.value];
    const found = await find();
    // The player typed on, or the map was closed.
    if (map !== shownMap || field.value !== text) return;
    list.replaceChildren(...(text.trim() !== '' && found.length === 0 ? [texts.noPostal] : found.map(rowOf)));
    if (text === '') choose(null);
  }

  field.addEventListener('input', show);
  field.addEventListener('focus', () => field.select());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const shownMap = map;
    const [first] = await find();
    if (first !== undefined && map === shownMap) take(first);
  });

  return {
    /** Finds the codes of this map. With `null` the field is hidden. */
    use(nextMap, nextTexts) {
      map = nextMap;
      texts = nextTexts;
      form.hidden = map === null;
      field.value = '';
      field.placeholder = texts.search;
      list.replaceChildren();
    },
    /** Empties the field when the player is in it. Answers whether there was something to empty. */
    clear() {
      if (field.value === '' || !form.contains(document.activeElement)) return false;
      field.value = '';
      field.focus();
      void show();
      return true;
    },
  };
}
