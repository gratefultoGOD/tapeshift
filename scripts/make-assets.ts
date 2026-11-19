/**
 * Creates public/samples/tiny-cassette.png: an original 48x30 pixel-art cassette drawn in code,
 * so the demo image has no third-party licensing. Run once: `npx tsx scripts/make-assets.ts`.
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { crc32 } from '../src/codec/crc32';

const W = 48;
const H = 30;
const palette: Record<string, [number, number, number]> = {
  '.': [12, 10, 9], // background
  b: [41, 37, 36], // body
  e: [87, 83, 78], // edge
  l: [254, 243, 199], // label
  a: [251, 191, 36], // amber stripe
  w: [28, 25, 23], // window
  r: [231, 229, 228], // reel hub
  t: [120, 53, 15], // tape
};

const px: string[][] = Array.from({ length: H }, () => Array.from({ length: W }, () => '.'));
const rect = (x0: number, y0: number, x1: number, y1: number, c: string) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (px[y] && px[y]![x] !== undefined) px[y]![x] = c;
};
const disc = (cx: number, cy: number, r: number, c: string) => {
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.5) rect(x, y, x, y, c);
};

rect(1, 2, 46, 27, 'e');
rect(2, 3, 45, 26, 'b');
rect(5, 5, 42, 19, 'l');
rect(5, 5, 42, 7, 'a');
rect(12, 11, 35, 17, 'w');
disc(17, 14, 4, 't');
disc(30, 14, 3, 't');
disc(17, 14, 2, 'r');
disc(30, 14, 2, 'r');
rect(17, 14, 17, 14, 'w');
rect(30, 14, 30, 14, 'w');
rect(14, 22, 33, 26, 'e');
for (const x of [17, 22, 26, 31]) rect(x, 24, x, 24, 'w');

const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  for (let x = 0; x < W; x++) {
    const [r, g, b] = palette[px[y]![x]!]!;
    const o = y * (1 + W * 3) + 1 + x * 3;
    raw[o] = r;
    raw[o + 1] = g;
    raw[o + 2] = b;
  }
}

const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(new Uint8Array(td)));
  return Buffer.concat([len, td, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // RGB
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync('public/samples/tiny-cassette.png', png);
console.log(`wrote public/samples/tiny-cassette.png (${png.length} bytes)`);
