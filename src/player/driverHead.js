// Adapted from William Yu's Pearl Garage driver for the apartment mirror.
// https://github.com/wyu6609/pearl-garage/blob/main/src/model/driverHead.js
import * as T from 'three'
import { distantGrid, finishSurface } from '../companionLod.js'

// Sculpt in millimetres relative to the bridge of the nose. The meshes
// share a vertex colour palette so even tiny details batch by finish.
export function* sculptDriverHead() {
  const { sin, cos, PI, abs, exp } = Math
  const mix = T.MathUtils.lerp
  const soft = T.MathUtils.smoothstep
  const vec = (p) => new T.Vector3(...p)
  const palette = new Map()
  function paint(hex) {
    if (!palette.has(hex)) palette.set(hex, new T.Color(hex))
    return palette.get(hex)
  }
  const scratch = new T.Color()
  const skin = 0xd99e7e
  const batches = new Map()
  const distant = []
  function sheet(nx, ny, point, color, finish = 'matte') {
    if (!batches.has(finish)) batches.set(finish, { points: [], colors: [], ids: [] })
    const { points, colors, ids } = batches.get(finish)
    // Build a second index range for a small distant portrait. Sample
    // the original surface, preserving normals, colors and the seam.
    if (finish === 'matte') distantGrid(distant, points.length / 3, nx, ny, nx >= 16 ? 2 : 1, ny >= 16 ? 2 : 1)
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const k = points.length / 3
        const u = i / nx,
          v = j / ny
        const p = point(u, v)
        points.push(...p)
        const tint = typeof color === 'function' ? color(u, v, ...p) : color
        const c = tint.isColor ? tint : paint(tint)
        colors.push(c.r, c.g, c.b)
        if (i < nx && j < ny) ids.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1)
      }
    }
  }
  function oval(color, [x, y, z], [a, b, c], n = 10, finish) {
    sheet(
      n,
      n / 2,
      (u, v) => {
        const phi = (v - 0.5) * PI,
          theta = u * 2 * PI
        return [x - a * cos(theta) * cos(phi), y + b * sin(phi), z + c * sin(theta) * cos(phi)]
      },
      color,
      finish,
    )
  }
  function strand(color, pts, radius, steps, finish, sides = 6) {
    const curve = new T.CatmullRomCurve3(pts.map(vec))
    const frames = curve.computeFrenetFrames(steps, false)
    const centers = curve.getSpacedPoints(steps)
    sheet(
      sides,
      steps,
      (u, v) => {
        const t = u * 2 * PI
        const r = typeof radius === 'function' ? radius(v) : radius
        const idx = Math.round(v * steps)
        return centers[idx]
          .clone()
          .addScaledVector(frames.normals[idx], r * cos(t))
          .addScaledVector(frames.binormals[idx], r * sin(t))
          .toArray()
      },
      color,
      finish,
    )
  }

  // Each cross section records height, temple width, front and back depth.
  const profile = [
    [-116, 1, 23, 24],
    [-114, 17, 6, 49],
    [-108, 34, 0, 74],
    [-96, 49, -2, 96],
    [-82, 61, -2, 119],
    [-65, 68, -5, 142],
    [-52, 71, -6, 158],
    [-38, 74, -5, 168],
    [-19, 77, -5, 176],
    [0, 77, -3, 179],
    [14, 78, -5, 181],
    [32, 77, -4, 182],
    [54, 76, 0, 179],
    [73, 71, 9, 171],
    [88, 61, 20, 157],
    [99, 46, 38, 141],
    [106, 26, 56, 117],
    [109, 1, 84, 86],
  ]
  function section(y) {
    let i = 1
    while (i < profile.length - 1 && profile[i][0] < y) i++
    const a = profile[i - 1],
      b = profile[i],
      t = (y - a[0]) / (b[0] - a[0])
    return [1, 2, 3].map((j) => mix(a[j], b[j], t))
  }
  const bell = (x, scale) => exp(-((x / scale) ** 2))
  function contour(y, angle) {
    const [w, front, back] = section(y)
    const z = w * sin(angle),
      a = abs(z),
      edge = cos(angle)
    const h = 1 - soft(abs(y - 3), 48, 98)
    let x = mix(front, back, 0.5 * (1 - edge) ** (edge > 0 ? 1.18 + 0.17 * h : 1))
    if (edge > 0) {
      // An integrated nose, eye sockets, brow ridge, cheeks and chin.
      x += 2.2 * bell(y, 10) * bell(a - 32, 18) - 2.8 * bell(y - 18, 7) * bell(a - 31, 20)
      x -= 5 * bell(y + 21, 14) * bell(a - 40, 20)
      x -= bell(z, 8 + 4 * bell(y + 33, 12)) * (8 * bell(y + 16, 27) + 13 * bell(y + 33, 12))
      x -= 7.1 * bell(a - 12, 5) * bell(y + 38, 6) + 3 * bell(y + 69, 12) * bell(z, 22)
      x -= 3 * bell(y + 101, 10) * bell(z, 23)
    }
    return [x, y, z]
  }
  const face = (y, z, d = 0) => [contour(y, Math.asin(z / section(y)[0]))[0] - d, y, z]
  sheet(
    80,
    50,
    (u, v) => {
      const t = 2 * u - 1
      return contour(mix(-116, 109, v), PI * t * (0.37 + 0.63 * abs(t) ** 1.7))
    },
    (u, v, x, y, z) => {
      const cheek = bell(abs(z) - 43, 21) * bell(y + 28, 19)
      const beard = soft(-y, 64, 119)
      const eye = bell(abs(z) - 31, 18) * bell(y - 3, 13)
      return scratch
        .copy(paint(skin))
        .lerp(paint(0xc76b60), cheek * 0.45)
        .lerp(paint(0x643332), eye * 0.4)
        .lerp(paint(0x794c42), beard * 0.34)
        .multiplyScalar(1 - 0.18 * soft(abs(z), 48, 78) - 0.36 * soft(-y, 99, 116))
    },
  )
  oval(0x6f4b38, face(55, 13, 0.4), [0.7, 1.5, 1.55])
  const closed = []
  for (const s of [-1, 1]) {
    yield
    const pt = (y, z, d) => face(y, z * s, d)
    oval(0xd09173, [81, -10, s * 77], [14, 25, 9], 16)
    oval(0xab6755, [79, -9, s * 83.4], [8.7, 15.5, 3])
    strand(
      0xe4ab89,
      [
        [71, -13, 84 * s],
        [71, 2, s * 85],
        [79, 9, 85 * s],
        [89, 4, s * 83],
        [89, -13, s * 82],
      ],
      1.9,
      11,
    )
    oval(0x663530, pt(-41, 10, 1), [1.45, 1.3, 3.25])
    const brow = (u, v) =>
      pt(18.5 + 6 * sin(PI * u) - u + v * (0.6 + 7.4 * sin(PI * u) ** 0.5), 10 + 50 * u, 1.5)
    sheet(14, 3, brow, 0x332727)
    // The lids taper over the outer edge of each iris.
    const eye = (u, v) => {
      const width = sin(PI * u)
      return pt(
        (v - 0.46) * 10.6 * width ** 0.7 + 2 * u - 1.4,
        16 + 31 * u,
        0.45 + 3.3 * width * sin(v * PI),
      )
    }
    const moving = () => batches.get('eyes').points.length
    sheet(
      24,
      10,
      eye,
      (u, v, x, y, z) => {
        const r = Math.hypot(abs(z) - 30.65, y - 0.7)
        return r < 3.4 ? 0x100f15 : r < 6.3 ? 0x3c251d : 0xf4dfd5
      },
      'eyes',
    )
    oval(0xffffff, pt(1.9, 31 + s * 1.8, 3.9), [0.7, 1.15, 1.15], 8, 'eyes')
    const edge = moving()
    strand(
      0x29191c,
      Array.from({ length: 11 }, (_, i) => eye(i / 10, 1)),
      (t) => 0.3 + sin(PI * t) * 0.85,
      12,
      'eyes',
    )
    // Fold the iris into the lid seam, retaining the thickness of the lash.
    const points = batches.get('eyes').points
    for (let i = closed.length; i < moving(); i += 3) {
      const z = points[i + 2]
      const u = T.MathUtils.clamp((abs(z) - 16) / 31, 0, 1)
      const y = 2 * u - 1.4 - 3.1 * sin(PI * u)
      if (i < edge) closed.push(...face(y, z, -0.6))
      else {
        const top = eye(u, 1)
        closed.push(face(y, z, 0.75)[0] + points[i] - top[0], y + points[i + 1] - top[1], z)
      }
    }
  }
  function smile(u, v) {
    const z = (u - 0.5) * 52
    const w = sin(u * PI)
    const y = -68 + 4 * (1 - w) + (v - 0.5) * (12 + 3 * bell(abs(z) - 7, 5)) * w ** 0.65
    return face(y, z, 0.6 + 1.7 * w + 1.1 * abs(2 * v - 1))
  }
  sheet(
    30,
    10,
    smile,
    (u, v) => {
      const w = sin(PI * u)
      if (v < 0.39 || v > 0.62 || w < 0.2) return v < 0.5 ? 0xca7d72 : 0xa65f56
      return w > 0.53 && v >= 0.49 ? 0xf6e4d8 : 0x652f30
    },
    'lips',
  )

  yield
  // Tapered sides and short irregular tufts across the crown.
  const cap = (u, v, extra = 0) => {
    const angle = (2 * u - 1) * PI
    const side = abs(angle)
    const peaks = 8 * bell(side - 0.84, 0.18) - 10 * bell(side - 1.3, 0.13)
    const start =
      75 -
      11 * soft(side, 0.03, 0.92) -
      55 * soft(side, 0.78, 1.26) -
      51 * soft(side, 1.76, 2.5) +
      peaks
    const y = mix(start, 109, sin(v * PI * 0.5))
    const [x, , z] = contour(y, angle)
    const lift = soft(y, 13, 105)
    const r = 1 + 4.5 * lift + extra
    const crown = soft(y, 79, 109)
    return [
      x - r * cos(angle) * (1 - crown),
      y + (11 + extra) * lift * crown,
      z + r * sin(angle) * (1 - crown),
    ]
  }
  sheet(68, 16, cap, (_, v) =>
    scratch.copy(paint(0x2d2726)).lerp(paint(0x0f0c0d), soft(v, 0, 0.38)),
  )
  let seed = 77
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 400; i++) {
    const u = rand(),
      v = rand() * 0.86
    const p = cap(u, v, 1 + 2.7 * rand())
    const left = cap(u - 0.008, v, -0.8),
      right = cap(u + 0.008, v, -0.8)
    const shade = rand() < 0.48 ? 0x1c1817 : 0x120f0f
    p[1] += 0.4 + 1.8 * rand()
    const { points, colors, ids } = batches.get('matte')
    const offset = points.length / 3
    points.push(...left, ...right, ...p)
    const { r, g, b } = paint(shade)
    colors.push(r, g, b, r, g, b, r, g, b)
    ids.push(offset, offset + 1, offset + 2)
  }
  yield
  const black = 0x141317,
    silver = 0xd0c4af
  strand(
    silver,
    [
      [-14, 12, -9],
      [-18, 14, 0],
      [-14, 12, 9],
    ],
    1.65,
    9,
    'steel',
  )
  for (const s of [-1, 1]) {
    const lens = [
      [-16, 12, 7.5 * s],
      [-15, 19, 19 * s],
      [-12, 22, 40 * s],
      [-7, 20, 64 * s],
      [-6, 14, 72 * s],
      [-5, 4, 71 * s],
      [-5, -15, 66 * s],
      [-9, -22, 57 * s],
      [-14, -24, 39 * s],
      [-17, -22, 23 * s],
      [-17, -14, 13 * s],
      [-17, 0, 9.5 * s],
      [-16, 12, 7.5 * s],
    ]
    for (const p of lens) p[0] += 2 + 2 * (Math.abs(p[2]) / 72) ** 2
    strand(silver, lens, 1.05, 44, 'steel')
    strand(black, lens.slice(0, 5), (t) => 2.95 + 0.6 * sin(t * PI), 18, 'frame', 8)
    strand(
      black,
      [
        [-4, 17, s * 63],
        [0, 16, s * 77],
        [17, 14, s * 80],
        [65, 8, s * 81],
        [83, 6, s * 81],
        [94, -6, s * 81],
      ],
      (t) => mix(3.9, 1.8, t),
      16,
      'frame',
    )
    oval(silver, [-5, 16, s * 74], [0.85, 1.1, 2.6], 8, 'steel')
    const curve = new T.CatmullRomCurve3(lens.map(vec))
    const center = new T.Vector3(-13, 0, s * 40)
    sheet(36, 1, (u, v) => curve.getPointAt(u).lerp(center, v).toArray(), 0x879bd6, 'glass')
  }
  yield
  const surfaces = {}
  for (const [finish, { points, colors, ids }] of batches) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.scale(0.001, 0.001, 0.001)
    finishSurface(geo, ids, finish === 'matte' ? distant : ids)
    surfaces[finish] = geo
  }
  return { surfaces, closed }
}

