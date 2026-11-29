// Draws build/icon.png (1024×1024), the installer and app icon, with the same shape as the
// tray icon: a blue rounded square with a white ring. electron-builder turns it into .ico/.icns.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

const SIZE = 1024
const ACCENT = [0x00, 0x5f, 0xb8]
// macOS icons sit inside a margin of the canvas; Windows scales it down anyway.
const MARGIN = 100

const coverage = (d) => Math.min(1, Math.max(0, 0.5 - d))

function roundedSquare(px, py, size, inset, radius) {
  const half = size / 2 - inset
  const qx = Math.abs(px - size / 2) - (half - radius)
  const qy = Math.abs(py - size / 2) - (half - radius)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius
}

const ring = (px, py, size, radius, thickness) => Math.abs(Math.hypot(px - size / 2, py - size / 2) - radius) - thickness / 2

function png(width, height, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.writeUInt8(8, 8)
  header.writeUInt8(6, 9)
  const rows = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const px = Buffer.alloc(SIZE * SIZE * 4)
const inner = SIZE - 2 * MARGIN
const s = inner / 32
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const cx = x + 0.5
    const cy = y + 0.5
    const bg = coverage(roundedSquare(cx, cy, SIZE, MARGIN, 7 * s))
    const fg = coverage(ring(cx, cy, SIZE, 6 * s, 3.5 * s))
    const i = (y * SIZE + x) * 4
    px[i] = Math.round(ACCENT[0] * (1 - fg) + 255 * fg)
    px[i + 1] = Math.round(ACCENT[1] * (1 - fg) + 255 * fg)
    px[i + 2] = Math.round(ACCENT[2] * (1 - fg) + 255 * fg)
    px[i + 3] = Math.round(255 * bg)
  }
}

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'build', 'icon.png')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, png(SIZE, SIZE, px))
console.log('wrote', out)
