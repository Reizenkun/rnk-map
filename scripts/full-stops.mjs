/** A shortened word in a street name gets its full stop: "Strawberry Ave.", "Mt. Haan Rd.". The game writes none. */
const SHORTENED = /\b(Ave|Blvd|Ct|Dr|Est|Fwy|Hwy|Ln|Mt|Pkwy|Pl|Rd|St)\b(?!\.)/g;
/** The place of the length of the names in the head of `roads.bin`, and the length of the head: see docs/data-files.md. */
const NAMES_LENGTH_AT = 16;
const HEAD_BYTES = 20;

export const withFullStops = (name) => name.replace(SHORTENED, '$1.');

/** The names of streets as `[English, Russian]`. */
const streetsWithFullStops = (streets) => streets.map(([english, ...others]) => [withFullStops(english), ...others]);

export function labelsWithFullStops(labels) {
  return { ...labels, streets: streetsWithFullStops(labels.streets) };
}

export function roadsWithFullStops(bytes) {
  const namesEnd = HEAD_BYTES + bytes.readUInt32LE(NAMES_LENGTH_AT);
  const names = JSON.parse(bytes.toString('utf8', HEAD_BYTES, namesEnd));
  const head = Buffer.from(bytes.subarray(0, HEAD_BYTES));
  const block = Buffer.from(JSON.stringify(streetsWithFullStops(names)));
  head.writeUInt32LE(block.length, NAMES_LENGTH_AT);
  return Buffer.concat([head, block, bytes.subarray(namesEnd)]);
}
