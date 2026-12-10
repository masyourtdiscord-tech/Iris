// Tiny PNG encoder (RGBA, 8 bit) on node:zlib, plus a box downscaler for thumbnails.
import zlib from 'node:zlib';

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
export function downscale(w, h, rgba, nw) {
  const nh = Math.max(1, Math.round(h * nw / w)), out = new Uint8ClampedArray(nw * nh * 4), sx = w / nw, sy = h / nh;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = Math.floor(y * sy); yy < Math.min(h, Math.floor((y + 1) * sy)); yy++) for (let xx = Math.floor(x * sx); xx < Math.min(w, Math.floor((x + 1) * sx)); xx++) {
      const q = (yy * w + xx) * 4, al = rgba[q + 3]; r += rgba[q] * al; g += rgba[q + 1] * al; b += rgba[q + 2] * al; a += al; n++; }
    const q = (y * nw + x) * 4; if (a) { out[q] = r / a; out[q + 1] = g / a; out[q + 2] = b / a; } out[q + 3] = n ? a / n : 0;
  }
  return { w: nw, h: nh, rgba: out };
}
