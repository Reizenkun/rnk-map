// Draws the icon of a blip: the picture from the sheet of the game, white with a black edge, times the colour of the blip.
import { CELL_SIZES, COLOURS, LAYERS, OTHER_CELLS, RUNS, SHEETS } from './blip-tables.js';

const SIZE_PX = 64;

/** A number of the game or a text of CSS, as CSS. */
export function colourOf(colour = 0) {
  if (typeof colour !== 'number') return colour;
  return COLOURS[colour] ?? `#${(colour >>> 0).toString(16).padStart(8, '0')}`;
}

/** Whether rnk-map.js takes a colour of CSS for white. */
function isWhite(colour) {
  const context = createCanvas().getContext('2d');
  context.fillStyle = colour;
  context.fillRect(0, 0, 1, 1);
  return context
    .getImageData(0, 0, 1, 1)
    .data.slice(0, 3)
    .every((part) => part > 215);
}

function rectangleOf(cell) {
  const sheet = Math.floor(cell / 256);
  const [width, height] = CELL_SIZES[sheet];
  return [sheet, (cell % 16) * width, Math.floor((cell % 256) / 16) * height, width, height];
}

/** The parts of the sheets that make the picture of a sprite: none for a sprite that the game draws in another way. */
export function partsOf(sprite) {
  if (sprite in LAYERS) return LAYERS[sprite].map(rectangleOf);
  if (sprite in OTHER_CELLS) return [OTHER_CELLS[sprite]];
  for (let i = 0; i < RUNS.length; i += 3) {
    const step = sprite - RUNS[i];
    if (step >= 0 && step < RUNS[i + 2]) return [rectangleOf(RUNS[i + 1] + step)];
  }
  return [];
}

function createCanvas() {
  const canvas = document.createElement('canvas');
  canvas.className = 'icon';
  canvas.width = SIZE_PX;
  canvas.height = SIZE_PX;
  return canvas;
}

function dotOf(colour) {
  const canvas = createCanvas();
  const context = canvas.getContext('2d');
  context.arc(SIZE_PX / 2, SIZE_PX / 2, SIZE_PX * 0.275, 0, 2 * Math.PI);
  context.fillStyle = colour;
  context.lineWidth = SIZE_PX * 0.09;
  context.stroke();
  context.fill();
  return canvas;
}

const sheets = new Map();
/** Fails when the game does not give the sheet. The next call tries again. */
function sheetOf(name) {
  if (!sheets.has(name)) {
    const image = new Image();
    image.src = `https://nui-img/minimap/${name}`;
    sheets.set(
      name,
      image.decode().then(() => image),
    );
    sheets.get(name).catch(() => sheets.delete(name));
  }
  return sheets.get(name);
}

async function paint(parts, colour) {
  const images = await Promise.all(parts.map(([sheet]) => sheetOf(SHEETS[sheet])));
  const white = createCanvas();
  parts.forEach(([, ...part], i) => white.getContext('2d').drawImage(images[i], ...part, 0, 0, SIZE_PX, SIZE_PX));
  const canvas = createCanvas();
  const context = canvas.getContext('2d');
  context.drawImage(white, 0, 0);
  context.globalCompositeOperation = 'multiply';
  context.fillStyle = colour;
  context.fillRect(0, 0, SIZE_PX, SIZE_PX);
  // The colour fills the square, so what the picture leaves open goes again.
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(white, 0, 0);
  return canvas;
}

/** The painted pictures by sprite and colour. */
const pictures = new Map();
function paintedIcon(sprite, colour) {
  const key = `${sprite} ${colour}`;
  if (!pictures.has(key)) {
    const parts = partsOf(sprite);
    // Without a picture the blip is a dot. The next one tries again.
    const picture = parts.length === 0 ? Promise.resolve(dotOf(colour)) : paint(parts, colour);
    pictures.set(
      key,
      picture.catch(() => {
        pictures.delete(key);
        return dotOf(colour);
      }),
    );
  }
  return pictures.get(key);
}

/** The picture comes into it as soon as the sheet is there. */
function createIcon(sprite, colour) {
  const canvas = createCanvas();
  void paintedIcon(sprite, colour).then((picture) => canvas.getContext('2d').drawImage(picture, 0, 0));
  return canvas;
}

/** A patch in the colour of a zone. Nobody sees white on a light ground, so the theme gives the colour in its place. */
function createPatch(color) {
  const patch = document.createElement('span');
  patch.className = 'patch';
  if (color === undefined) return patch;
  const colour = colourOf(color);
  patch.style.color = isWhite(colour) ? 'var(--white-zone)' : colour;
  return patch;
}

/** The picture of a place: the icon of the blip, that of another resource, or a patch for a zone. `undefined`: it has none. */
export function pictureOf({ icon, sprite, color, zone }) {
  if (zone !== undefined) return createPatch(color);
  if (icon === undefined) return sprite === undefined ? undefined : createIcon(sprite, colourOf(color));
  const image = new Image();
  image.className = 'icon';
  image.src = icon;
  return image;
}
