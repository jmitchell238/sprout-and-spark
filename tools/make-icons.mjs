// Placeholder icons: a cream tile with a green sprout circle and an orange spark circle. No dependencies.
// Run: npm run make:icons. Replace with painted art later (see the art pipeline bead).
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, safe) {
  const bg = [0xff, 0xf3, 0xd6];
  const circles = [
    { x: 0.37, y: 0.55, r: 0.2, c: [0x66, 0xbb, 0x6a] },
    { x: 0.63, y: 0.45, r: 0.2, c: [0xff, 0x70, 0x43] },
  ];
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let px = bg;
      const u = (x / size - 0.5) / safe + 0.5;
      const v = (y / size - 0.5) / safe + 0.5;
      for (const ci of circles) if ((u - ci.x) ** 2 + (v - ci.y) ** 2 < ci.r ** 2) px = ci.c;
      raw.set(px, y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8;
  head[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, 1));
writeFileSync('public/icons/icon-512.png', png(512, 1));
writeFileSync('public/icons/maskable-512.png', png(512, 0.7));
writeFileSync('public/icons/apple-touch-icon-180.png', png(180, 1));
