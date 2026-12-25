// Regenerate with node scripts/icons.mjs after editing public/sunset.svg.
// Chromium paints the original 24×24 grid once. Nearest sampling keeps the
// artwork sharp and the same across launchers, share cards and browser tabs.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { crc32, deflateSync } from 'node:zlib'
import { chromium } from '@playwright/test'

const root = new URL('../public/', import.meta.url)
const svg = await readFile(new URL('sunset.svg', root), 'utf8')
const source = await rasterize(svg)

async function rasterize(svg) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  try {
    const page = await browser.newPage()
    return await page.evaluate(async svg => {
      const image = new Image()
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 24
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0, 24, 24)
      return Array.from(ctx.getImageData(0, 0, 24, 24).data)
    }, svg)
  } finally {
    await browser.close()
  }
}

function chunk(type, bytes = Buffer.alloc(0)) {
  const block = Buffer.alloc(12 + bytes.length)
  block.writeUInt32BE(bytes.length)
  block.write(type, 4)
  bytes.copy(block, 8)
  block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4)
  return block
}

const backdrop = [0x19, 0x18, 0x2c]
function render(width, height, size, opaque, maskable = false) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = opaque ? 2 : 6 // Truecolor RGB for opaque icons, RGBA for browser tabs.
  const channels = opaque ? 3 : 4
  const stride = 1 + width * channels
  const rows = Buffer.alloc(height * stride) // Zero filter byte at each row start.
  const left = (width - size) / 2, top = (height - size) / 2
  for (let y = 0; y < height; y++) {
    const v = Math.floor((y - top + 0.5) * 24 / size)
    for (let x = 0; x < width; x++) {
      const u = Math.floor((x - left + 0.5) * 24 / size)
      const i = 4 * (v * 24 + u)
      const alpha = u < 0 || v < 0 || u >= 24 || v >= 24 ? 0 : source[i + 3]
      const j = y * stride + 1 + x * channels
      if (maskable && alpha && Math.hypot(Math.abs(x + 0.5 - width / 2) + 0.5,
        Math.abs(y + 0.5 - height / 2) + 0.5) > 0.4 * width) throw Error('Icon exceeds maskable safe zone')
      if (alpha) {
        for (let c = 0; c < channels; c++) rows[j + c] = source[i + c]
      }
      else if (opaque) rows.set(backdrop, j)
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND'),
  ])
}

// ICO entries reference the very same PNGs as the individual tab icons.
function ico(icons) {
  const directory = Buffer.alloc(6 + 16 * icons.length)
  directory.writeUInt16LE(1, 2)
  directory.writeUInt16LE(icons.length, 4)
  let offset = directory.length
  for (const [i, png] of icons.entries()) {
    const start = 6 + 16 * i
    directory[start] = png.readUInt32BE(16)
    directory[start + 1] = png.readUInt32BE(20)
    directory.writeUInt16LE(1, start + 4)
    directory.writeUInt16LE(32, start + 6)
    directory.writeUInt32LE(png.length, start + 8)
    directory.writeUInt32LE(offset, start + 12)
    offset += png.length
  }
  return Buffer.concat([directory, ...icons])
}

await mkdir(new URL('icons/', root), { recursive: true })
const save = (name, data) => writeFile(new URL(name, root), data)
const icons = []
for (const size of [16, 32, 48, 96, 192, 512]) {
  const png = render(size, size, size, false)
  await save('icons/sunset-' + size + '.png', png)
  if (size <= 48) icons.push(png)
}
await save('favicon.ico', ico(icons))
await save('icons/apple-touch-icon.png', render(180, 180, 144, true))
await save('icons/sunset-maskable-512.png', render(512, 512, 360, true, true))
await save('icons/sunset-share.png', render(1200, 630, 504, true))
