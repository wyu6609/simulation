import * as THREE from 'three'
import { roundedRect, imageReady, fontReady } from './canvasCompat.js'

export function texture(width, height, artist, pixel = false) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  artist(canvas.getContext('2d'), width, height)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  if (pixel) map.magFilter = THREE.NearestFilter
  map.anisotropy = 4
  return map
}

function gradient(ctx, y, height, colors) {
  const fill = ctx.createLinearGradient(0, y, 0, y + height)
  colors.forEach((c, i) => fill.addColorStop(i / (colors.length - 1), c))
  return fill
}

function star(ctx, x, y, s, color) {
  ctx.fillStyle = color
  ctx.fillRect(x - s, y, 2 * s + 1, 1)
  ctx.fillRect(x, y - s, 1, 2 * s + 1)
}

// Coalesce time changes while the screen is outside every camera. The
// first pass to see it (including a mirror) gets the current minute.
export function bindDisplayClock(material, clock, paint) {
  let latest, dirty = false
  clock.onMinute(time => {
    latest = time
    dirty = true
  })
  material.onBeforeRender = () => {
    if (!dirty) return
    paint(latest)
    dirty = false
  }
  return { paintNow: material.onBeforeRender, invalidate() { dirty = true } }
}

function portrait(avatar, map) {
  function paint(ctx, w, h) {
    ctx.fillStyle = gradient(ctx, 0, h, ['#171f40', '#131932', '#1f2347'])
    ctx.fillRect(0, 0, w, h)
    const light = ctx.createRadialGradient(840, 200, 60, 840, 200, 470)
    light.addColorStop(0, '#445996')
    light.addColorStop(1, '#33246100')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#93a7ef15'
    for (let i = 0; i < w; i += 36) ctx.fillRect(i, 0, 1, h)
    for (let i = 0; i < h; i += 36) ctx.fillRect(0, i, w, 1)
    for (let i = 0; i < 26; i++) {
      const x = 545 + ((i * 207) % 515),
        y = (i * 181) % 450
      star(ctx, x, y, i % 5 === 1 ? 6 : 2, '#c1d8ffb3')
    }
    ctx.save()
    ctx.beginPath()
    ctx.arc(832, 224, 164, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = gradient(ctx, 60, 330, ['#b7dfff', '#73a8fb', '#8b85ee'])
    ctx.fillRect(660, 55, 344, 340)
    ctx.imageSmoothingEnabled = false
    if (avatar) ctx.drawImage(avatar, 662, 54, 340, 340)
    else {
      ctx.font = '700 120px "IBM Plex Mono", monospace'
      ctx.fillStyle = '#191d42'
      ctx.fillText('WY', 760, 261)
    }
    ctx.restore()
    ctx.strokeStyle = '#bdecff'
    ctx.lineWidth = 5
    ctx.stroke()
    ctx.fillStyle = '#a7d9ff'
    ctx.font = '400 29px Silkscreen, monospace'
    ctx.fillText('> HELLO WORLD', 70, 106)
    ctx.fillStyle = '#fff8e7'
    ctx.font = '700 92px "IBM Plex Mono",monospace'
    ctx.letterSpacing = '-6px'
    ctx.fillText('William Yu', 65, 205)
    const end = ctx.measureText('William Yu').width + 76
    ctx.fillStyle = '#86cfff'
    ctx.fillRect(end, 190, 15, 15)
    ctx.letterSpacing = '0px'
    ctx.fillStyle = '#d4d9fa'
    ctx.font = '500 38px "IBM Plex Mono",monospace'
    ctx.fillText('Software Engineer', 72, 266)
    ctx.fillStyle = '#448aca'
    ctx.fillRect(72, 312, 342, 65)
    ctx.fillStyle = '#95dcff'
    ctx.fillRect(72, 306, 342, 65)
    ctx.fillStyle = '#141b3b'
    ctx.font = '700 31px "IBM Plex Mono",monospace'
    ctx.fillText('View portfolio', 93, 349)
    ctx.fillRect(368, 327, 23, 5)
    ctx.fillRect(386, 327, 5, 23)
    for (let i = 0; i < 5; i++) ctx.fillRect(381 - 4 * i, 332 + 4 * i, 6, 6)
  }
  paint(map.image.getContext('2d'), map.image.width, map.image.height)
  map.needsUpdate = true
}

// Draw at the portrait screen's native aspect, independent of the game buffer.
// Clouds, sky and meadow are painted once, then sampled by the monitor shader.
function wallpaper(clock, face, time) {
  const w = 360,
    h = 640
  const layer = (width, height, willReadFrequently = false) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas.getContext('2d', { willReadFrequently })
  }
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
  // Supersample only the minute-updated strip. Keep the desktop layout in
  // wallpaper pixels so the clock and icons stay the same size in the scene.
  const density = 4
  const bar = layer(w * density, 17 * density)
  bar.scale(density, density)
  const taskbar = layerMap(bar.canvas)
  taskbar.value.anisotropy = 4
  function paintClock(time) {
    bar.clearRect(0, 0, w, 17)
    bar.fillStyle = '#111a2be8'
    bar.fillRect(0, 0, w, 17)
    const icons = [
      '#36bdf7',
      '#c4d6ff',
      '#ffc253',
      '#2adac5',
      '#b68fff',
      '#ec6567',
      '#70b3ff',
      '#84c56e',
      '#ff8132',
    ]
    icons.forEach((color, i) => {
      bar.fillStyle = color
      bar.beginPath()
      roundedRect(bar,120 + i * 14, 4, 8, 8, i % 2 ? 4 : 1.5)
      bar.fill()
      bar.fillStyle = '#fff9'
      bar.fillRect(122 + i * 14, 6, 4, 2)
    })
    bar.fillStyle = '#ffffff'
    bar.font = '700 6px "IBM Plex Mono", monospace'
    bar.textAlign = 'right'
    // Leave a gap after the tray even with a two-digit hour.
    bar.fillText(time, w - 3, 11)
    for (let i = 0; i < 4; i++) bar.fillRect(w - 51 + i * 2, 11 - i, 1, i + 1)
    bar.fillRect(w - 40, 7, 6, 4)
    taskbar.value.needsUpdate = true
  }
  const displayClock = bindDisplayClock(face, clock, paintClock)
  displayClock.paintNow()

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

  // Keep the painted layers on the GPU. The shader moves each cloud
  // bank independently and bends the grass most at the tips. Only the
  // small clock strip needs a fresh upload once per minute.
  function layerMap(canvas) {
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    return { value: map }
  }
  const uniforms = {
    sky: layerMap(sky.canvas),
    farBank: layerMap(far.canvas),
    middleBank: layerMap(high.canvas),
    nearBank: layerMap(near.canvas),
    meadow: layerMap(hill.canvas),
    taskbar,
    time,
  }
  // Bake the crop rectangles into the shader. Keep coordinates and their
  // derivatives in the original wallpaper pixels for every device.
  const crop = bank => `vec2(${h - bank.bottom}., ${bank.canvas.height}.)`
  face.setValues({
    uniforms,
    vertexShader: `
      uniform float time;
      varying vec2 coord;
      varying vec4 drift;
      void main() {
        coord = uv;
        // All four offsets are uniform across the monitor, even up close.
        drift = vec4(18., 33., 43., 1.6) * sin(time * vec4(.11, .14, .19, 2.8));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 coord;
      varying vec4 drift;
      uniform float time;
      uniform sampler2D sky, farBank, middleBank, nearBank, meadow, taskbar;
      vec3 paint(vec3 background, vec4 layer) {
        return mix(background, layer.rgb, layer.a);
      }
      vec4 cloud(sampler2D bank, vec2 p, float shift, vec2 crop, vec2 dx, vec2 dy) {
        vec2 size = vec2(456., crop.y);
        vec2 uv = vec2(p.x + 48. - shift, p.y - crop.x) / size;
        return textureGrad(bank, uv, dx / size, dy / size);
      }
      void main() {
        vec2 p = coord * vec2(360., 640.);
        float lift = drift.w * smoothstep(592., 620., p.y);
        vec3 color = texture2D(sky, vec2(coord.x, (p.y + lift - 128.) / 512.)).rgb;
        // Use explicit gradients for correct mip selection at layer edges.
        // At long range the coarse mip levels can extend into the clear gutter.
        vec2 dx = dFdx(p), dy = dFdy(p);
        bool distant = max(dot(dx, dx), dot(dy, dy)) > 64.;
        if (p.y < 410. || distant) {
          color = paint(color, cloud(farBank, p, drift.x, ${crop(far)}, dx, dy));
          color = paint(color, cloud(middleBank, p, drift.y, ${crop(high)}, dx, dy));
          color = paint(color, cloud(nearBank, p, drift.z, ${crop(near)}, dx, dy));
        }
        float wind = sin(time * 3.3 - p.x / 39.) + .38 * sin(time * 5. - p.x / 18.);
        float tip = smoothstep(-20., 12., p.y - (19. + .225 * p.x));
        vec2 field = vec2(p.x + 12. - 6. * wind * tip, p.y) / vec2(384., 150.);
        vec2 fx = dFdx(field), fy = dFdy(field);
        if (p.y < 150. || distant) color = paint(color, textureGrad(meadow, field, fx, fy));
        if (p.y < 17.) {
          vec2 size = vec2(360., 17.);
          color = paint(color, textureGrad(taskbar, p / size, dx / size, dy / size));
        }
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }
    `,
  })
  face.needsUpdate = true
  return displayClock.invalidate
}