// Reuse transferred geometry when available. Only materials, blink state
// and per-camera detail selection belong to the live player.
export function* makeDriverHead(prepared) {
  const { surfaces, closed } = prepared ?? (yield* sculptDriverHead())
  const head = new T.Group()
  const properties = {
    matte: { roughness: 0.88 },
    eyes: { roughness: 0.72 },
    lips: { roughness: 0.8 },
    frame: { roughness: 0.25 },
    steel: { roughness: 0.3, metalness: 0.65 },
    glass: {
      roughness: 0.24,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      forceSinglePass: true,
    },
  }
  for (const [finish, geo] of Object.entries(surfaces)) {
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      ...properties[finish],
    })
    if (finish === 'eyes') head.userData.blink = blinkController(geo.attributes.position, closed)
    const mesh = new T.Mesh(geo, mat)
    if (finish === 'matte') {
      // Keep sharp glasses, eyes and mouth, omit subpixel hair wisps.
      const full = geo.drawRange.count, small = geo.index.count - full
      mesh.onBeforeRender = (_, scene, camera) => {
        if (camera.userData.distantPortrait) geo.setDrawRange(full, small)
        else geo.setDrawRange(0, full)
      }
    }
    head.add(mesh)
  }
  return head
}

// Keep the dynamic eye buffer small and skip unchanged frames.
function blinkController(position, closed) {
  position.setUsage(T.DynamicDrawUsage)
  const open = position.array.slice()
  const delta = open.map((p, i) => closed[i] * 0.001 - p)
  let last = 0
  return (amount) => {
    if (last === amount) return
    last = amount
    for (let i = 0; i < open.length; i++) position.array[i] = open[i] + amount * delta[i]
    position.needsUpdate = true
  }
}
