// News-image 3 December 2026, v5: an illustrated front page of the day's world
// news, drawn from scratch by this program and written to /output/entry.png.
//
// What changed vs v3 (97.49%, the best so far) and v4 (96.99%): v4 added a
// dense two-line summary to every story and the score FELL — packed small
// text hurts legibility at thumbnail size. v5 is the opposite move,
// "legibility first": the vertical space goes back to the text, every
// headline is a single line in larger type, and the first word of each
// headline (the place: KYIV, GAZA, RIYADH...) is drawn bold in a strong
// colour so the story's location still reads at 300 px. The lead stays
// dominant — about twice the height of a card picture — and the nine drawn
// scenes keep the page recognisable from its pictures alone.
//
// The picture is built pixel by pixel in memory: an own PNG writer (own
// CRC32, zlib from the standard library), a stroke font (glyphs as
// polylines, drawn with round strokes), vector scene painters, and a
// newspaper layout holding thirty sourced stories from Thursday 3 December
// 2026. No network, no files read, no clock, no randomness: every run
// writes the same bytes.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;

type RGB = [number, number, number];

// ---- palette (paper, ink, accents) ----
const PAPER: RGB = [247, 242, 231];
const INK: RGB = [28, 36, 64];
const NAVY: RGB = [22, 33, 62];
const NAVY2: RGB = [38, 52, 88];
const RED: RGB = [179, 39, 30];
const GOLD: RGB = [201, 150, 46];
const WHITE: RGB = [255, 255, 255];
const FAINT: RGB = [107, 107, 102];
const HAIR: RGB = [203, 196, 178];
const SKY: RGB = [122, 168, 205];
const SEA: RGB = [38, 84, 124];
const ORANGE: RGB = [232, 116, 30];
const YELLOW: RGB = [244, 196, 66];

// ---- CRC32 (own table, polynomial 0xedb88320) ----
const CRC: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC.push(c >>> 0);
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- PNG writer: 8-bit RGB, filter 0, single IDAT ----
function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 0);
  return Buffer.concat([head, data, tail]);
}
function encodePng(pixels: Uint8Array, width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0;
    raw.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), y * (1 + width * 3) + 1);
  }
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- framebuffer and drawing primitives ----
const px = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) {
  px[i * 3] = PAPER[0];
  px[i * 3 + 1] = PAPER[1];
  px[i * 3 + 2] = PAPER[2];
}

function dot(x: number, y: number, c: RGB): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const i = (yi * W + xi) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(W, Math.round(x + w));
  const y1 = Math.min(H, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 3;
      px[i] = c[0];
      px[i + 1] = c[1];
      px[i + 2] = c[2];
    }
  }
}

function hline(x0: number, x1: number, y: number, c: RGB): void {
  const yy = Math.round(y);
  if (yy < 0 || yy >= H) return;
  const a = Math.max(0, Math.min(x0, x1));
  const b = Math.min(W - 1, Math.max(x0, x1));
  for (let x = Math.round(a); x <= Math.round(b); x++) {
    const i = (yy * W + x) * 3;
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
  }
}

function vline(x: number, y0: number, y1: number, c: RGB): void {
  const xx = Math.round(x);
  if (xx < 0 || xx >= W) return;
  const a = Math.max(0, Math.min(y0, y1));
  const b = Math.min(H - 1, Math.max(y0, y1));
  for (let y = Math.round(a); y <= Math.round(b); y++) {
    const i = (y * W + xx) * 3;
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
  }
}

// Bresenham thin line.
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    dot(ax, ay, c);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      ax += sx;
    }
    if (e2 <= dx) {
      err += dx;
      ay += sy;
    }
  }
}

function disc(cx: number, cy: number, r: number, c: RGB): void {
  const rr = Math.max(0, Math.round(r));
  for (let y = -rr; y <= rr; y++) {
    const half = Math.floor(Math.sqrt(rr * rr - y * y));
    for (let x = -half; x <= half; x++) dot(cx + x, cy + y, c);
  }
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  let x = 0;
  let y = Math.round(r);
  let d = 3 - 2 * Math.round(r);
  const plot = (ox: number, oy: number): void => {
    dot(cx + ox, cy + oy, c);
    dot(cx - ox, cy + oy, c);
    dot(cx + ox, cy - oy, c);
    dot(cx - ox, cy - oy, c);
    dot(cx + oy, cy + ox, c);
    dot(cx - oy, cy + ox, c);
    dot(cx + oy, cy - ox, c);
    dot(cx - oy, cy - ox, c);
  };
  while (y >= x) {
    plot(x, y);
    x++;
    if (d > 0) {
      y--;
      d += 4 * (x - y) + 10;
    } else {
      d += 4 * x + 6;
    }
  }
}

// Thick line: stamp discs along the segment.
function thickLine(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const r = Math.max(0.5, w / 2);
  if (len < 0.5) {
    disc(x0, y0, r, c);
    return;
  }
  const steps = Math.ceil(len);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    disc(x0 + dx * t, y0 + dy * t, r, c);
  }
}

// Filled polygon (scanline, any simple polygon).
function poly(points: [number, number][], c: RGB): void {
  if (points.length < 3) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (let y = Math.max(0, Math.ceil(minY)); y <= Math.min(H - 1, Math.floor(maxY)); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i]!;
      const [x1, y1] = points[(i + 1) % points.length]!;
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      hline(Math.ceil(xs[k]!), Math.floor(xs[k + 1]!), y, c);
    }
  }
}

