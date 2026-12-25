// Adapted for first-person use from William Yu's Pearl Garage model.
// https://github.com/wyu6609/pearl-garage/blob/main/src/model/driverFleece.js
import * as T from 'three'
import { grayscaleMap } from '../grayscaleMap.js'

const { sin, cos, PI } = Math
const round = (v) => Math.sign(v) * Math.abs(v) ** 0.84
export const fleece = 0xbcc2c5
export const trim = 0x989c9b
const zipper = 0x596164

// A small repeating swatch of marl yarn. Vary both individual loops and
// clusters of fibres so the knit still reads when the camera pulls away.
let swatch
export function fleeceMaterial() {
  if (!swatch) {
    const n = 256
    let seed = 571
    const noise = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5
    const yarn = Float32Array.from({ length: n * n }, noise)
    const pixels = new Uint8Array(n * n)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const loop = sin((PI * x) / 2 + 1.1 * cos((PI * y) / 3.2))
        const fine = yarn[y * n + x]
        const strand = yarn[(y >> 2) * n + (x >> 1)]
        const tuft = yarn[(y >> 3) * n + (x >> 3)]
        const value = T.MathUtils.clamp(
          Math.round(189 + 108 * fine + 109 * strand + 50 * tuft + 17 * loop),
          58,
          255,
        )
        pixels[y * n + x] = value
      }
    swatch = new T.DataTexture(pixels, n, n, T.RedFormat)
    swatch.wrapS = swatch.wrapT = T.RepeatWrapping
    swatch.generateMipmaps = true
    swatch.minFilter = T.LinearMipmapLinearFilter
    swatch.magFilter = T.LinearFilter
    swatch.needsUpdate = true
  }
  const cloth = new T.MeshStandardMaterial({
    name: 'Heather gray fleece',
    map: swatch,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.97,
  })
  cloth.onBeforeCompile = grayscaleMap
  return cloth
}

// Unwrap both halves of a sleeve without a jump at the seam. Use the
// segment length in metres when the arm rig normalizes its local Y axis.
export function knitSleeve(geometry, columns) {
  const p = geometry.attributes.position
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    uv[2 * i] = 1 - Math.abs((2 * (i % columns)) / columns - 1)
    uv[2 * i + 1] = p.getY(i) / 0.204
  }
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
}

// Height above the hips, half depth, half width, spine offset and fold shade (mm).
const rows = [
  [-40, 0, 0],
  [-36, 135, 187],
  [-27, 135, 187],
  [-19, 133, 186],
  [7, 129, 181],
  [25, 124, 171],
  [40, 115, 162, -2, 0.8],
  [54, 120, 168],
  [80, 116, 164],
  [148, 111, 158],
  [240, 112, 165, -2],
  [367, 117, 183, -6],
  [456, 118, 195, -6],
  [498, 110, 202, -3],
  [532, 95, 186],
  [555, 80, 142],
  [578, 66, 92],
  [581, 0, 0],
]

function wovenLabel(front) {
  const geometry = new T.PlaneGeometry(1, 1, 12, 3)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const z = 68 + 69 * uv.getX(i)
    const y = 383 + 24 * uv.getY(i) + 0.055 * (z - 68)
    position.setXYZ(i, ...front(y, z, 3).map((v) => v * 0.001))
  }
  geometry.computeVertexNormals()
  const mat = new T.MeshStandardMaterial({ color: 0x1b2044, roughness: 0.92, side: T.DoubleSide })
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 132
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#111525'
    ctx.fillRect(0, 0, 384, 132)
    for (const [i, shade] of ['#403985', '#81589c', '#d46c77', '#ee994b'].entries()) {
      ctx.fillStyle = shade
      ctx.fillRect(7, 7 + i * 13, 370, 13)
    }
    ctx.beginPath()
    ctx.moveTo(7, 66)
    for (const [x, y] of [
      [7, 37],
      [40, 28],
      [62, 34],
      [86, 20],
      [97, 28],
      [109, 24],
      [122, 38],
      [142, 44],
      [167, 28],
      [183, 31],
      [195, 15],
      [202, 24],
      [215, 19],
      [222, 27],
      [231, 22],
      [240, 36],
      [257, 42],
      [278, 34],
      [296, 38],
      [316, 24],
      [325, 28],
      [339, 19],
      [356, 32],
      [377, 26],
      [377, 66],
    ])
      ctx.lineTo(x, y)
    ctx.fillStyle = '#111525'
    ctx.fill()
    ctx.fillStyle = '#faf7eb'
    ctx.textAlign = 'center'
    ctx.font = 'bold 88px Georgia, serif'
    ctx.fillText('patagonia', 192, 103, 355)
    ctx.strokeStyle = '#788296'
    ctx.lineWidth = 2
    ctx.setLineDash([5, 4])
    ctx.strokeRect(4, 4, 376, 124)
    mat.color.setHex(0xffffff)
    mat.map = new T.CanvasTexture(canvas)
    mat.map.colorSpace = T.SRGBColorSpace
    mat.map.anisotropy = 4
  }
  const patch = new T.Mesh(geometry, mat)
  patch.name = 'Patagonia chest patch'
  return patch
}

