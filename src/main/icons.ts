// Draws the tray / menu-bar icon in code so the app needs no image files.
import { crc32, deflateSync } from 'node:zlib'
import { type NativeImage, nativeImage } from 'electron'

type Rgb = [number, number, number]

const ACCENT: Rgb = [0x00, 0x5f, 0xb8]
const MUTED: Rgb = [0x8a, 0x8a, 0x8a]

/** Signed distance from point (px, py) to a rounded square centred in a size×size canvas. */
function roundedSquare(px: number, py: number, size: number, inset: number, radius: number): number {
  const half = size / 2 - inset
  const qx = Math.abs(px - size / 2) - (half - radius)
  const qy = Math.abs(py - size / 2) - (half - radius)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius
}

function ring(px: number, py: number, size: number, radius: number, thickness: number): number {
  return Math.abs(Math.hypot(px - size / 2, py - size / 2) - radius) - thickness / 2
}

const coverage = (d: number): number => Math.min(1, Math.max(0, 0.5 - d))

function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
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
  header.writeUInt8(8, 8) // bit depth
  header.writeUInt8(6, 9) // RGBA
  const rows = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

/** Coloured rounded square with a white ring (Windows tray). */
function drawBadge(size: number, color: Rgb): Buffer {
  const px = Buffer.alloc(size * size * 4)
  const s = size / 32
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = x + 0.5
      const cy = y + 0.5
      const bg = coverage(roundedSquare(cx, cy, size, 1 * s, 7 * s))
      const fg = coverage(ring(cx, cy, size, 6 * s, 3.5 * s))
      const i = (y * size + x) * 4
      px[i] = Math.round(color[0] * (1 - fg) + 255 * fg)
      px[i + 1] = Math.round(color[1] * (1 - fg) + 255 * fg)
      px[i + 2] = Math.round(color[2] * (1 - fg) + 255 * fg)
      px[i + 3] = Math.round(255 * bg)
    }
  }
  return px
}

/** Black ring on transparent, for a macOS template image. */
function drawTemplate(size: number, alpha: number): Buffer {
  const px = Buffer.alloc(size * size * 4)
  const s = size / 32
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = coverage(ring(x + 0.5, y + 0.5, size, 10 * s, 5 * s))
      px[(y * size + x) * 4 + 3] = Math.round(255 * a * alpha)
    }
  }
  return px
}

export function trayIcon(paused: boolean): NativeImage {
  if (process.platform === 'darwin') {
    const size = 36 // 18pt @2x
    const image = nativeImage.createFromBuffer(encodePng(size, size, drawTemplate(size, paused ? 0.45 : 1)), {
      scaleFactor: 2
    })
    image.setTemplateImage(true)
    return image
  }
  const size = 32 // 16 DIP @2x, sharp on high-DPI screens
  return nativeImage.createFromBuffer(encodePng(size, size, drawBadge(size, paused ? MUTED : ACCENT)), { scaleFactor: 2 })
}

export function appIcon(): NativeImage {
  const size = 256
  return nativeImage.createFromBuffer(encodePng(size, size, drawBadge(size, ACCENT)))
}