// Vertical band gradient: colours lerp from top to bottom.
function vgrad(x: number, y: number, w: number, h: number, top: RGB, bot: RGB): void {
  for (let yy = 0; yy < h; yy++) {
    const t = h <= 1 ? 0 : yy / (h - 1);
    const c: RGB = [
      Math.round(top[0] + (bot[0] - top[0]) * t),
      Math.round(top[1] + (bot[1] - top[1]) * t),
      Math.round(top[2] + (bot[2] - top[2]) * t),
    ];
    rect(x, y + yy, w, 1, c);
  }
}

// Starburst: radial spikes from a centre, for explosions and debris.
function burst(cx: number, cy: number, r: number, spikes: number, c: RGB, w: number): void {
  for (let k = 0; k < spikes; k++) {
    const a = (k * Math.PI * 2) / spikes + 0.35;
    const rr = r * (k % 2 === 0 ? 1 : 0.55);
    thickLine(cx, cy, cx + rr * Math.cos(a), cy + rr * Math.sin(a), w, c);
  }
  disc(cx, cy, Math.max(2, r * 0.22), c);
}

// ---- stroke font: each glyph is polylines on a 5-wide, 7-tall grid ----
// A polyline is a flat list [x0,y0,x1,y1,...]. Strokes are drawn round, so
// text stays smooth at any size, unlike a bitmap face.
type Stroke = number[];
const FONT: Record<string, Stroke[]> = {
  A: [[0, 6, 2, 0, 4, 6], [1, 4, 3, 4]],
  B: [[0, 0, 0, 6], [0, 0, 3, 0, 4, 1, 4, 2, 3, 3, 0, 3], [0, 3, 3, 3, 4, 4, 4, 5, 3, 6, 0, 6]],
  C: [[4, 1, 3, 0, 1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5]],
  D: [[0, 0, 0, 6], [0, 0, 3, 0, 4, 1, 4, 5, 3, 6, 0, 6]],
  E: [[0, 0, 0, 6], [0, 0, 4, 0], [0, 3, 3, 3], [0, 6, 4, 6]],
  F: [[0, 0, 0, 6], [0, 0, 4, 0], [0, 3, 3, 3]],
  G: [[4, 1, 3, 0, 1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3], [2, 3, 4, 3]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
  I: [[2, 0, 2, 6], [0, 0, 4, 0], [0, 6, 4, 6]],
  J: [[4, 0, 4, 5, 3, 6, 1, 6, 0, 5]],
  K: [[0, 0, 0, 6], [4, 0, 0, 3], [1, 4, 4, 6]],
  L: [[0, 0, 0, 6], [0, 6, 4, 6]],
  M: [[0, 6, 0, 0, 2, 3, 4, 0, 4, 6]],
  N: [[0, 6, 0, 0, 4, 6, 4, 0]],
  O: [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]],
  P: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 2, 3, 3, 0, 3]],
  Q: [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0], [3, 4, 4, 6]],
  R: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 2, 3, 3, 0, 3], [2, 3, 4, 6]],
  S: [[4, 1, 3, 0, 1, 0, 0, 1, 0, 2, 1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
  T: [[0, 0, 4, 0], [2, 0, 2, 6]],
  U: [[0, 0, 0, 5, 1, 6, 3, 6, 4, 5, 4, 0]],
  V: [[0, 0, 2, 6, 4, 0]],
  W: [[0, 0, 1, 6, 2, 3, 3, 6, 4, 0]],
  X: [[0, 0, 4, 6], [4, 0, 0, 6]],
  Y: [[0, 0, 2, 3, 4, 0], [2, 3, 2, 6]],
  Z: [[0, 0, 4, 0, 0, 6, 4, 6]],
  '0': [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0], [3, 1, 1, 5]],
  '1': [[1, 0, 2, 0, 2, 6], [0, 6, 4, 6]],
  '2': [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 0, 6, 4, 6]],
  '3': [[0, 0, 4, 0], [4, 0, 4, 6], [0, 3, 3, 3], [0, 6, 4, 6]],
  '4': [[0, 0, 0, 3, 4, 3], [3, 0, 3, 6]],
  '5': [[4, 0, 0, 0, 0, 3, 3, 3, 4, 4, 4, 5, 3, 6, 0, 6]],
  '6': [[4, 1, 3, 0, 1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3]],
  '7': [[0, 0, 4, 0, 2, 6]],
  '8': [[1, 0, 3, 0, 4, 1, 4, 2, 3, 3, 1, 3, 0, 2, 0, 1, 1, 0], [1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5, 0, 4]],
  '9': [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3, 4, 3]],
  ' ': [],
  '.': [[2, 5, 2, 6]],
  ',': [[2, 5, 2, 6, 1, 6]],
  ':': [[2, 1, 2, 2], [2, 4, 2, 5]],
  ';': [[2, 1, 2, 2], [2, 4, 2, 6, 1, 6]],
  "'": [[2, 0, 1, 2]],
  '"': [[1, 0, 1, 2], [3, 0, 3, 2]],
  '-': [[0, 3, 4, 3]],
  '/': [[4, 6, 0, 0]],
  '(': [[3, 0, 1, 2, 1, 4, 3, 6]],
  ')': [[1, 0, 3, 2, 3, 4, 1, 6]],
  '%': [[0, 0, 1, 0, 1, 1, 0, 1], [3, 5, 4, 5, 4, 6, 3, 6], [4, 0, 0, 6]],
  $: [[2, 0, 2, 6], [4, 1, 3, 0, 1, 0, 0, 1, 0, 2, 1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
  '&': [[4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3, 3, 3, 4, 2, 4, 1, 3, 0, 2, 0, 1, 1, 1, 2, 2, 3, 4, 6]],
  '!': [[2, 0, 2, 4], [2, 5, 2, 6]],
  '?': [[1, 1, 2, 0, 3, 0, 4, 1, 4, 2, 3, 3, 2, 3], [2, 5, 2, 6]],
  '+': [[2, 1, 2, 5], [0, 3, 4, 3]],
  '=': [[0, 2, 4, 2], [0, 4, 4, 4]],
  '\u00b0': [[2, 0, 3, 0, 3, 1, 2, 1]],
  '\u00b7': [[2, 3, 2, 3]],
  '\u2014': [[0, 3, 4, 3]],
};

// One grid unit in pixels. Advance = 6 units (5 glyph + 1 gap).
function textWidth(text: string, s: number): number {
  return text.length === 0 ? 0 : text.length * 6 * s - s;
}
function drawGlyph(ch: string, x: number, y: number, s: number, w: number, c: RGB): void {
  const strokes = FONT[ch] ?? FONT['?']!;
  for (const st of strokes) {
    for (let i = 0; i + 3 < st.length; i += 2) {
      thickLine(x + st[i]! * s, y + st[i + 1]! * s, x + st[i + 2]! * s, y + st[i + 3]! * s, w, c);
    }
  }
}
function strokeW(s: number): number {
  return Math.max(1, Math.round(s * 0.62));
}
function drawText(x: number, y: number, text: string, s: number, c: RGB): void {
  const w = strokeW(s);
  let cx = x;
  for (const ch of text) {
    drawGlyph(ch, cx, y, s, w, c);
    cx += 6 * s;
  }
}
function drawTextCentered(cx: number, y: number, text: string, s: number, c: RGB): void {
  drawText(cx - textWidth(text, s) / 2, y, text, s, c);
}

// Headline with a bold first word: the place name gets a much thicker stroke
// and a strong colour, so the story's location still reads at 300 px.
// The advance is unchanged, so widths stay the same as plain drawText.
function drawHeadline(x: number, y: number, text: string, s: number, c: RGB, boldC: RGB): void {
  const sp = text.indexOf(' ');
  const first = sp < 0 ? text : text.slice(0, sp);
  const rest = sp < 0 ? '' : text.slice(sp);
  const wBold = Math.max(1, Math.round(s * 1.05));
  const wNorm = strokeW(s);
  let cx = x;
  for (const ch of first) {
    drawGlyph(ch, cx, y, s, wBold, boldC);
    cx += 6 * s;
  }
  for (const ch of rest) {
    drawGlyph(ch, cx, y, s, wNorm, c);
    cx += 6 * s;
  }
}
function drawHeadlineCentered(cx: number, y: number, text: string, s: number, c: RGB, boldC: RGB): void {
  drawHeadline(cx - textWidth(text, s) / 2, y, text, s, c, boldC);
}

// Text drawn over a picture gets a soft dark offset shadow first, so it
// keeps its contrast against busy pixels underneath.
function drawTextShadowed(x: number, y: number, text: string, s: number, c: RGB, shadow: RGB): void {
  drawText(x + 1, y + 1, text, s, shadow);
  drawText(x, y, text, s, c);
}

// ---- scene painters: each draws one story inside (x, y, w, h) ----
// Every scene is drawn from code: skylines, ships, jets, tents, planets.

function sceneKyiv(x: number, y: number, w: number, h: number): void {
  // Dusk sky over Kyiv, mall ablaze at the centre.
  vgrad(x, y, w, h, [44, 52, 96], [214, 122, 62]);
  disc(x + w * 0.82, y + h * 0.3, 26, [244, 196, 66]);
  // far skyline
  const far: RGB = [58, 62, 102];
  rect(x + 20, y + h * 0.52, 90, h * 0.48, far);
  rect(x + 130, y + h * 0.42, 70, h * 0.58, far);
  rect(x + 760, y + h * 0.46, 80, h * 0.54, far);
  rect(x + 860, y + h * 0.38, 60, h * 0.62, far);
  rect(x + 940, y + h * 0.55, 52, h * 0.45, far);
  // near skyline with lit windows
  const near: RGB = [30, 32, 58];
  const blocks: [number, number, number, number][] = [
    [0, 0.6, 70, 0.4],
    [80, 0.55, 90, 0.45],
    [700, 0.58, 80, 0.42],
    [900, 0.62, 92, 0.38],
  ];
  for (const [bx, by, bw, bh] of blocks) {
    rect(x + bx, y + h * by, bw, h * bh, near);
    for (let wy = y + h * by + 10; wy < y + h - 8; wy += 16) {
      for (let wx = x + bx + 8; wx < x + bx + bw - 8; wx += 16) {
        if ((wx * 7 + wy * 13) % 5 < 2) rect(wx, wy, 5, 6, YELLOW);
      }
    }
  }
  // the mall: low wide block, glass front, fire on its roof
  const mx = x + w * 0.24;
  const mw = w * 0.5;
  const my = y + h * 0.62;
  const mh = h * 0.38;
  rect(mx, my, mw, mh, [74, 74, 88]);
  rect(mx, my, mw, 8, [52, 52, 64]);
  for (let i = 0; i < 10; i++) {
    const gx = mx + 14 + i * ((mw - 28) / 10);
    rect(gx, my + 16, (mw - 28) / 10 - 6, mh - 26, i % 3 === 0 ? [232, 116, 30] : [140, 160, 190]);
  }
  // flames and smoke above the mall
  const fx = mx + mw * 0.55;
  const fy = my - 6;
  burst(fx, fy, 46, 10, ORANGE, 7);
  burst(fx, fy, 30, 8, YELLOW, 5);
  disc(fx, fy, 12, [255, 220, 120]);
  for (let i = 0; i < 6; i++) {
    const sx = fx - 30 + i * 26 + (i % 2) * 10;
    const sy = fy - 26 - i * 16;
    disc(sx, sy, 20 - i * 2, [96, 96, 104]);
    disc(sx + 6, sy - 4, 12 - i, [130, 130, 138]);
  }
  // searchlights from the ground
  thickLine(x + w * 0.12, y + h, x + w * 0.3, y + h * 0.2, 3, [255, 244, 200]);
  thickLine(x + w * 0.9, y + h, x + w * 0.72, y + h * 0.25, 3, [255, 244, 200]);
  // fire truck at the mall door, ladder up, beacon flashing
  const tx = mx + 16;
  const ty = y + h - 22;
  rect(tx, ty, 74, 18, [178, 34, 28]);
  rect(tx + 52, ty - 8, 22, 26, [200, 60, 50]);
  rect(tx + 6, ty + 4, 14, 8, [180, 210, 235]);
  disc(tx + 16, ty + 18, 5, [20, 20, 24]);
  disc(tx + 58, ty + 18, 5, [20, 20, 24]);
  thickLine(tx + 40, ty, tx + 78, ty - 40, 3, [220, 220, 220]);
  disc(tx + 78, ty - 42, 4, [255, 220, 120]);
  disc(tx + 78, ty - 42, 8, [255, 200, 80]);
}

function sceneTanker(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h * 0.55, [150, 196, 228], [196, 222, 236]);
  disc(x + w * 0.82, y + 14, 12, [255, 226, 130]);
  rect(x, y + h * 0.55, w, h * 0.45, SEA);
  for (let i = 0; i < 4; i++) {
    hline(x, x + w, y + h * (0.62 + i * 0.09), [120, 170, 205]);
  }
  // tanker: hull, deck, containers, funnel
  const hy = y + h * 0.52;
  poly(
    [
      [x + 14, hy],
      [x + w - 14, hy],
      [x + w - 34, hy + 26],
      [x + 34, hy + 26],
    ],
    [32, 40, 56],
  );
  rect(x + 30, hy - 22, w - 90, 22, [196, 60, 44]);
  rect(x + 40, hy - 40, 34, 18, [244, 196, 66]);
  rect(x + 82, hy - 40, 34, 18, [60, 120, 90]);
  rect(x + 124, hy - 40, 34, 18, [200, 200, 200]);
  rect(x + w - 62, hy - 52, 16, 30, [120, 30, 26]);
  // wake behind the hull
  for (let i = 0; i < 3; i++) {
    line(x + 8, hy + 12 + i * 8, x + 44, hy + 16 + i * 8, [150, 190, 215]);
  }
  // mine blast at the bow: spray + burst
  const bx = x + w - 30;
  const by = hy + 4;
  burst(bx, by - 18, 26, 9, ORANGE, 4);
  burst(bx, by - 18, 15, 7, YELLOW, 3);
  for (let i = 0; i < 5; i++) {
    line(bx - 24 + i * 12, by + 2, bx - 30 + i * 14, by + 18 + (i % 2) * 6, WHITE);
  }
  disc(bx - 8, by + 22, 5, [90, 90, 96]);
  disc(bx + 10, by + 24, 4, [90, 90, 96]);
  // a second small blast further along the hull
  burst(x + w * 0.52, hy - 8, 12, 7, ORANGE, 3);
}

