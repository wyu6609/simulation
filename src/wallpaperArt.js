export function gradient(ctx, y, height, colors) {
  const fill = ctx.createLinearGradient(0, y, 0, y + height)
  colors.forEach((c, i) => fill.addColorStop(i / (colors.length - 1), c))
  return fill
}

export const canvasLayer = (width, height, willReadFrequently = false) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas.getContext('2d', { willReadFrequently })
  }

export function createWallpaperLayers(layer = canvasLayer) {
  const w=360,h=640
  let seed = 782
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

  // Clamp-to-edge supplies the constant lower sky and cloud margins.
  const sky = layer(w, 512)
  sky.fillStyle = gradient(sky, 0, 492, [
    '#00233b',
    '#00344f',
    '#00516b',
    '#077e96',
    '#2bbac4',
    '#93e3e4',
    '#f1fcfc',
  ])
  sky.fillRect(0, 0, w, h)

  // Warp the edges with the same multiscale noise field in all three banks.
  const width = w + 96,
    height = 368
  const noise = layer(width, height, true)
  const grain = layer(64, 64, true)
  const pixels = grain.createImageData(64, 64)
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = rand() * 255
    pixels.data[i + 1] = rand() * 255
    pixels.data[i + 3] = 255
  }
  grain.putImageData(pixels, 0, 0)
  for (const scale of [24, 12, 6, 3, 1]) {
    noise.globalAlpha = scale / (48 - scale)
    const span = 64 * scale
    for (let x = 0; x < width; x += span)
      for (let y = 0; y < height; y += span) noise.drawImage(grain.canvas, x, y, span, span)
  }
  const offsets = noise.getImageData(0, 0, width, height).data
  // Read each displacement once and replace its four bytes with a source index.
  const sourcePixel = new Uint32Array(offsets.buffer, offsets.byteOffset, width * height)
  const shift = Int8Array.from({ length: 256 }, (_, i) => Math.round((i - 128) * 0.14))
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const u = Math.max(0, Math.min(width - 1, x + shift[offsets[i * 4]]))
      const v = Math.max(0, Math.min(height - 1, y + shift[offsets[i * 4 + 1]]))
      sourcePixel[i] = u + v * width
    }
  }
  // Each bank has a different silhouette. Smaller lobes catch the sunlight
  // around larger forms, with a wash of mist obscuring their lower edges.
  // putImageData copies synchronously, so all banks can share the warp buffer.
  const result = noise.createImageData(width, height)
  const out = new Uint32Array(result.data.buffer)
  const c = layer(width, height, true)
  c.translate(48, -230)
  function bank(peaks, base) {
    c.clearRect(-48, 230, width, height)
    c.fillStyle = '#cae7f5'
    c.fillRect(-48, base, w + 96, h - base)
    function puff(x, y, r) {
      const light = c.createRadialGradient(x + r * 0.22, y - r * 0.65, 0, x, y, r)
      light.addColorStop(0, '#fffffc')
      light.addColorStop(0.31, '#fffffc')
      light.addColorStop(0.65, '#d1e8f8cb')
      light.addColorStop(0.85, '#bbd9f37a')
      light.addColorStop(1, '#bcdff100')
      c.fillStyle = light
      c.fillRect(x - r, y - r, r * 2, r * 2)
    }
    for (const [x, y, r] of peaks) {
      puff(x, y, r)
      for (let i = 0; i < 28; i++) {
        const a = Math.PI * (0.95 + 1.12 * rand())
        const d = r * (0.55 + rand() * 0.32)
        const u = x + Math.cos(a) * d,
          v = y + Math.sin(a) * d
        const size = r * (0.08 + rand() * 0.25)
        puff(u, v, size)
        for (let j = 0; j < 2; j++) {
          const b = Math.PI * (1 + rand())
          puff(u + Math.cos(b) * size * 0.86, v + Math.sin(b) * size * 0.86, size * (0.08 + 0.25 * rand()))
        }
      }
    }
    c.fillStyle = gradient(c, base - 58, 103, ['#e9f6ff00', '#e9f6ff', '#fffefa'])
    c.fillRect(-48, base - 58, w + 96, h)
    // Include the full radius of each puff and its satellites, 18 px of
    // displacement and a gutter for mip filtering. Skip large constant bands.
    const top = Math.max(230, Math.floor(Math.min(...peaks.map(([, y, r]) => y - 1.27 * r))) - 24)
    const bottom = base + 45 + 24
    const rows = bottom - top
    const start = (top - 230) * width
    const source = new Uint32Array(c.getImageData(0, 0, width, height).data.buffer)
    for (let i = 0; i < width * rows; i++) out[i] = source[sourcePixel[start + i]]
    const cropped = layer(width, rows)
    cropped.putImageData(result, 0, 0, 0, 0, width, rows)
    return { canvas: cropped.canvas, bottom }
  }
  const far = bank(
    [
      [-20, 442, 72],
      [57, 457, 70],
      [161, 448, 51],
      [221, 437, 42],
      [295, 436, 66],
      [393, 430, 74],
    ],
    472,
  )
  const high = bank(
    [
      [-9, 351, 83],
      [56, 334, 61],
      [100, 379, 59],
      [43, 407, 65],
      [130, 438, 50],
      [202, 464, 46],
      [311, 461, 63],
      [394, 434, 69],
    ],
    498,
  )
  const near = bank(
    [
      [-12, 444, 77],
      [75, 471, 62],
      [133, 500, 43],
      [239, 488, 55],
      [322, 488, 68],
      [390, 466, 81],
    ],
    525,
  )

  // Release scratch backing stores now. Mobile Safari may retain them
  // until the next collection, even while the renderer uploads textures.
  for (const layer of [grain, noise, c]) layer.canvas.width = 0

  // Blades spring from permanent roots along the same slope as the turf.
  const hill = layer(w + 24, 150)
  const ground = (x) => 621 - 0.225 * x + Math.sin(x / 55) * 2.5
  const greens = ['#15442a', '#286234', '#41822a', '#72a92c', '#acd430', '#d0e735']
  const tufts = greens.map(() => [])
  for (let x = -12; x < w + 12; x++) {
    const y = ground(x) - 490
    hill.fillStyle = gradient(hill, y - 5, 61, ['#b7df39', '#69a526', '#36732f', '#14462a'])
    hill.fillRect(x + 12, y, 1, 150)
  }
  for (let i = 0; i < 1300; i++) {
    const x = rand() * (w + 22) - 11,
      depth = rand() ** 2 * 80
    const y = ground(x) + depth
    if (y > h + 17) continue
    const tone = Math.min(5, Math.max(0, Math.floor(3.5 - depth / 14 + rand() * 3)))
    tufts[tone].push({ x, y, length: 4 + rand() * 13, tilt: rand() * 7 - 4 })
  }
  hill.translate(12, -490)
  for (let i = greens.length - 1; i >= 0; i--) {
    hill.fillStyle = greens[i]
    hill.beginPath()
    for (const { x, y, length, tilt } of tufts[i]) {
      const dx = tilt + length * 0.22
      hill.moveTo(x - 1.2, y)
      hill.quadraticCurveTo(x + dx / 4, y - length * 0.63, x + dx, y - length)
      hill.lineTo(x + 1.2, y)
    }
    hill.fill()
  }

  // A tiny sprout peeks out of the desktop corner.
  const top = 17
  sky.fillStyle = '#70dc42'
  sky.fillRect(335, top - 5, 2, 7)
  sky.fillRect(330, top - 6, 5, 3)
  sky.fillRect(337, top - 8, 6, 4)
  sky.fillStyle = '#edfbd2'
  sky.fillRect(330, top, 12, 9)
  sky.fillRect(328, top + 2, 16, 5)
  sky.fillStyle = '#193b46'
  sky.fillRect(332, top + 3, 2, 3)
  sky.fillRect(338, top + 3, 2, 3)

  return {sky:sky.canvas,far,high,near,meadow:hill.canvas}
}\n