export function makeFleece(material) {
  const points = [],
    colors = [],
    indices = [],
    uv = []
  const tint = new T.Color()
  function panel(color, n, m, sample, wrap = false, width = 0) {
    const start = points.length / 3,
      cols = wrap ? n : n + 1
    tint.setHex(color)
    for (let j = 0; j <= m; j++)
      for (let i = 0; i < cols; i++) {
        const [x, y, z, k = 1] = sample(i / n, j / m)
        points.push(x / 1000, y / 1000, z / 1000)
        const around = wrap ? 1 - Math.abs((2 * i) / n - 1) : i / n
        uv.push(width ? around * width : z / 204, y / 204)
        colors.push(tint.r * k, tint.g * k, tint.b * k)
        if (i === n || j === m) continue
        const a = start + j * cols + i,
          b = start + j * cols + ((i + 1) % cols)
        indices.push(a, b, a + cols, b, b + cols, a + cols)
      }
  }
  panel(
    fleece,
    64,
    rows.length - 1,
    (u, v) => {
      const [y, d, w, x = 0, k = 1] = rows[Math.round(v * (rows.length - 1))]
      const a = u * 2 * PI
      return [x - d * round(cos(a)), y, w * round(sin(a)), k]
    },
    true,
    2.35,
  )

  // Sample the actual chest surface for the quilting, pocket welts and label.
  function front(y, z, raise = 0) {
    const index = rows.findIndex((r) => r[0] >= y)
    const a = rows[index - 1],
      b = rows[index],
      t = (y - a[0]) / (b[0] - a[0])
    const at = (k) => T.MathUtils.lerp(a[k] || 0, b[k] || 0, t)
    const depth = at(1) * (1 - Math.min(1, Math.abs(z) / at(2)) ** (2 / 0.84)) ** 0.42
    return [at(3) - depth - raise, y, z]
  }

  const bottom = -26
  const top = 515
  panel(
    trim,
    48,
    1,
    (u, v) => [-136 * round(cos(2 * PI * u)), bottom - 9 + 10 * v, 188 * round(sin(2 * PI * u))],
    true,
    2.35,
  )
  panel(trim, 6, 90, (u, v) => front(bottom + (top - bottom) * v, 18 * u - 9, 2 + 2 * sin(PI * u)))
  panel(zipper, 2, 90, (u, v) => front(bottom + (top - bottom) * v, 5 * u - 2.5, 5))
  panel(0x363c3e, 2, 4, (u, v) => front(top - 28 + 28 * v, 9 * u - 4.5, 9))
  panel(0x858a8b, 3, 3, (u, v) => front(top - 10 + 12 * v, 12 * u - 6, 11))
  for (const side of [-1, 1]) {
    const pocket = (u, v, lift) => front(56 + 148 * v, side * (135 - 28 * v + u * 12), lift)
    panel(trim, 4, 24, (u, v) => pocket(u, v, 2 + 2 * sin(PI * u)))
    panel(zipper, 2, 24, (u, v) => pocket(0.39 + 0.22 * u, v, 5))
    panel(0x545959, 1, 3, (u, v) => pocket(0.24 + 0.52 * u, 0.88 + 0.12 * v, 6))
    // Raglan seams sweep from the collar towards the underarm.
    panel(0xb0b5ba, 2, 22, (u, v) => front(396 + 155 * v, side * (164 - 78 * v ** 1.8 + 3 * u), 2))
  }

  function finish(name) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    points.length = colors.length = indices.length = uv.length = 0
    const mesh = new T.Mesh(geometry, material)
    mesh.name = name
    return mesh
  }
  const jacket = finish('Driver full-zip fleece')
  jacket.add(wovenLabel(front))

  // The stand collar appears only in the mirror, clear of the downward POV.
  panel(0x33383b, 18, 12, (u, v) => {
    const a = 2 * u - 1
    const y = 514 + v * (58 + 5 * a * a)
    const z = a * (3 + 42 * v)
    return front(y, z, 6 + 8 * v * v)
  })
  for (const s of [-1, 1]) {
    const collar = (u, v, inset = 0) => {
      const opening = 0.035 + v * (s > 0 ? 0.57 : 0.32)
      const angle = opening + (PI - opening) * u
      const fold = s > 0 ? Math.pow(1 - u, 8) * v * v : 0
      return [
        -(105 - 6 * v - inset) * cos(angle) - 22 * fold,
        top - 5 + (1 - cos(angle)) * 17 + v * (92 - 7 * u) - 25 * fold,
        s * (96 + 6 * v - inset) * sin(angle),
        0.95 + 0.05 * v,
      ]
    }
    panel(fleece, 32, 6, collar, false, 1.48)
    panel(0x85898c, 32, 6, (u, v) => collar(u, v, 5), false, 1.48)
    panel(trim, 32, 2, (u, v) => collar(u, 1 + 0.012 * sin(PI * v), 5 * v), false, 1.48)
    panel(trim, 32, 1, (u, v) => collar(u, 0.955 + 0.045 * v, -0.65), false, 1.48)
    panel(zipper, 2, 12, (u, v) => collar(0.012 * u, v, -0.8))
    panel(zipper, 1, 12, (u, v) => collar(0, v, 5 * u))
  }
  const collar = finish('Fleece collar')
  collar.layers.set(1)
  jacket.add(collar)
  return jacket
}