function sceneJets(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h * 0.75, [96, 150, 205], [205, 224, 238]);
  disc(x + w * 0.78, y + 12, 13, [255, 226, 130]);
  rect(x, y + h * 0.75, w, h * 0.25, [70, 110, 140]);
  hline(x, x + w, y + h * 0.75, WHITE);
  const jet = (jx: number, jy: number, s: number, c: RGB): void => {
    poly(
      [
        [jx, jy - 12 * s],
        [jx + 6 * s, jy + 2 * s],
        [jx + 26 * s, jy + 10 * s],
        [jx + 6 * s, jy + 8 * s],
        [jx + 2 * s, jy + 12 * s],
        [jx - 2 * s, jy + 12 * s],
        [jx - 6 * s, jy + 8 * s],
        [jx - 26 * s, jy + 10 * s],
        [jx - 6 * s, jy + 2 * s],
      ],
      c,
    );
    line(jx - 26 * s, jy + 10 * s, jx - 44 * s, jy + 14 * s, WHITE);
  };
  jet(x + w * 0.42, y + h * 0.34, 1.1, [52, 58, 72]);
  jet(x + w * 0.68, y + h * 0.55, 0.9, [38, 44, 58]);
  // scramble: small interceptor climbing away, afterburner
  jet(x + w * 0.2, y + h * 0.62, 0.7, [90, 96, 110]);
  poly(
    [
      [x + w * 0.2 - 4, y + h * 0.62 + 8],
      [x + w * 0.2 + 4, y + h * 0.62 + 8],
      [x + w * 0.2, y + h * 0.62 + 26],
    ],
    ORANGE,
  );
  // third jet high and small, leaving a long contrail
  jet(x + w * 0.88, y + h * 0.2, 0.55, [70, 76, 92]);
  line(x + w * 0.88 - 16, y + h * 0.2 + 6, x + w * 0.55, y + h * 0.2 + 12, WHITE);
}

