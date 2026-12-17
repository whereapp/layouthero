// Minimal PNG encoder — headless render of a DisplayList to a PNG buffer.
// No external dependencies: uses Node's zlib + manual PNG chunk/CRC construction.
import * as zlib from "node:zlib";
import type { DisplayList } from "./displayList";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// CRC32 lookup table (ISO 3309 / ITU-T V.42).
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c;
}

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcData = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcData), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function ihdrChunk(width: number, height: number): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data.writeUInt8(8, 8);  // bit depth
  data.writeUInt8(6, 9);  // color type: RGBA
  data.writeUInt8(0, 10); // compression
  data.writeUInt8(0, 11); // filter
  data.writeUInt8(0, 12); // interlace
  return chunk("IHDR", data);
}

function iendChunk(): Buffer {
  return chunk("IEND", Buffer.alloc(0));
}

function idatChunks(raw: Buffer): Buffer[] {
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const chunks: Buffer[] = [];
  const maxChunk = 0xffff;
  let offset = 0;
  while (offset < compressed.length) {
    const end = Math.min(offset + maxChunk, compressed.length);
    chunks.push(chunk("IDAT", compressed.subarray(offset, end)));
    offset = end;
  }
  return chunks;
}

export function encodePNG(displayList: DisplayList): Buffer {
  const { width, height, ops } = displayList;
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height, 0); // transparent black

  // Draw each op: solid fill rect (simple alpha blend over existing).
  for (const op of ops) {
    if (op.kind !== "rect") continue;
    const { paint } = op;
    if (paint.kind !== "solid") continue;
    const r = Math.round(paint.r * 255);
    const g = Math.round(paint.g * 255);
    const b = Math.round(paint.b * 255);
    const a = Math.round(paint.a * 255);
    const x0 = Math.max(0, Math.floor(op.x));
    const y0 = Math.max(0, Math.floor(op.y));
    const x1 = Math.min(width, Math.floor(op.x + op.width));
    const y1 = Math.min(height, Math.floor(op.y + op.height));
    for (let py = y0; py < y1; py++) {
      const rowOffset = py * stride;
      for (let px = x0; px < x1; px++) {
        const p = (rowOffset + px * 4) | 0;
        const srcA = a;
        const invA = 255 - srcA;
        pixels[p] = ((r * srcA + pixels[p] * invA) / 255) | 0;
        pixels[p + 1] = ((g * srcA + pixels[p + 1] * invA) / 255) | 0;
        pixels[p + 2] = ((b * srcA + pixels[p + 2] * invA) / 255) | 0;
        pixels[p + 3] = 255;
      }
    }
  }

  // Add PNG filter bytes (filter type 0 = none) for each scanline.
  const filtered = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    const src = y * stride;
    const dst = y * (1 + stride);
    filtered[dst] = 0; // filter type: none
    pixels.copy(filtered, dst + 1, src, src + stride);
  }

  const idat = idatChunks(filtered);

  const parts: Buffer[] = [PNG_SIGNATURE, ihdrChunk(width, height), ...idat, iendChunk()];
  return Buffer.concat(parts);
}
