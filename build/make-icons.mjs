import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";

/* ---------- 最小 PNG 编码器（RGBA8，无交错） ---------- */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function png(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

/* ---------- 图形：圆角方块 + 一个 chevron ---------- */
const BG = [16, 17, 20];
const FG = [90, 160, 255];

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const len2 = vx * vx + vy * vy;
  let t = len2 ? (wx * vx + wy * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = px - (ax + t * vx), dy = py - (ay + t * vy);
  return Math.sqrt(dx * dx + dy * dy);
}

function render(size) {
  const S = 4;                 // 超采样倍数，靠降采样拿抗锯齿
  const N = size * S;
  const k = N / 128;           // 设计稿按 128 网格画
  const radius = 26 * k;
  const half = N / 2;
  const ax = 46 * k, ay = 38 * k, mx = 82 * k, my = 64 * k, bx = 46 * k, by = 90 * k;
  const stroke = 10 * k;

  const acc = new Float64Array(size * size * 3);

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // 圆角矩形 SDF
      const qx = Math.abs(x + 0.5 - half) - (half - radius);
      const qy = Math.abs(y + 0.5 - half) - (half - radius);
      const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const d = outside + Math.min(Math.max(qx, qy), 0) - radius;
      if (d > 0) continue;

      const dc = Math.min(
        segDist(x + 0.5, y + 0.5, ax, ay, mx, my),
        segDist(x + 0.5, y + 0.5, mx, my, bx, by)
      );
      const isChevron = dc <= stroke;
      const c = isChevron ? FG : BG;

      const ox = Math.floor(x / S), oy = Math.floor(y / S);
      const idx = (oy * size + ox) * 3;
      acc[idx] += c[0]; acc[idx + 1] += c[1]; acc[idx + 2] += c[2];
      acc[idx + 3 - 3] += 0; // 占位，保持索引可读
    }
  }

  // 每个像素的超采样计数（不透明区域内）
  const count = new Float64Array(size * size);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const qx = Math.abs(x + 0.5 - half) - (half - radius);
      const qy = Math.abs(y + 0.5 - half) - (half - radius);
      const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const d = outside + Math.min(Math.max(qx, qy), 0) - radius;
      if (d <= 0) count[Math.floor(y / S) * size + Math.floor(x / S)] += 1;
    }
  }

  const out = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const n = count[i] || 0;
    const a = n / (S * S);
    const r = n ? acc[i * 3] / n : 0;
    const g = n ? acc[i * 3 + 1] / n : 0;
    const b = n ? acc[i * 3 + 2] / n : 0;
    out[i * 4] = Math.round(r);
    out[i * 4 + 1] = Math.round(g);
    out[i * 4 + 2] = Math.round(b);
    out[i * 4 + 3] = Math.round(a * 255);
  }
  return out;
}

const dir = path.resolve("icons");
fs.mkdirSync(dir, { recursive: true });
for (const size of [16, 48, 128]) {
  const buf = png(size, size, render(size));
  const file = path.join(dir, "icon" + size + ".png");
  fs.writeFileSync(file, buf);
  console.log(size + " -> " + file + "  " + buf.length + " bytes");
}