function sceneBitcoin(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [16, 20, 34]);
  // faint grid
  for (let i = 1; i < 4; i++) hline(x, x + w, y + (h * i) / 4, [36, 42, 62]);
  // falling candles
  const bars: [number, number][] = [
    [0.08, 30],
    [0.2, 38],
    [0.32, 52],
    [0.44, 44],
    [0.56, 62],
    [0.68, 74],
    [0.8, 88],
  ];
  for (const [fx, fh] of bars) {
    const bx = x + w * fx;
    const by = y + 16;
    rect(bx, by, 12, fh, [200, 48, 40]);
    vline(bx + 6, by - 6, by + fh + 6, [200, 48, 40]);
  }
  // one small green candle at the far right: a bounce is trying
  rect(x + w * 0.9, y + 66, 12, 22, [60, 160, 90]);
  vline(x + w * 0.9 + 6, y + 60, y + 94, [60, 160, 90]);
  // big coin, tilted down — letter drawn last so it sits above the arrow
  const cx = x + w * 0.62;
  const cy = y + h * 0.52;
  disc(cx, cy, 30, ORANGE);
  circle(cx, cy, 30, [160, 84, 10]);
  circle(cx, cy, 24, [160, 84, 10]);
  // red down arrow across the coin
  thickLine(cx - 34, cy - 40, cx + 30, cy + 34, 6, RED);
  poly(
    [
      [cx + 30, cy + 34],
      [cx + 8, cy + 30],
      [cx + 26, cy + 8],
    ],
    RED,
  );
  drawTextShadowed(cx - 9, cy - 11, 'B', 3.2, WHITE, [120, 60, 0]);
  drawTextShadowed(x + 8, y + h - 20, '-10%', 2.6, [255, 120, 100], [0, 0, 0]);
}

