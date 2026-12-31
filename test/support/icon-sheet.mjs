/** A sheet of icons in place of that of the game: in each cell a white square of 32 pixels with a black edge of 8. */
import { crc32, deflateSync } from 'node:zlib';

const SIZE = 1024;

function colourAt(x, y) {
  const away = Math.max(Math.abs((x % 64) - 31.5), Math.abs((y % 64) - 31.5));
  if (away > 24) return [0, 0, 0, 0];
  return away > 16 ? [0, 0, 0, 255] : [255, 255, 255, 255];
}

function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name), data]);
  const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  size.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, sum]);
}

export function iconSheet() {
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 6, 0, 0, 0]);
  head.writeUInt32BE(SIZE, 0);
  head.writeUInt32BE(SIZE, 4);
  // Each row begins with the number of its filter: none.
  const rows = Array.from({ length: SIZE }, (_, y) => [
    0,
    ...Array.from({ length: SIZE }, (_, x) => colourAt(x, y)).flat(),
  ]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.from(rows.flat()))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
