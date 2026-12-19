import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, 'ascii');
  const body = Buffer.concat([tag, Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function renderIconPng(size: number): Buffer {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.4;
  const rMid = size * 0.27;
  const rInner = size * 0.14;
  const stroke = Math.max(2, size * 0.025);
  const pad = size * 0.09;
  const rad = size * 0.18;

  for (let y = 0; y < size; y++) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0xf0;
      let g = 0xf0;
      let b = 0xee;

      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);

      // Rounded frame border
      const fx = Math.max(Math.abs(dx) - (cx - pad - rad), 0);
      const fy = Math.max(Math.abs(dy) - (cy - pad - rad), 0);
      const frameDist = Math.hypot(fx, fy) - rad;
      if (Math.abs(frameDist) <= stroke * 0.7) {
        r = 0x1a;
        g = 0x1a;
        b = 0x1a;
      }

      // Concentric bullseye rings + gold center
      if (d <= rOuter + stroke) {
        if (d <= rInner) {
          r = 0xff;
          g = 0xe0;
          b = 0x66;
        } else if (d <= rMid) {
          r = 0xff;
          g = 0xff;
          b = 0xff;
        } else if (d <= rOuter) {
          r = 0xff;
          g = 0xff;
          b = 0xff;
        }
        if (
          Math.abs(d - rOuter) <= stroke ||
          Math.abs(d - rMid) <= stroke * 0.85 ||
          Math.abs(d - rInner) <= stroke * 0.85
        ) {
          r = 0x1a;
          g = 0x1a;
          b = 0x1a;
        }
      }

      // Crosshair tick lines
      const onHoriz = Math.abs(dy) <= stroke * 0.55 && Math.abs(dx) >= rInner * 1.15 && Math.abs(dx) <= rOuter * 1.15;
      const onVert = Math.abs(dx) <= stroke * 0.55 && Math.abs(dy) >= rInner * 1.15 && Math.abs(dy) <= rOuter * 1.15;
      if (onHoriz || onVert) {
        r = 0x1a;
        g = 0x1a;
        b = 0x1a;
      }

      const idx = row + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', compressed), chunk('IEND', new Uint8Array(0))]);
}

const outDir = resolve(process.cwd(), 'public/icons');
mkdirSync(outDir, { recursive: true });
for (const sz of [192, 512]) {
  const file = resolve(outDir, `icon-${sz}.png`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, renderIconPng(sz));
}
console.log('Generated PWA icons in public/icons/');
