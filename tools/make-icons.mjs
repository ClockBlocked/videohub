#!/usr/bin/env node
/**
 * tools/make-icons.mjs
 * Generates icons/icon-192.png and icons/icon-512.png with no dependencies.
 * Pure Node: raw RGBA pixels, zlib deflate, CRC32, PNG chunks.
 *
 *   node tools/make-icons.mjs
 *
 * The mark: a rounded square with a vertical brand gradient and a white
 * play triangle. The triangle keeps a 12% safe margin so the same file works
 * as a maskable icon.
 */

import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'icons');

const BRAND = [124, 92, 255];
const ACCENT = [34, 211, 238];
const RADIUS = 0.22; // corner radius as a share of the size

const clamp01 = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);
const mix = (a, b, t) => a.map((channel, index) => channel + (b[index] - channel) * t);

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(size, pixels) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  header[10] = 0; // deflate
  header[11] = 0; // adaptive filtering
  header[12] = 0; // no interlace

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: none
    pixels.copy(raw, rowStart + 1, y * stride, y * stride + stride);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function roundedSquareAlpha(x, y, size) {
  const radius = size * RADIUS;
  const cx = Math.min(Math.max(x, radius), size - radius);
  const cy = Math.min(Math.max(y, radius), size - radius);
  const dx = x - cx;
  const dy = y - cy;
  const distance = Math.hypot(dx, dy);
  return clamp01(radius + 0.5 - distance);
}

function triangleAlpha(x, y, size) {
  // Triangle with vertices at 40%, 60% of the width and 31%, 69% of the height.
  const ax = size * 0.4;
  const ay = size * 0.31;
  const bx = size * 0.4;
  const by = size * 0.69;
  const cx = size * 0.7;
  const cy = size * 0.5;

  const edge = (px, py, qx, qy) => ((qx - px) * (y - py) - (qy - py) * (x - px)) / Math.hypot(qx - px, qy - py);
  const d1 = edge(ax, ay, bx, by);
  const d2 = edge(bx, by, cx, cy);
  const d3 = edge(cx, cy, ax, ay);
  const inside = Math.min(d1, d2, d3);
  return clamp01(inside + 0.5);
}

function render(size) {
  const pixels = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const shape = roundedSquareAlpha(x + 0.5, y + 0.5, size);
      const triAlpha = triangleAlpha(x + 0.5, y + 0.5, size) * shape;

      // Vertical gradient: rows repeat, so the PNG stays small and smooth.
      const t = Math.round(clamp01(y / size) * 16) / 16;
      let color = mix(BRAND, ACCENT, t);
      if (triAlpha > 0) color = mix(color, [255, 255, 255], Math.round(triAlpha * 3) / 3);
      color = color.map((channel) => Math.min(255, Math.round(channel / 8) * 8));

      const offset = (y * size + x) * 4;
      pixels[offset] = color[0];
      pixels[offset + 1] = color[1];
      pixels[offset + 2] = color[2];
      pixels[offset + 3] = Math.round(shape * 255);
    }
  }

  return encodePng(size, pixels);
}

mkdirSync(outDir, { recursive: true });
for (const size of [192, 512]) {
  const file = join(outDir, `icon-${size}.png`);
  writeFileSync(file, render(size));
  console.log(`icon-${size}.png ${size}×${size} ${(render(size).length / 1024).toFixed(1)} KB`);
}
console.log('icons done');
