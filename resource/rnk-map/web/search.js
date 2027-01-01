// The field that finds a postal code or a type of places. What fits stands in the list, and Enter takes the first row of it.

/** `choose` gets the code that the player takes, and `null` when the field is empty again. */
export function createSearch(panel, choose) {
  const ids = ['side', 'search', 'code', 'empty', 'fold', 'places', 'codes', 'nothing'];
  const [side, form, field, empty, fold, places, list, nothing] = ids.map((id) => document.getElementById(id));
  let map = null;
  let texts = {};
  let hasCodes = false;

  /** Without the file of the codes the field still finds the places. */
  const codesFor = async (text) => (text === '' || !hasCodes ? [] : map.searchPostals(text).catch(() => []));

  function take(postal) {
    field.value = postal.code;
    // The list is there only while the field or a row has the focus, when the player has not opened it.
    document.activeElement.blur();
    void show();
    choose(postal);
  }

  function rowOf(postal) {
    const row = document.getElementById('code-row').content.firstElementChild.cloneNode(true);
    row.querySelector('.name').textContent = postal.code;
    row.querySelector('.note').textContent = postal.street;
    row.addEventListener('click', () => take(postal));
    return row;
  }

  /** A list that closes keeps its rows until it has gone. Only then it has a transition of `visibility`. */
  async function waitForClosing() {
    const closing = places.getAnimations().find(({ transitionProperty }) => transitionProperty === 'visibility');
    await closing?.finished.catch(() => {});
  }

  async function show() {
    const [shownMap, typed] = [map, field.value];
    // The player typed on, or the map was closed.
    const isOld = () => map !== shownMap || field.value !== typed;
    const codes = await codesFor(typed.trim());
    if (isOld()) return;
    side.toggleAttribute('data-search', typed.trim() !== '');
    empty.hidden = typed === '';
    await waitForClosing();
    if (isOld()) return;
    list.replaceChildren(...codes.map(rowOf));
    panel.search(typed.trim());
  }

  function clear() {
    field.value = '';
    void show();
    choose(null);
  }

  field.addEventListener('input', () => {
    void show();
    if (field.value === '') choose(null);
  });
  field.addEventListener('focus', () => field.select());
  empty.addEventListener('click', () => {
    clear();
    field.focus();
  });
  // The button of the list brings the categories back.
  fold.addEventListener('click', clear);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const [shownMap, text] = [map, field.value.trim()];
    const [first] = await codesFor(text);
    if (map !== shownMap || text === '') return;
    if (first !== undefined) take(first);
    else panel.goToFirst(text);
  });

  return {
    /** Finds the places of this map, and with `hasPostals` also its codes. */
    use(nextMap, nextTexts, hasPostals) {
      map = nextMap;
      texts = nextTexts;
      hasCodes = hasPostals;
      field.value = '';
      empty.title = texts.empty;
      void show();
    },
    /** The list can have got its first places or lost the last ones: says what there is to find. */
    rename() {
      const hasPlaces = panel.hasPlaces();
      form.hidden = !hasCodes && !hasPlaces;
      field.placeholder = !hasCodes ? texts.findPlace : hasPlaces ? texts.find : texts.findPostal;
      nothing.textContent = hasPlaces ? texts.nothing : texts.noPostal;
    },
    /** Empties the field when the player is in it or in the list. Answers whether there was something to empty. */
    clear() {
      if (field.value === '' || !side.contains(document.activeElement)) return false;
      clear();
      field.focus();
      return true;
    },
  };
}