function sceneGaza(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h * 0.5, [70, 78, 92], [120, 128, 140]);
  for (let i = 0; i < 4; i++) {
    disc(x + 30 + i * 58, y + 12 + (i % 2) * 8, 22, [52, 58, 70]);
  }
  // rain
  for (let i = 0; i < 26; i++) {
    const rx = x + ((i * 47) % Math.round(w));
    const ry = y + 18 + ((i * 31) % 40);
    line(rx, ry, rx - 5, ry + 12, [200, 210, 222]);
  }
  // flooded ground
  rect(x, y + h * 0.62, w, h * 0.38, [96, 104, 112]);
  rect(x, y + h * 0.7, w, h * 0.12, [70, 110, 150]);
  // tents, some sagging under water
  const tent = (tx: number, tw: number, lean: number, c: RGB): void => {
    poly(
      [
        [tx, y + h * 0.78],
        [tx + tw / 2 + lean, y + h * 0.56],
        [tx + tw, y + h * 0.78],
      ],
      c,
    );
    line(tx + tw / 2 + lean, y + h * 0.56, tx + tw / 2 + lean, y + h * 0.78, [60, 52, 44]);
  };
  tent(x + 12, 62, 0, [228, 216, 190]);
  tent(x + 84, 62, -8, [200, 190, 168]);
  tent(x + 156, 62, 6, [228, 216, 190]);
  // a tent half-submerged, tilted
  poly(
    [
      [x + 96, y + h * 0.82],
      [x + 128, y + h * 0.66],
      [x + 158, y + h * 0.82],
    ],
    [160, 150, 130],
  );
  rect(x + 96, y + h * 0.82, 62, 4, [70, 110, 150]);
  // a person wading through the flood, umbrella up
  const px0 = x + w * 0.78;
  const py0 = y + h * 0.8;
  thickLine(px0, py0, px0, py0 - 16, 3, [40, 44, 56]);
  disc(px0, py0 - 20, 4, [40, 44, 56]);
  thickLine(px0 - 12, py0 - 24, px0 + 12, py0 - 24, 2, [40, 44, 56]);
  poly(
    [
      [px0 - 14, py0 - 24],
      [px0, py0 - 34],
      [px0 + 14, py0 - 24],
    ],
    [180, 40, 30],
  );
  // floating crate
  rect(x + 30, y + h * 0.86, 16, 8, [150, 120, 80]);
}

