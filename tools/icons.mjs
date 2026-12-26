// Generates project-specific minimalist BP Log icons (calm teal-sage with anti-aliased pulse waveform).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function mix(a, b, t) {
  return Math.round(a + (b - a) * t);
}

const BG = [0x2b, 0x5b, 0x52];      // #2b5b52 calm medical teal-sage
const BG_TOP = [0x35, 0x6c, 0x61];  // subtle top tonal warmth
const FG = [0xfa, 0xf8, 0xf3];      // #faf8f3 warm paper white
const RING = [0x58, 0x8d, 0x82];    // subtle soft inner ring

// Normalized pulse waveform polyline inside [0, 1] x [0, 1]
const WAVE = [
  [0.14, 0.52],
  [0.30, 0.52],
  [0.37, 0.42],
  [0.43, 0.60],
  [0.50, 0.25],
  [0.57, 0.75],
  [0.64, 0.46],
  [0.70, 0.52],
  [0.86, 0.52]
];

mkdirSync('icons', { recursive: true });
for (const size of [180, 192, 512]) {
  const data = Buffer.alloc((size * 3 + 1) * size);
  const strokeHalf = size * 0.032;
  const ringR = size * 0.405;
  const ringHalf = size * 0.011;
  const aa = 1.2;

  for (let y = 0; y < size; y++) {
    const rowOff = y * (size * 3 + 1);
    data[rowOff] = 0;
    const ny = (y + 0.5) / size;
    const grad = clamp01(1 - ny * 0.9);
    const br = mix(BG[0], BG_TOP[0], grad * 0.65);
    const bg = mix(BG[1], BG_TOP[1], grad * 0.65);
    const bb = mix(BG[2], BG_TOP[2], grad * 0.65);

    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;

      // Subtle circular framing line
      const distCenter = Math.hypot(px - size / 2, py - size / 2);
      const ringDist = Math.abs(distCenter - ringR);
      const ringAlpha = clamp01(1 - (ringDist - ringHalf) / aa) * 0.45;

      // Pulse waveform stroke
      let waveDist = Infinity;
      for (let i = 0; i < WAVE.length - 1; i++) {
        const d = distToSegment(
          px, py,
          WAVE[i][0] * size, WAVE[i][1] * size,
          WAVE[i + 1][0] * size, WAVE[i + 1][1] * size
        );
        if (d < waveDist) waveDist = d;
      }
      const waveAlpha = clamp01(1 - (waveDist - strokeHalf) / aa);

      let r = mix(br, RING[0], ringAlpha);
      let g = mix(bg, RING[1], ringAlpha);
      let b = mix(bb, RING[2], ringAlpha);
      r = mix(r, FG[0], waveAlpha);
      g = mix(g, FG[1], waveAlpha);
      b = mix(b, FG[2], waveAlpha);

      const off = rowOff + 1 + x * 3;
      data[off] = r;
      data[off + 1] = g;
      data[off + 2] = b;
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync(`icons/app-${size}.png`, png);
}
console.log('Generated custom BP Log icons (180, 192, 512).');
