import * as THREE from 'three'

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

function portrait(avatar) {
  return texture(1080, 450, (ctx, w, h) => {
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
  })
}

// The portrait display is a tiny pixel landscape and a local clock.
// Keep the static background cached. Only upload a new clock when the minute changes.
function clockFace() {
  const landscape = texture(
    216,
    384,
    (ctx, w, h) => {
      ctx.fillStyle = gradient(ctx, 0, 280, ['#282050', '#5257a3', '#bc80be', '#ffb1a3', '#ffdb9c'])
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 90; i++)
        star(ctx, (i * i * 13 + 5 * i + 37) % 215, (i * 109) % 173, i % 11 === 0 ? 2 : 0, '#fff4e3')
      for (let i = 0; i < 18; i++) {
        ctx.fillStyle = i % 3 ? '#fec8cb9a' : '#fff1d89e'
        const x = ((i * 97) % 242) - 26,
          y = 132 + ((i * 29) % 74)
        ctx.fillRect(x, y, 36 + ((i * 7) % 40), 2)
        ctx.fillRect(x + 10, y - 2, 21, 2)
      }
      ctx.fillStyle = '#fff6c9'
      for (let y = -30; y <= 30; y++) {
        const a = Math.round(Math.sqrt(900 - y * y))
        ctx.fillRect(117 - a, 178 + y, a * 2, 1)
      }
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = ['#c177a3', '#915e99', '#564983', '#353167'][i]
        for (let x = 0; x < w; x++) {
          const height =
            188 +
            17 * i +
            Math.round(
              10 * Math.sin(x * 0.049 + i * 1.4) +
                4 * Math.cos(x * 0.14 + i) +
                (x % 3) +
                Math.min(x, w - x) * 0.21,
            )
          ctx.fillRect(x, height, 1, 320 - height)
        }
      }
      ctx.fillStyle = gradient(ctx, 267, 117, ['#f4a2af', '#795f9f', '#3e3578'])
      ctx.fillRect(0, 267, w, 117)
      for (let i = 0; i < 170; i++) {
        const y = 267 + ((i * 23) % 114)
        ctx.fillStyle = i % 2 === 0 ? '#ffc4a2' : '#ffe2ad'
        ctx.fillRect(117 + Math.round(Math.sin(i * 19.14) * (y - 248) * 0.22) - (i % 12), y, 1 + (i % 19), 1)
        ctx.fillStyle = '#57468698'
        ctx.fillRect((i * 71) % 216, y + 1, 3 + (i % 30), 1)
      }
      function pine(x, y, size) {
        ctx.fillRect(x - 1, y - size, 3, size + 20)
        for (let j = 1; j < size; j += 2) {
          const b = Math.floor(j * 0.18 + Math.sin(j * 0.45) * 1.7)
          ctx.fillRect(x - b, y - size + j, b * 2 + 1, 3)
        }
      }
      for (let layer = 0; layer < 2; layer++) {
        ctx.fillStyle = layer ? '#151632' : '#292459'
        for (let x = 0; x < 230; x += 4) {
          const y = 270 + layer * 64 + Math.round(Math.min(x * 0.8, (216 - x) * 0.61))
          ctx.fillRect(x, y, 4, h - y)
          if (x < 69 || x > 156 || layer) pine(x, y, 9 + ((x * 19) % 38))
        }
      }
      pine(10, 319, 120)
      pine(205, 300, 87)
      pine(183, 308, 63)
    },
    true,
  )
  const face = texture(648, 1152, () => {}, true)
  const ctx = face.image.getContext('2d')
  const zone = { timeZone: 'America/New_York' }
  const clock = new Intl.DateTimeFormat('en-GB', {
    ...zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const calendar = new Intl.DateTimeFormat('en-US', { ...zone, weekday: 'short', month: 'short', day: 'numeric' })
  let previous = -1
  function update() {
    const minute = Math.floor(Date.now() / 60000)
    if (minute === previous) return
    previous = minute
    const now = new Date()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(landscape.image, 0, 0, 648, 1152)
    ctx.textAlign = 'center'
    ctx.shadowColor = '#1e205a'
    ctx.shadowOffsetY = 7
    ctx.fillStyle = '#fff7e0'
    ctx.font = '700 156px "IBM Plex Mono",monospace'
    ctx.fillText(clock.format(now), 324, 230)
    ctx.font = '400 44px Silkscreen,monospace'
    ctx.fillText(calendar.format(now).replaceAll(',', ''), 324, 310)
    face.needsUpdate = true
  }
  update()
  return { face, update }
}

export async function displays() {
  const avatar = new Image()
  avatar.src = import.meta.env.BASE_URL + 'avatar.webp'
  await Promise.allSettled([
    avatar.decode(),
    document.fonts.load('700 40px "IBM Plex Mono"'),
    document.fonts.load('500 24px "IBM Plex Mono"'),
    document.fonts.load('400 25px Silkscreen'),
  ])
  const { face, update } = clockFace()
  return { main: portrait(avatar.naturalWidth ? avatar : null), portrait: face, update }
}