export async function displays(clock) {
  const avatar = new Image()
  avatar.src = import.meta.env.BASE_URL + 'avatar.webp'
  const ready = Promise.allSettled([
    imageReady(avatar),
    fontReady('700 40px "IBM Plex Mono"',document.fonts),
    fontReady('500 24px "IBM Plex Mono"',document.fonts),
    fontReady('400 25px Silkscreen',document.fonts),
  ])
  // Start the other material requests before painting. Neither a slow
  // avatar nor a webfont request should hold up an apartment load.
  await Promise.resolve()
  const time = { value: 0 }
  const face = new THREE.ShaderMaterial()
  let refreshClock
  // The secondary monitor may never be submitted on a narrow screen or
  // during a garage visit. Defer cloud painting and pixel readbacks until
  // its first real draw. wallpaper installs the regular minute handler.
  face.onBeforeRender = () => {
    refreshClock = wallpaper(clock, face, time)
  }
  const main = texture(1080, 450, () => {})
  let complete = false, dirty = true
  ready.then(() => {
    complete = dirty = true
    refreshClock?.()
  })
  return {
    main, portrait: face,
    bindMain(material) {
      material.onBeforeRender = () => {
        if (!dirty) return
        portrait(complete && avatar.naturalWidth ? avatar : null, main)
        dirty = false
      }
    },
    update(seconds) { time.value = seconds },
  }
}
