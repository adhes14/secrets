import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBytes = Buffer.alloc(4);
  lenBytes.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBytes = Buffer.alloc(4);
  crcBytes.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBytes, typeBytes, data, crcBytes]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function mixColor(a, b, t) {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
    Math.round(a[3] + (b[3] - a[3]) * clamped),
  ];
}

function signedDistanceRoundedRect(px, py, cx, cy, halfW, halfH, r) {
  const dx = Math.abs(px - cx) - halfW + r;
  const dy = Math.abs(py - cy) - halfH + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

function signedDistancePolygon(px, py, poly) {
  let minDist = Infinity;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const d = distanceToSegment(px, py, a[0], a[1], b[0], b[1]);
    if (d < minDist) minDist = d;
  }
  return pointInPolygon(px, py, poly) ? -minDist : minDist;
}

function sampleIconPixel(nx, ny) {
  // Normalized coordinates in [0, 512]
  const bgTop = [19, 78, 74, 255];
  const bgBottom = [15, 118, 110, 255];
  const gradT = Math.max(0, Math.min(1, (nx + ny - 96) / 832));
  const bgColor = mixColor(bgTop, bgBottom, gradT);

  const shieldPoly = [
    [256, 84],
    [394, 136],
    [394, 248],
    [382, 304],
    [354, 356],
    [312, 399],
    [256, 432],
    [200, 399],
    [158, 356],
    [130, 304],
    [118, 248],
    [118, 136],
  ];

  const keyShaftPoly = [
    [238, 246],
    [274, 246],
    [284, 328],
    [228, 328],
  ];

  const shieldT = Math.max(0, Math.min(1, (ny - 84) / 348));
  const shieldColor = mixColor([240, 253, 250, 255], [204, 251, 241, 255], shieldT);
  const keyholeColor = [15, 118, 110, 255];

  const bgSd = signedDistanceRoundedRect(nx, ny, 256, 256, 256, 256, 112);
  const bgAlpha = Math.max(0, Math.min(1, 0.5 - bgSd / 1.5));
  if (bgAlpha <= 0) return [0, 0, 0, 0];

  let color = [bgColor[0], bgColor[1], bgColor[2], Math.round(255 * bgAlpha)];

  const shieldSd = signedDistancePolygon(nx, ny, shieldPoly);
  const shieldCover = Math.max(0, Math.min(1, 0.5 - shieldSd / 1.5));
  if (shieldCover > 0) {
    color = mixColor(color, shieldColor, shieldCover);
  }

  const circleSd = Math.hypot(nx - 256, ny - 228) - 36;
  const shaftSd = signedDistancePolygon(nx, ny, keyShaftPoly);
  const keySd = Math.min(circleSd, shaftSd);
  const keyCover = Math.max(0, Math.min(1, 0.5 - keySd / 1.5));
  if (keyCover > 0) {
    color = mixColor(color, keyholeColor, keyCover);
  }

  return color;
}

function renderIcon(size, outFile) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = 512 / size;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // 2x2 supersampling for crisp anti-aliased edges
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const oy of [0.25, 0.75]) {
        for (const ox of [0.25, 0.75]) {
          const sample = sampleIconPixel((x + ox) * scale, (y + oy) * scale);
          r += sample[0];
          g += sample[1];
          b += sample[2];
          a += sample[3];
        }
      }
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(r / 4);
      rgba[idx + 1] = Math.round(g / 4);
      rgba[idx + 2] = Math.round(b / 4);
      rgba[idx + 3] = Math.round(a / 4);
    }
  }
  const png = encodePng(size, size, rgba);
  fs.writeFileSync(path.join(PUBLIC_DIR, outFile), png);
  console.log(`Generated ${outFile} (${size}x${size})`);
}

fs.mkdirSync(PUBLIC_DIR, { recursive: true });
renderIcon(180, 'apple-touch-icon.png');
renderIcon(192, 'pwa-192x192.png');
renderIcon(512, 'pwa-512x512.png');