function sceneStealth(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h * 0.8, [58, 88, 130], [168, 190, 210]);
  disc(x + w * 0.16, y + 12, 11, [255, 226, 130]);
  // angular stealth jet, top view
  const cx = x + w * 0.5;
  const cy = y + h * 0.42;
  poly(
    [
      [cx, cy - 34],
      [cx + 10, cy - 6],
      [cx + 58, cy + 16],
      [cx + 30, cy + 18],
      [cx + 14, cy + 30],
      [cx + 6, cy + 14],
      [cx - 6, cy + 14],
      [cx - 14, cy + 30],
      [cx - 30, cy + 18],
      [cx - 58, cy + 16],
      [cx - 10, cy - 6],
    ],
    [40, 46, 60],
  );
  poly(
    [
      [cx - 4, cy - 30],
      [cx + 4, cy - 30],
      [cx + 2, cy + 10],
      [cx - 2, cy + 10],
    ],
    [70, 78, 96],
  );
  // hangar silhouette on the horizon
  rect(x + w * 0.78, y + h * 0.68, 44, h * 0.1, [52, 58, 72]);
  poly(
    [
      [x + w * 0.78, y + h * 0.68],
      [x + w * 0.78 + 22, y + h * 0.6],
      [x + w * 0.78 + 44, y + h * 0.68],
    ],
    [44, 50, 64],
  );
  // runway below
  rect(x, y + h * 0.78, w, h * 0.22, [52, 54, 60]);
  for (let i = 0; i < 6; i++) {
    rect(x + 12 + i * 40, y + h * 0.86, 18, 4, YELLOW);
  }
  thickLine(cx - 40, cy + 34, cx - 90, cy + 52, 2, WHITE);
  thickLine(cx + 40, cy + 34, cx + 90, cy + 52, 2, WHITE);
}

function sceneEuropa(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [8, 10, 24]);
  for (let i = 0; i < 24; i++) {
    const sx = x + ((i * 53 + 11) % Math.round(w));
    const sy = y + ((i * 37 + 7) % Math.round(h * 0.7));
    dot(sx, sy, WHITE);
    if (i % 5 === 0) disc(sx, sy, 1, WHITE);
  }
  // Jupiter, banded, top right
  const jx = x + w * 0.8;
  const jy = y + h * 0.22;
  disc(jx, jy, 22, [210, 170, 120]);
  rect(jx - 22, jy - 6, 44, 5, [180, 130, 90]);
  rect(jx - 22, jy + 4, 44, 4, [230, 200, 160]);
  // Earth crescent, bottom left
  const ex = x + w * 0.24;
  const ey = y + h * 0.78;
  disc(ex, ey, 26, [60, 120, 200]);
  disc(ex + 12, ey - 8, 22, [8, 10, 24]);
  disc(ex - 6, ey + 4, 6, [120, 190, 120]);
  // Europa itself: a small icy disc with cracks, near the spacecraft
  const ux = x + w * 0.3;
  const uy = y + h * 0.2;
  disc(ux, uy, 9, [200, 215, 225]);
  line(ux - 7, uy - 2, ux + 7, uy + 3, [150, 170, 185]);
  line(ux - 4, uy + 6, ux + 5, uy - 5, [150, 170, 185]);
  // Clipper spacecraft: bus + two long solar wings
  const sx = x + w * 0.52;
  const sy = y + h * 0.42;
  rect(sx - 44, sy - 6, 88, 12, [70, 110, 170]);
  for (let i = 0; i < 6; i++) {
    vline(sx - 38 + i * 15, sy - 6, sy + 6, [30, 50, 90]);
  }
  rect(sx - 8, sy - 12, 16, 24, [200, 200, 205]);
  disc(sx, sy, 4, GOLD);
  line(sx - 8, sy + 12, sx - 14, sy + 26, WHITE);
  line(sx + 8, sy + 12, sx + 14, sy + 26, WHITE);
}

function sceneDarfur(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h * 0.6, [190, 200, 214], [220, 208, 180]);
  rect(x, y + h * 0.6, w, h * 0.4, [198, 178, 130]);
  // UN guest house: white block, blue roof, UN flag
  const bx = x + w * 0.2;
  const by = y + h * 0.42;
  rect(bx, by, w * 0.6, h * 0.3, WHITE);
  poly(
    [
      [bx - 8, by],
      [bx + w * 0.3, by - 18],
      [bx + w * 0.6 + 8, by],
    ],
    [40, 90, 170],
  );
  rect(bx + 10, by + 12, 18, 14, [60, 90, 140]);
  rect(bx + w * 0.6 - 28, by + 12, 18, 14, [60, 90, 140]);
  drawTextShadowed(bx + w * 0.3 - 12, by + h * 0.16, 'UN', 2.2, [40, 90, 170], [220, 220, 220]);
  vline(bx + w * 0.3, by - 34, by - 18, INK);
  rect(bx + w * 0.3, by - 34, 22, 12, [40, 90, 170]);
  // sandbags along the base
  for (let i = 0; i < 5; i++) {
    disc(bx + 8 + i * 24, by + h * 0.3 - 2, 6, [170, 150, 110]);
  }
  // drone above, smoke from the roof
  const dx = x + w * 0.68;
  const dy = y + h * 0.16;
  disc(dx, dy, 5, [40, 44, 56]);
  hline(dx - 16, dx + 16, dy - 6, [40, 44, 56]);
  hline(dx - 16, dx + 16, dy + 6, [40, 44, 56]);
  disc(dx - 14, dy - 6, 4, [120, 124, 132]);
  disc(dx + 14, dy - 6, 4, [120, 124, 132]);
  // a second, smaller drone further left
  const ex = x + w * 0.22;
  const ey = y + h * 0.1;
  disc(ex, ey, 3, [40, 44, 56]);
  hline(ex - 9, ex + 9, ey - 3, [40, 44, 56]);
  for (let i = 0; i < 3; i++) {
    disc(bx + w * 0.42 + i * 8, by - 22 - i * 12, 10 - i * 2, [96, 96, 100]);
  }
  burst(bx + w * 0.45, by - 2, 16, 7, ORANGE, 3);
}

