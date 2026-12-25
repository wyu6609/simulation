// Source art for the pre-rendered layers. All canvases share the same
// deterministic sequence so the skyline, windows and spire line up.
export function paintSkyline() {
  const TAU = Math.PI * 2, SUN = 0.308
  function bitmap(width, height) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas.getContext('2d')
  }

  function rectangle(ctx, color, x, y, w, h) {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }

  function cloudBanks(random) {
    const width = 3072,
      horizon = 768,
      unit = width / TAU
    const ctx = bitmap(width, horizon + 32)
    const rect = (...args) => rectangle(ctx, ...args)
    const sx = width / 2 + Math.round(SUN * unit)
    // Build each bank of clouds from overlapping pixel ellipses. Layering the
    // same lobes at successively higher offsets leaves stepped, sunlit edges.
    function cloud(x, elevation, w, h, colors) {
      const y = horizon - elevation
      const lobes = [
        [0, 0, 0.49, 0.08],
        [-0.09, -0.13, 0.3, 0.24],
      ]
      for (let i = 0; i < 34; i++) {
        const p = random() - 0.5
        const r = (0.15 + random() * 0.5) * Math.max(0.08, 1 - 4 * p * p)
        lobes.push([p, -r * 0.62, 0.024 + 0.17 * r, r * 0.72])
      }
      colors.forEach((color, layer) => {
        for (const [dx, dy, rx, ry] of lobes) {
          const hh = ry * h * (1 - 0.082 * layer)
          const cy = y + dy * h - layer * (1 + h * 0.045)
          const cx = x + dx * w + Math.sign(x - sx) * layer * rx * w * 0.058
          for (let j = Math.ceil(-hh); j <= hh; j++) {
            const radius = rx * w * Math.sqrt(1 - (j / hh) ** 2)
            rect(color, cx - radius, cy + j, radius * 2, 1)
          }
        }
      })
      if (h > 21) {
        for (const [dx, dy, rx, ry] of lobes.slice(3, 15)) {
          const cx = x + dx * w,
            cy = y + (dy - ry * 0.2) * h
          rect('#ff9b9566', cx - rx * w, cy, 1.8 * rx * w, 1)
          rect('#ffb58866', cx, cy + 1, rx * w * 0.55, 1)
        }
      }
      for (let i = 0; i < 18; i++) {
        rect(
          colors[i % 2],
          x + (random() - 0.64) * w,
          y + random() * 0.38 * h,
          (random() * 0.19 + 0.015) * w,
          1 + random(),
        )
      }
    }
    const gold = ['#ffdf89', '#ffb47a', '#ff927f']
    const pink = ['#ffd68e', '#ffa182', '#ec758b', '#c26490']
    const mauve = ['#ffb18c', '#fa878e', '#be6396', '#8a5a9b']
    for (let i = 0; i < 64; i++) {
      const x = random() * width
      if (Math.abs(x - width / 2) < 540) continue
      const h = random() * 260
      cloud(x, 35 + h, 80 + random() * 260, 12 + 0.21 * h, h > 135 ? mauve : pink)
    }
    const bank = (dx, ...args) => cloud(width / 2 + dx, ...args)
    bank(-425, 53, 284, 23, gold)
    bank(-323, 115, 253, 52, pink)
    bank(-69, 61, 232, 17, gold)
    bank(90, 79, 136, 7, gold)
    bank(242, 60, 220, 22, gold)
    bank(335, 127, 261, 47, pink)
    bank(-45, 126, 101, 10, pink)
    bank(-96, 179, 302, 37, mauve)
    bank(-360, 194, 290, 75, mauve)
    bank(210, 218, 249, 44, mauve)
    bank(453, 183, 299, 61, mauve)
    bank(95, 319, 483, 40, mauve)
    return ctx.canvas
  }

  function island(random, layer) {
    const width = 4096,
      height = 256,
      base = height - 5
    const ctx = bitmap(width, height)
    const rect = (...args) => rectangle(ctx, ...args)
    const cx = width / 2
    const sx = cx + Math.round((SUN * width) / TAU)
    const shades = [
      ['#b77391', '#e49895', '#cf8497', '#f59e88'],
      ['#675681', '#a06486', '#7c5c89', '#c4778e'],
      ['#414572', '#535488', '#524777', '#976088'],
    ][layer]
    const side = ['#fdaf8e', '#e28d87', '#ad7388'][layer]
    const glint = ['#ffbd8b', '#ffb084', '#ffd095'][layer]
    function tower(x, w, h, tier) {
      const y = base - h,
        lit = Math.floor(w * (0.18 + random() * 0.31))
      const left = x > sx,
        face = left ? x + lit : x
      const color = shades[Math.floor(random() * 4)]
      const pitch = random() < 0.6 ? 3 : 4
      const light = left ? x : x + w - lit
      if (tier) {
        rect(color, x + 3, y - 5, w - 6, 7)
        rect(color, x + 6, y - 8, w - 12, 7)
      }
      if (random() < 0.6) rect(color, x + w * 0.35, y - (tier ? 8 : 0) - random() * 12, 1, 14)
      rect(color, x, y, w, h)
      rect(side, light, y, lit, h)
      rect(glint, light + (left ? 0 : lit - 1), y + 1, 1, h - 2)
      rect(glint, x, y, w, 1)
      if (layer === 0) return
      if (random() < 0.3) {
        for (let i = 1; i < w - lit; i += 3) rect('#d990b23d', face + i, y + 1, 1, h)
      }
      for (let j = y + 2; j < base - 2; j += pitch) {
        rect('#24194a47', face, j, w - lit, 1)
        rect('#91487473', light, j, lit, 1)
        for (let i = 1; i < w - 1; i += 3) {
          const n = random()
          if (n < 0.32) rect(n < 0.14 ? '#ffe798' : '#ffac76', x + i, j, pitch - 2, 1)
        }
      }
    }
    for (let x = -10; x < width; ) {
      const w = Math.floor(11 + random() * (layer === 0 ? 27 : 18))
      const h = [28, 35, 13][layer] + Math.floor(random() ** 1.7 * [46, 57, 31][layer])
      tower(x, w, h, w > 16 && random() < 0.35)
      x += w + Math.floor(random() * 8) - 4
    }
    rect(shades[0], 0, base - 13, width, 18)
    if (layer === 1) {
      // One World Trade Center: changing triangular facets, roof parapet, spire.
      const x = cx - 160,
        y = base - 151
      for (let i = 0; i <= 151; i++) {
        const r = Math.round(12 + i * 0.07)
        const mid = Math.round(-11 + i * 0.2)
        rect('#60568a', x - r, y + i, 2 * r, 1)
        rect(i % 3 ? '#916e9c' : '#ae789a', x - r, y + i, r + mid, 1)
        rect(i % 3 ? '#f0988d' : '#ffbf84', x - mid + 7, y + i, Math.max(0, r + mid - 7), 1)
        rect('#ffc282', x + r, y + i, 1, 1)
        if (i % 2 === 0) rect('#ffd392', x - r + random() * r, y + i, 2, 1)
      }
      rect('#685078', x - 8, y - 3, 17, 3)
      rect('#785379', x - 1, y - 30, 3, 28)
      rect('#5b4c83', x, y - 40, 1, 40)
      rect('#ffebaf', x + 1, y - 27, 1, 22)
      rect('#ffede9', x - 1, y - 40, 3, 2)
      tower(cx - 254, 25, 101, true)
      tower(cx - 205, 22, 79, false)
      tower(cx - 118, 32, 93, true)
      tower(cx - 67, 21, 118, false)
      tower(cx + 37, 30, 98, false)
      tower(cx + 317, 25, 115, true)
    }
    if (layer === 2) {
      for (let i = 0; i < 6; i++) {
        const x = cx - 222 + 34 * i
        const h = [59, 74, 85, 65, 53, 47][i]
        tower(x, 31, h, true)
        if (i === 2 || i === 3) {
          for (let j = 0; j < 12; j++) {
            const r = i === 2 ? Math.sqrt(144 - j * j) : 12 - j
            rect('#554775', x + 15 - r, base - h - 5 - j, r * 2, 1)
            rect('#de9595', x + 14 + r, base - h - 5 - j, 2, 1)
          }
        }
      }
      rect('#343461', 0, base - 4, width, 9)
      for (let i = 0; i < width; i += 4) rect('#ffc37a', i, base, random() * 3, 1)
    }
    return ctx.canvas
  }

  let seed = 143
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const layers = [cloudBanks(random), ...[0, 1, 2].map(i => island(random, i))]
  // Strip transparent rows above the artwork. Keep a blank gutter for
  // texture clamping and mip filtering above the tallest building.
  return layers.map((source, i) => {
    const height = [416, 112, 208, 112][i]
    const offset = source.height - height
    const top = source.getContext('2d').getImageData(0, 0, source.width, offset + 1)
    if (new Uint32Array(top.data.buffer).some(Boolean)) throw Error('Skyline crop clips the artwork')
    const ctx = bitmap(source.width, height)
    ctx.drawImage(source, 0, -offset)
    return ctx.canvas
  })
}
