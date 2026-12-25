// Regenerate only when the procedural artwork changes. No browser is
// required for a normal Vite build, just the four checked-in indexed PNGs.
import { writeFile } from 'node:fs/promises'
import { crc32, deflateSync } from 'node:zlib'
import { chromium } from '@playwright/test'
import { paintSkyline } from '../src/sky/paint.js'

function chunk(name, bytes = Buffer.alloc(0)) {
  const body = Buffer.concat([Buffer.from(name), bytes])
  const result = Buffer.alloc(body.length + 8)
  result.writeUInt32BE(bytes.length)
  body.copy(result, 4)
  result.writeUInt32BE(crc32(body), result.length - 4)
  return result
}

// The atlas is pixel art. A palette preserves exact RGBA values while
// substantially shrinking the transfer compared to canvas.toDataURL().
function indexedPng({ width, height, palette, pixels }) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 3
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(palette.flatMap(c => c.slice(0, 3)))),
    chunk('tRNS', Buffer.from(palette.map(c => c[3]))),
    chunk('IDAT', deflateSync(Buffer.from(pixels, 'base64'), { level: 9 })),
    chunk('IEND'),
  ])
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: paintSkyline.toString() })
  const layers = await page.evaluate(() => paintSkyline().map(canvas => {
    const { width, height } = canvas
    const { data } = canvas.getContext('2d').getImageData(0, 0, width, height)
    const table = new Map(), palette = []
    const rows = new Uint8Array((width + 1) * height)
    new Uint32Array(data.buffer).forEach((color, i) => {
      if (!table.has(color)) {
        if (palette.length === 256) throw Error('Sky palette overflow')
        table.set(color, palette.length)
        palette.push(Array.from(data.subarray(i * 4, i * 4 + 4)))
      }
      // Each scanline starts with a zero (PNG filter None).
      rows[i + Math.floor(i / width) + 1] = table.get(color)
    })
    let bytes = ''
    for (let i = 0; i < rows.length; i += 16384) {
      bytes += String.fromCharCode(...rows.subarray(i, i + 16384))
    }
    return { width, height, palette, pixels: btoa(bytes) }
  }))
  for (const [i, name] of ['clouds', 'distant', 'manhattan', 'waterfront'].entries()) {
    const png = indexedPng(layers[i])
    await writeFile(new URL('../src/sky/' + name + '.png', import.meta.url), png)
    console.log(name, png.length, 'bytes')
  }
} finally {
  await browser.close()
}