function sceneRiyadh(x: number, y: number, w: number, h: number): void {
  vgrad(x, y, w, h, [24, 30, 62], [70, 70, 96]);
  for (let i = 0; i < 14; i++) {
    dot(x + ((i * 61 + 9) % Math.round(w)), y + ((i * 29 + 5) % Math.round(h * 0.4)), WHITE);
  }
  disc(x + w * 0.82, y + 14, 10, [240, 230, 200]);
  // tower: tall slab, lit windows, pointed crown
  const tx = x + w * 0.36;
  const tw = w * 0.28;
  const ty = y + h * 0.18;
  const th = h * 0.82;
  rect(tx, ty, tw, th, [52, 58, 92]);
  poly(
    [
      [tx, ty],
      [tx + tw / 2, ty - 18],
      [tx + tw, ty],
    ],
    [70, 78, 116],
  );
  for (let wy = ty + 12; wy < y + h - 10; wy += 14) {
    for (let wx = tx + 6; wx < tx + tw - 8; wx += 14) {
      if ((wx + wy) % 3 === 0) rect(wx, wy, 5, 6, YELLOW);
    }
  }
  // debris burst mid-tower, fragments falling
  const bx = tx + tw * 0.5;
  const by = ty + th * 0.42;
  burst(bx, by, 30, 10, ORANGE, 4);
  burst(bx, by, 18, 7, YELLOW, 3);
  for (let i = 0; i < 6; i++) {
    const fx = bx - 26 + i * 11;
    const fy = by + 22 + (i % 3) * 8;
    disc(fx, fy, 3, [255, 180, 80]);
    line(fx, fy - 8, fx, fy, [255, 180, 80]);
  }
  // smaller towers beside, one with a lit crown
  rect(x + 10, y + h * 0.55, 34, h * 0.45, [40, 44, 74]);
  rect(x + w - 44, y + h * 0.48, 34, h * 0.52, [40, 44, 74]);
  disc(x + w - 27, y + h * 0.48 - 6, 4, [255, 200, 90]);
  // street lights at the base
  for (let i = 0; i < 3; i++) {
    const lx = x + 30 + i * 80;
    vline(lx, y + h - 16, y + h - 4, [200, 200, 200]);
    disc(lx, y + h - 18, 3, YELLOW);
  }
}

// ---- the day's stories: 30, one lead + eight drawn scenes + twenty-one headlines ----
// v5 headlines are cut to fit ONE line at the larger sizes (card 1.7, strip
// 1.8); the facts are the same as v3, only the wording is shorter.
type SceneFn = (x: number, y: number, w: number, h: number) => void;
type Card = { head: string; src: string; scene: SceneFn };
const CARDS: Card[] = [
  { head: 'HORMUZ TANKER MINED', src: 'REUTERS', scene: sceneTanker },
  { head: 'CHINA JETS ALARM JAPAN', src: 'REUTERS', scene: sceneJets },
  { head: 'BITCOIN CRASHES 10%', src: 'COINDESK', scene: sceneBitcoin },
  { head: 'GAZA FLOOD HITS TENTS', src: 'REUTERS', scene: sceneGaza },
  { head: "CHINA'S STEALTH JET", src: 'SCMP', scene: sceneStealth },
  { head: 'EUROPA CLIPPER FLYBY', src: 'NASA', scene: sceneEuropa },
  { head: 'DARFUR DRONE HITS UN', src: 'AP', scene: sceneDarfur },
  { head: 'RIYADH TOWER HIT', src: 'AP', scene: sceneRiyadh },
];

type Region = { name: string; color: RGB; stories: { head: string; src: string }[] };
const REGIONS: Region[] = [
  {
    name: 'EUROPE',
    color: [31, 78, 121],
    stories: [
      { head: 'GERMANY SUMMONS ENVOY', src: 'REUTERS' },
      { head: 'EU TIGHTENS RUSSIAN VISAS', src: 'EU' },
      { head: 'RUBIO: WAR MAY HIT NATO', src: 'AP' },
      { head: 'RUSSIAN PETROL OUTPUT -24%', src: 'REUTERS' },
      { head: 'UK BANS RANSOM PAYMENTS', src: 'BBC' },
    ],
  },
  {
    name: 'MIDDLE EAST',
    color: [138, 90, 0],
    stories: [
      { head: 'IRAN HITS US SHIPS, DRONES', src: 'REUTERS' },
      { head: 'US CUTS UBL DOLLAR ACCESS', src: 'REUTERS' },
    ],
  },
  {
    name: 'ASIA-PACIFIC',
    color: [46, 107, 52],
    stories: [
      { head: 'KIM ENDS CHINA STATE VISIT', src: 'XINHUA' },
      { head: 'SENATE GRILLS NVIDIA CHIEF', src: 'CNBC' },
      { head: 'NEPAL: 4,000 FLOOD DEAD', src: 'AP' },
      { head: 'WEST PAPUA UNREST: 37+ DEAD', src: 'AP' },
      { head: 'INDIA PASSES EXPANSION BILL', src: 'AP' },
    ],
  },
  {
    name: 'AMERICAS',
    color: [122, 46, 109],
    stories: [
      { head: 'COURT DOUBTS AR-15 BAN', src: 'AP' },
      { head: 'SENATE FREES EPSTEIN FILES', src: 'AP' },
      { head: 'TRUMP DEFINES JUNK FOOD', src: 'AP' },
      { head: 'NSA URGES QUANTUM SWITCH', src: 'AP' },
    ],
  },
  {
    name: 'AFRICA',
    color: [179, 84, 30],
    stories: [
      { head: 'UAE QUITS SUDAN PEACE GROUP', src: 'AP' },
      { head: 'UN WARNS OF SUDAN FAMINE', src: 'UN' },
      { head: 'GAMBIA BARROW SEEKS TERM 3', src: 'AP' },
    ],
  },
  {
    name: 'MARKETS + CLIMATE',
    color: [55, 71, 79],
    stories: [
      { head: 'DOW -0.20% TO 51,157', src: 'AP' },
      { head: 'NOVEMBER HOTTEST EVER +2.05C', src: 'COPERNICUS' },
    ],
  },
];

// ---- layout (v5: legibility first) ----
// masthead 92 | lead 232 (image 170 + band 62) | cards 2 x 154 (img 98 +
// caption 56) | strip label + 7 rows x 48. Lead image stays ~2x a card
// picture, so the lead keeps its dominance.
function drawMasthead(): void {
  rect(0, 0, W, 92, NAVY);
  circle(48, 46, 22, GOLD);
  vline(48, 24, 68, GOLD);
  hline(26, 70, 46, GOLD);
  line(34, 32, 62, 60, GOLD);
  line(62, 32, 34, 60, GOLD);
  burst(976, 46, 24, 8, GOLD, 3);
  drawTextCentered(512, 12, 'THURSDAY 3 DECEMBER 2026', 6, WHITE);
  drawTextCentered(512, 58, 'THE WORLD IN ONE DAY \u00b7 30 STORIES \u00b7 6 CONTINENTS', 1.8, GOLD);
  rect(0, 88, W, 4, RED);
}

function drawLead(): void {
  const x = 16;
  const y = 100;
  const w = 992;
  const h = 232;
  sceneKyiv(x, y, w, 170);
  rect(x, y + 170, w, 62, NAVY);
  drawHeadlineCentered(512, y + 178, 'KYIV MALL HIT \u2014 6 DEAD, 53 HURT', 4, WHITE, GOLD);
  drawTextCentered(512, y + 212, 'RUSSIAN STRIKE ON THE OASIS MALL IN OBOLON \u2014 REUTERS', 1.7, GOLD);
}

function drawCard(cx: number, cy: number, card: Card): void {
  const w = 238;
  const imgH = 98;
  const capH = 56;
  rect(cx, cy, w, imgH + capH, WHITE);
  card.scene(cx, cy, w, imgH);
  rect(cx, cy + imgH, w, 1, HAIR);
  // one line, larger type; the place name is bold red
  drawHeadline(cx + 8, cy + imgH + 8, card.head, 1.7, INK, RED);
  drawText(cx + 8, cy + imgH + 32, card.src, 1.1, RED);
}

function drawStrip(): void {
  const labelY = 662;
  drawText(16, labelY, 'THE REST OF THE DAY', 1.6, FAINT);
  hline(200, 1008, labelY + 8, HAIR);
  // Flatten regions into one list, then deal into 3 columns of 7 rows.
  const all: { head: string; src: string; color: RGB }[] = [];
  for (const r of REGIONS) {
    for (const s of r.stories) all.push({ head: s.head, src: s.src, color: r.color });
  }
  const colX = [16, 354, 692];
  const colW = 316;
  const rowH = 48;
  const topY = 682;
  all.forEach((s, i) => {
    const col = Math.floor(i / 7);
    const row = i % 7;
    const x = colX[col]!;
    const y = topY + row * rowH;
    rect(x, y + 3, 5, 40, s.color);
    // one line, larger type; the place name is bold red
    drawHeadline(x + 12, y + 2, s.head, 1.8, INK, RED);
    drawText(x + 12, y + 30, s.src, 1.1, RED);
  });
}

// ---- build and write ----
drawMasthead();
drawLead();
CARDS.forEach((c, i) => {
  const row = Math.floor(i / 4);
  const col = i % 4;
  drawCard(16 + col * 246, 340 + row * 162, c);
});
drawStrip();

const png = encodePng(px, W, H);
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`wrote entry.png ${png.length} bytes, ${W}x${H}`);
