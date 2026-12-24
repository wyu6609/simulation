import * as THREE from 'three'

// Local units are meters. Coordinates at a wall refer to the finished interior face.
// Bake the small, static props into one indexed batch per surface type.
function builder(scene) {
  const batches = new Map()
  const geoCache = new Map()
  const pos = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const normalMatrix = new THREE.Matrix3()
  const color = new THREE.Color()
  const matrix = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const delta = new THREE.Vector3()
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true })
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  const shade = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  function batch(material) {
    if (!batches.has(material)) batches.set(material, { xyz: [], rgb: [], n: [], ix: [] })
    return batches.get(material)
  }
  function add(g, c, x, y, z, sx, sy, sz, rotation, material = solid, radius = 0) {
    const data = batch(material)
    const first = data.xyz.length / 3
    if (!rotation) quat.identity()
    else if (rotation !== quat) quat.setFromEuler(new THREE.Euler(...rotation))
    color.set(c)
    matrix.compose(pos.set(x, y, z), quat, delta.set(sx, sy, sz))
    normalMatrix.getNormalMatrix(matrix)
    const p = g.attributes.position,
      n = g.attributes.normal
    for (let i = 0; i < p.count; i++) {
      pos.fromBufferAttribute(p, i)
      if (radius) {
        // Three subdivisions give a narrow beveled rim independent of aspect ratio.
        let a = Math.sign(pos.x) * (sx * 0.5 - radius)
        let b = Math.sign(pos.y) * (sy * 0.5 - radius)
        let d = Math.sign(pos.z) * (sz * 0.5 - radius)
        normal
          .set(
            Math.abs(pos.x) > 0.49 ? Math.sign(pos.x) : 0,
            Math.abs(pos.y) > 0.49 ? Math.sign(pos.y) : 0,
            Math.abs(pos.z) > 0.49 ? Math.sign(pos.z) : 0,
          )
          .normalize()
        pos.set(a, b, d).addScaledVector(normal, radius).applyQuaternion(quat)
        pos.x += x
        pos.y += y
        pos.z += z
        normal.applyQuaternion(quat)
      } else {
        pos.applyMatrix4(matrix)
        normal.fromBufferAttribute(n, i).applyNormalMatrix(normalMatrix)
      }
      data.xyz.push(pos.x, pos.y, pos.z)
      data.n.push(normal.x, normal.y, normal.z)
      // A little ambient occlusion in the corners, around skirting and under furniture.
      const k = material === glow ? 1 : 1 - 0.18 * Math.max(0, 1 - pos.y * 4)
      data.rgb.push(color.r * k, color.g * k, color.b * k)
    }
    if (g.index) for (const i of g.index.array) data.ix.push(first + i)
    else for (let i = 0; i < p.count; i++) data.ix.push(first + i)
  }
  const cube = new THREE.BoxGeometry()
  const rounded = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3)
  const poly = new THREE.IcosahedronGeometry(1, 0)
  const sphere = new THREE.SphereGeometry(1, 10, 6)
  function box(c, x, y, z, w, h, d, r = 0, rot, lit) {
    add(
      r ? rounded : cube,
      c,
      x,
      y,
      z,
      w,
      h,
      d,
      rot,
      lit ? glow : solid,
      Math.min(r, 0.49 * w, 0.49 * h, 0.49 * d),
    )
  }
  function ball(c, x, y, z, w, h, d, rot, faceted = false) {
    add(faceted ? poly : sphere, c, x, y, z, w, h, d, rot)
  }
  function cyl(c, x, y, z, radius, h, ratio = 1, rot, lit, sides = 12) {
    const key = ratio + '/' + sides
    if (!geoCache.has(key)) geoCache.set(key, new THREE.CylinderGeometry(ratio, 1, 1, sides))
    add(geoCache.get(key), c, x, y, z, radius, h, radius, rot, lit ? glow : solid)
  }
  function rod(c, a, b, r, sides = 8) {
    delta.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const length = delta.length()
    quat.setFromUnitVectors(up, delta.normalize())
    cyl(c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r, length, 1, quat, false, sides)
  }
  // Soft transparent floor contacts and shafts of window light.
  function quad(c, a, b, d, e, aa, ab = aa, ad = aa, ae = aa) {
    const data = batch(shade)
    const i = data.xyz.length / 3
    data.xyz.push(...a, ...b, ...d, ...e)
    color.set(c)
    for (const alpha of [aa, ab, ad, ae]) data.rgb.push(color.r, color.g, color.b, alpha)
    data.ix.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  function shadow(x, z, w, d, y = 0.002, alpha = 0.42, spread = 0.17, c = 0x26152d) {
    const l = x - w / 2,
      r = x + w / 2,
      f = z - d / 2,
      b = z + d / 2,
      s = spread
    const inner = [
      [l, y, f],
      [r, y, f],
      [r, y, b],
      [l, y, b],
    ]
    const outer = [
      [l - s, y, f - s],
      [r + s, y, f - s],
      [r + s, y, b + s],
      [l - s, y, b + s],
    ]
    quad(c, ...inner, alpha)
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4
      quad(c, inner[i], inner[next], outer[next], outer[i], alpha, alpha, 0, 0)
    }
  }
  function finish() {
    for (const [material, data] of batches) {
      const g = new THREE.BufferGeometry()
      g.setIndex(data.ix)
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.xyz, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(data.rgb, material === shade ? 4 : 3))
      if (data.n.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(data.n, 3))
      const mesh = new THREE.Mesh(g, material)
      mesh.name = material === solid ? 'Apartment' : material === glow ? 'Light fixtures' : 'Contact shadows'
      mesh.receiveShadow = material === solid
      mesh.matrixAutoUpdate = false
      scene.add(mesh)
    }
  }
  return { box, ball, cyl, rod, shadow, quad, finish }
}

export function createInterior(scene) {
  const { box, ball, cyl, rod, quad, shadow, finish } = builder(scene)
  const obstacles = []
  const block = (x, z, w, d) => obstacles.push({ x, z, w, d })
  let seed = 481
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pick = (arr) => arr[Math.floor(random() * arr.length)]
  const pi = Math.PI
  const ink = 0x2b2636,
    charcoal = 0x414052,
    brass = 0xc79053,
    honey = 0xcd8855
  const walnut = 0x834930,
    teak = 0xa76540,
    dark = 0x512f2e,
    sand = 0xd3aa7d
  const cream = 0xffe8c2,
    white = 0xfff2d7,
    stone = 0xdbcbb8,
    sage = 0x6d9287
  const moss = 0x3d6056,
    rust = 0xc85635,
    gold = 0xf3ac45,
    peach = 0xe69066
  const greens = [0x325344, 0x4e7650, 0x729855, 0x91b55f, 0x28574b]
  const spines = [rust, cream, gold, sage, ink, 0x7e4672, 0x358498, honey]
  const glowing = (x, y, z, w, h, d, c = 0xffdd99) => box(c, x, y, z, w, h, d, 0, null, true)
  function wallGlow(x, y, z, w, h, c, alpha) {
    const point = (t) => [x, y + h * Math.cos((t * pi) / 10), z + w * Math.sin((t * pi) / 10)]
    for (let i = 0; i < 20; i++) {
      quad(c, [x, y, z], point(i), point(i + 1), [x, y, z], alpha, 0, 0, alpha)
    }
  }
  function plant(x, y, z, s, color = rust) {
    cyl(color, x, y + 0.115 * s, z, 0.102 * s, 0.23 * s, 1.36)
    cyl(color, x, y + 0.21 * s, z, 0.145 * s, 0.048 * s)
    cyl(dark, x, y + 0.236 * s, z, 0.125 * s, 0.008 * s)
    for (let i = 0; i < 14; i++) {
      const yaw = i * 2.4
      const r = s * (0.06 + random() * 0.15)
      const dx = Math.sin(yaw) * r,
        dz = Math.cos(yaw) * r
      const h = s * (0.33 + random() * 0.31)
      rod(greens[1], [x, y + 0.23 * s, z], [x + dx, y + h, z + dz], 0.007 * s, 5)
      ball(
        pick(greens),
        x + dx,
        y + h,
        z + dz,
        0.086 * s,
        0.156 * s,
        0.048 * s,
        [1.1 * random(), yaw, 0, 'YXZ'],
        true,
      )
    }
  }
  function books(x, y, z, width, dir = 1) {
    let cursor = 0.005
    while (cursor < width - 0.055) {
      const h = 0.17 + 0.092 * random(),
        w = 0.027 + 0.036 * random(),
        dz = z + cursor + w / 2
      box(pick(spines), x, y + h / 2, dz, 0.175, h, w - 0.002)
      box(cream, x + 0.088 * dir, y + h * 0.78, dz, 0.003, 0.009, w * 0.68)
      box(brass, x + 0.088 * dir, y + 0.024, dz, 0.003, 0.003, w * 0.82)
      cursor += w
    }
  }
  // Framed pixel prints, built from horizontal runs to stay sharp at any zoom.
  function print(x, y, z, w, h, dir, kind) {
    box(dark, x, y, z, 0.048, h, w, 0.009)
    box(cream, x + 0.025 * dir, y, z, 0.008, h - 0.044, w - 0.044)
    const nx = 40,
      ny = 46
    const dx = (w - 0.118) / nx,
      dy = (h - 0.13) / ny
    const night = kind % 2
    const palette = night
      ? [0x293050, 0x504c80, 0xa66685, 0xe78b84, 0xfbb77e, 0x654464, 0x3b3653, 0x212c3e]
      : [0xf29c71, 0xf8ab78, 0xffbc79, 0xffcd87, 0xffd791, 0xd0664c, 0x994354, 0x493152]
    const sx = night ? 25 : 13
    function pixel(i, j) {
      const u = Math.abs(i - 19.5)
      if (kind === 2) {
        // black cat in a field of stars
        if (u < 1 && j === 28) return 2
        if (Math.abs(u - 5.5) < 3 && Math.abs(j - 24) < 2) return u === 5.5 ? 7 : 8
        if ((u / 13) ** 2 + ((j - 25) / 10) ** 2 < 1 || (u < 10 && j > 29)) return 7
        if (u > 6 && u < 13 && j >= 10 + (12.5 - u) * 1.25 && j < 25) return 7
        if (u >= 10 && u < 18 && [28, 30].includes(j)) return 7
        if ((i - 20) ** 2 + (j - 21) ** 2 < 17 ** 2) return 4
        return j > 36 ? 5 : 6
      }
      if (kind === 3) {
        // LP sleeve
        const r2 = (i - 19) ** 2 + (j - 22) ** 2
        if (r2 < 2) return 8
        if (r2 < 31) return 4
        if (r2 < 17 ** 2) return [9, 13, 15].includes(Math.floor(Math.sqrt(r2))) ? 0 : 7
        return (Math.floor((i + j) / 9) % 2) + 2
      }
      if (j > 36 - Math.sin(i * 0.15 + kind) * 3 - Math.abs(i - 22) * 0.19) return 7
      if (j > 26 && j < 32 && (i + j * 3) % 17 < 5) return 4
      if (j > 24) return 5
      if (j > 22 - Math.cos(i * 0.27 + kind) * 2 - Math.abs(i - sx) * 0.33) return 6
      if (j > 19 - Math.sin(i * 0.31 - kind) * 2 - Math.abs(i - sx) * 0.29) return 5
      if ((i - sx) ** 2 + (j - 14) ** 2 < 51) return 8
      if (night && (i * 17 + j * 31) % 101 < 2) return 8
      return Math.min(4, Math.floor(j / 4))
    }
    for (let j = 0; j < ny; j++) {
      let i = 0
      while (i < nx) {
        const k = pixel(i, j),
          start = i
        while (i < nx && pixel(i, j) === k) i++
        box(
          k === 8 ? white : palette[k],
          x + 0.029 * dir,
          y + dy * (ny / 2 - j - 0.5),
          z + dir * dx * ((i + start - nx) / 2),
          0.006,
          dy + 0.0001,
          (i - start) * dx + 0.0001,
        )
      }
    }
  }
  function wall(x, z, w, d, c = 0xf6ddbd, height = 2.85) {
    box(c, x, height * 0.5, z, w, height, d)
    box(cream, x, 0.062, z, w + 0.033, 0.124, d + 0.033)
    if (height > 2.8) box(stone, x, 2.816, z, w + 0.025, 0.067, d + 0.025)
    block(x, z, w, d)
    const u = w > d ? 1 : 0,
      v = 1 - u
    const sx = x + (x < 0 ? 1 : -1) * v * (w / 2 + 0.002)
    const sz = z - u * (d / 2 + 0.002)
    const edge = (side, y) => [sx + (side * u * w) / 2, y, sz + (side * v * d) / 2]
    for (const [bottom, top] of [
      [0.118, 0.63],
      [2.797, 2.48],
    ]) {
      quad(0x412244, edge(-1, bottom), edge(1, bottom), edge(1, top), edge(-1, top), 0.16, 0.16, 0, 0)
    }
  }
  // Continuous walnut floorboards with irregular joints, two zones and one open doorway.
  function floor(x0, x1, end) {
    const colors = [0x975b41, 0x995940, 0xa76446, 0xa56849, 0xb2734b, 0x9d6040, 0xa76545]
    box(dark, (x0 + x1) / 2, -0.04, end / 2, x1 - x0, 0.072, end)
    const count = Math.round((x1 - x0) / 0.158),
      w = (x1 - x0) / count
    for (let i = 0; i < count; i++) {
      for (let z = -0.04 - random() * 1.55; z < end; ) {
        const len = Math.min(end - z, 1.25 + random() * 0.8),
          x = x0 + (i + 0.5) * w
        const f = Math.max(z, 0),
          d = z + len - f
        if (d > 0.006) {
          box(pick(colors), x, -0.024, f + d / 2, w - 0.002, 0.048, d - 0.003)
          if (d > 0.3) {
            box(pick(colors), x + 0.046, 0.00018, f + 0.46 * d, 0.007, 0.00025, 0.75 * d)
            box(pick(colors), x - 0.033, 0.00018, f + 0.59 * d, 0.002, 0.00025, 0.5 * d)
          }
        }
        z += len
      }
    }
    box(0xf6e5d2, (x0 + x1) / 2, 2.91, end / 2, x1 - x0, 0.12, end)
  }
  floor(-3.4, 3.4, 7.6)
  floor(3.4, 6.95, 4.5)
  wall(-3.46, 3.8, 0.12, 7.6)
  wall(0, 7.66, 6.8, 0.12)
  wall(3.45, 1.125, 0.1, 2.25, 0xf6ddbd, 2.26)
  wall(3.45, 5.575, 0.1, 4.05, 0xf6ddbd, 2.26)
  wall(7.01, 2.25, 0.12, 4.5, 0xa0ac94)
  wall(5.225, 4.56, 3.45, 0.12)
  block(1.775, -0.05, 10.35, 0.1)
  box(0xf6ddbd, 3.45, 2.555, 3.8, 0.1, 0.59, 7.6)
  box(stone, 3.45, 2.816, 3.8, 0.125, 0.067, 7.6)
  quad(
    0x412244,
    [3.398, 2.797, 2.25],
    [3.398, 2.797, 3.55],
    [3.398, 2.48, 3.55],
    [3.398, 2.48, 2.25],
    0.16,
    0.16,
    0,
    0,
  )
  for (const z of [2.23, 3.57]) box(teak, 3.45, 1.14, z, 0.15, 2.28, 0.076, 0.009)
  box(teak, 3.45, 2.25, 2.9, 0.15, 0.086, 1.42, 0.009)
  box(honey, 3.45, 0.009, 2.9, 0.15, 0.015, 1.3)
  for (const x of [3.54, 5.21, 6.91]) box(ink, x, 1.425, 0.037, 0.074, 2.85, 0.075)
  for (const y of [0.175, 2.76]) box(ink, 5.22, y, 0.043, 3.46, y < 1 ? 0.35 : 0.18, 0.09)
  box(stone, 5.23, 0.36, 0.075, 3.46, 0.055, 0.16)
  // Drape folds in the bedroom window.
  for (const side of [-1, 1])
    for (let j = 0; j < 7; j++) {
      box(
        [0xd0a072, 0xe3b183, 0xc68f65][j % 3],
        5.21 + side * (1.64 - j * 0.076),
        1.42,
        0.14 + 0.045 * (j % 2),
        0.105,
        2.79,
        0.08,
        0.028,
      )
    }
  // Traditional woven kilim with tassels and nested geometric borders.
  function rug(x, z, w, d, c, border) {
    shadow(x, z, w, d, 0.002, 0.26, 0.045)
    box(c, x, 0.006, z, w, 0.012, d, 0.005)
    for (const inset of [0.045, 0.079, 0.164, 0.188]) {
      for (const side of [-1, 1]) {
        box(border, x, 0.0125, z + side * (d / 2 - inset), w - inset * 2, 0.001, 0.011)
        box(border, x + side * (w / 2 - inset), 0.0125, z, 0.011, 0.001, d - inset * 2)
      }
    }
    for (const side of [-1, 1]) {
      for (let k = 1; k < 47; k++)
        box(border, x + w * (k / 47 - 0.5), 0.005, z + side * (d / 2 + 0.028), 0.026, 0.006, 0.062)
      for (let k = 1; k < 16; k++)
        for (const axis of [0, 1]) {
          const u = axis ? side * (w / 2 - 0.123) : (w - 0.25) * (k / 16 - 0.5)
          const v = axis ? (d - 0.25) * (k / 16 - 0.5) : side * (d / 2 - 0.123)
          box(border, x + u, 0.0125, z + v, 0.048, 0.001, 0.048, 0, [0, pi / 4, 0])
        }
    }
  }
  rug(-0.72, 2.86, 3.57, 2.55, 0xb85139, 0xf6bb76)
  for (let i = -2; i <= 2; i++)
    for (let j = -1; j <= 1; j++) {
      const x = -0.72 + i * 0.614,
        z = 2.86 + j * 0.652
      for (const [n, c] of [
        [0.374, 0xcc7544],
        [0.32, 0xf2b770],
        [0.287, 0xb85139],
        [0.15, 0x72364a],
        [0.06, 0xf6bb76],
      ]) {
        box(c, x, 0.0135 + (0.4 - n) * 0.006, z, n, 0.0006, n, 0, [0, pi / 4, 0])
      }
    }
  // Lounge
  block(-2.91, 2.32, 0.94, 2.35)
  wallGlow(-3.397, 0.526, 2.299, 1.64, 0.682, 0x291a38, 0.57)
  shadow(-2.91, 2.32, 0.89, 2.24, 0.018, 0.59, 0.2)
  for (const z of [1.29, 3.35]) for (const x of [-3.23, -2.56]) cyl(dark, x, 0.09, z, 0.039, 0.18, 1.25)
  box(moss, -2.91, 0.235, 2.32, 0.94, 0.225, 2.34, 0.065)
  box(teak, -2.91, 0.157, 2.32, 0.95, 0.055, 2.28, 0.02)
  box(moss, -3.28, 0.59, 2.32, 0.19, 0.64, 2.29, 0.06)
  for (let i = -1; i <= 1; i++) {
    const z = 2.32 + i * 0.665
    box(0x88a797, -2.83, 0.383, z, 0.805, 0.154, 0.66, 0.063)
    box(0x6e9481, -3.15, 0.695, z, 0.24, 0.56, 0.663, 0.078, [0, 0, 0.135])
    for (const sign of [-1, 1]) ball(moss, -3.028, 0.647, z + sign * 0.142, 0.014, 0.018, 0.018)
  }
  for (const side of [-1, 1]) {
    const z = 2.32 + side * 1.082
    box(sage, -2.91, 0.46, z, 0.95, 0.442, 0.178, 0.061)
    if (side === 1) {
      box(gold, -2.956, 0.637, z - 0.238, 0.224, 0.39, 0.415, 0.085, [-0.32, 0, 0.25])
    } else {
      // Lay the second pillow on the armrest to clear the seated elbow.
      box(rust, -2.845, 0.742, z, 0.408, 0.152, 0.334, 0.068, [-0.08, 0.06, -0.027])
    }
  }
  box(cream, -2.687, 0.483, 3.009, 0.517, 0.051, 0.442, 0.023)
  box(cream, -2.424, 0.341, 3.009, 0.04, 0.3, 0.442, 0.012)
  for (let i = 0; i < 10; i++) {
    const z = 2.82 + i * 0.042
    box(sand, -2.423, 0.176, z, 0.019, 0.058, 0.012)
    if (i % 3 === 1) {
      box(peach, -2.402, 0.342, z, 0.004, 0.282, 0.019)
      box(peach, -2.677, 0.51, z, 0.512, 0.003, 0.019)
    }
  }
  print(-3.368, 1.72, 1.845, 0.827, 0.978, 1, 0)
  print(-3.368, 1.72, 2.804, 0.827, 0.978, 1, 1)
  function catTree(z, side) {
    const x = -2.916
    shadow(x, z, 0.61, 0.62)
    block(x, z, 0.69, 0.68)
    box(sand, x, 0.047, z, 0.67, 0.091, 0.64, 0.025)
    box(cream, x, 0.276, z, 0.52, 0.412, 0.509, 0.053)
    cyl(dark, x + 0.263, 0.254, z, 0.146, 0.01, 1, [0, 0, pi / 2])
    cyl(ink, x + 0.27, 0.252, z, 0.129, 0.01, 1, [0, 0, pi / 2])
    box(sand, x, 0.493, z, 0.57, 0.055, 0.574, 0.022)
    function post(dx, dz, lo, hi) {
      cyl(0xd5ac75, x + dx, (lo + hi) / 2, z + dz, 0.052, hi - lo)
      for (let y = lo + 0.03; y < hi; y += 0.041)
        cyl(0xb78550, x + dx, y, z + dz, 0.053, 0.007, 1, null, false, 8)
    }
    post(-0.1, -side * 0.119, 0.51, 1.322)
    post(0.123, side * 0.162, 0.51, 0.924)
    box(cream, x + 0.072, 0.93, z + side * 0.124, 0.54, 0.075, 0.388, 0.026)
    const top = side === 1 ? 1.344 : 1.62
    if (top > 1.4) {
      box(cream, x - 0.056, 1.28, z - 0.139, 0.48, 0.056, 0.382, 0.02)
      post(-0.1, -side * 0.119, 1.3, 1.62)
    }
    cyl(sand, x - 0.073, top, z - side * 0.093, 0.259, 0.123, 1.09)
    cyl(cream, x - 0.073, top + 0.061, z - side * 0.093, 0.235, 0.016)
    const tz = z - side * 0.206
    rod(dark, [x + 0.139, top - 0.04, tz], [x + 0.139, top - 0.296, tz], 0.004)
    ball(rust, x + 0.139, top - 0.312, tz, 0.043, 0.053, 0.043)
  }
  catTree(0.618, 1)
  catTree(4.02, -1)
  // Vinyl console, turntable, plants and shelves.
  block(3.136, 1.21, 0.516, 1.708)
  shadow(3.14, 1.21, 0.482, 1.65)
  for (const z of [0.475, 1.945]) for (const x of [2.971, 3.289]) cyl(dark, x, 0.09, z, 0.025, 0.18)
  box(dark, 3.335, 0.391, 1.21, 0.04, 0.476, 1.7)
  for (const y of [0.162, 0.597]) box(teak, 3.14, y, 1.21, 0.47, 0.053, 1.7, 0.013)
  for (const z of [0.388, 0.932, 1.48, 2.026]) box(walnut, 3.14, 0.379, z, 0.464, 0.423, 0.044)
  books(3.044, 0.189, 0.412, 0.476, -1)
  books(3.044, 0.189, 1.512, 0.486, -1)
  for (const y of [0.25, 0.38]) {
    box(charcoal, 3.117, y, 1.205, 0.393, 0.118, 0.454)
    for (const z of [1.04, 1.106]) cyl(stone, 2.911, y, z, 0.023, 0.028, 1, [0, 0, pi / 2])
    glowing(2.917, y, 1.318, 0.011, 0.014, 0.12)
  }
  box(ink, 3.137, 0.66, 1.205, 0.37, 0.076, 0.491, 0.02)
  cyl(0x151626, 3.135, 0.703, 1.16, 0.152, 0.013, 1, null, null, 28)
  cyl(rust, 3.135, 0.712, 1.16, 0.044, 0.006)
  rod(stone, [3.255, 0.748, 1.389], [3.071, 0.739, 1.275], 0.009)
  cyl(stone, 3.255, 0.725, 1.389, 0.027, 0.05)
  plant(3.11, 0.624, 0.668, 1.18, cream)
  box(ink, 3.145, 0.775, 1.786, 0.239, 0.299, 0.224, 0.018)
  for (const y of [0.867, 0.738]) {
    cyl(charcoal, 3.023, y, 1.786, y > 0.8 ? 0.046 : 0.076, 0.012, 1, [0, 0, pi / 2])
    cyl(ink, 3.014, y, 1.786, y > 0.8 ? 0.028 : 0.046, 0.012, 1, [0, 0, pi / 2])
  }
  print(3.369, 1.671, 1.235, 1.015, 1.086, -1, 3)
  // Entry and reading light
  box(dark, -3.368, 1.104, 6.002, 0.065, 2.207, 1.083, 0.014)
  box(teak, -3.328, 1.069, 6.002, 0.034, 2.138, 0.972)
  for (let j = 0; j < 6; j++) box(walnut, -3.307, 0.29 + j * 0.312, 6.002, 0.01, 0.015, 0.962)
  cyl(brass, -3.293, 1.023, 5.66, 0.06, 0.049, 1, [0, 0, pi / 2])
  cyl(ink, -3.289, 1.547, 6.002, 0.017, 0.04, 1, [0, 0, pi / 2])
  box(brass, -3.242, 1.023, 5.705, 0.064, 0.028, 0.16, 0.01)
  box(moss, -2.981, 0.009, 6.002, 0.553, 0.017, 1.096, 0.007)
  block(-3.111, 4.91, 0.398, 0.413)
  shadow(-3.111, 4.91, 0.238, 0.275)
  cyl(ink, -3.111, 0.037, 4.91, 0.176, 0.074)
  cyl(brass, -3.111, 0.798, 4.91, 0.016, 1.549)
  cyl(0xffdb95, -3.111, 1.552, 4.91, 0.238, 0.36, 0.67, null, true)
  cyl(brass, -3.111, 1.733, 4.91, 0.16, 0.014)
  cyl(teak, -3.111, 1.375, 4.91, 0.24, 0.014)
  shadow(-3.111, 4.91, 0.34, 0.31, 0.003, 0.15, 0.47, 0xffb334)
  wallGlow(-3.397, 1.532, 4.91, 0.609, 0.901, 0xffb12f, 0.56)

  // Kitchen. The island top is cut all the way through around a recessed sink.
  block(0, 5.25, 2.67, 1.024)
  shadow(0, 5.25, 2.47, 0.868, 0.002, 0.51, 0.206)
  box(dark, 0, 0.435, 5.28, 2.43, 0.87, 0.825)
  box(teak, 0, 0.486, 5.285, 2.541, 0.785, 0.88)
  for (let i = -19; i <= 19; i++)
    box(i % 2 === 0 ? honey : 0xba7346, i * 0.0645, 0.488, 4.835, 0.049, 0.774, 0.037)
  for (let i = -2; i <= 2; i++) {
    box(walnut, i * 0.501, 0.482, 5.73, 0.492, 0.78, 0.028)
    box(brass, i * 0.501, 0.799, 5.753, 0.142, 0.019, 0.038)
  }
  const counter = (x0, x1, z0, z1) =>
    box(white, (x0 + x1) / 2, 0.899, (z0 + z1) / 2, x1 - x0, 0.063, z1 - z0, 0.006)
  counter(-1.334, -0.084, 4.738, 5.762)
  counter(0.58, 1.334, 4.738, 5.762)
  counter(-0.084, 0.58, 4.738, 5.112)
  counter(-0.084, 0.58, 5.553, 5.762)
  box(0x878b97, 0.248, 0.797, 5.333, 0.668, 0.169, 0.441)
  box(ink, 0.248, 0.882, 5.333, 0.029, 0.005, 0.029)
  for (const x of [-0.084, 0.58]) box(0xb5b6b9, x, 0.886, 5.332, 0.023, 0.105, 0.462)
  for (const z of [5.112, 5.553]) box(0xdedbd4, 0.248, 0.886, z, 0.688, 0.105, 0.019)
  // Gooseneck mixer and tap.
  cyl(charcoal, 0.238, 0.951, 5.029, 0.041, 0.055)
  cyl(ink, 0.238, 1.091, 5.029, 0.023, 0.309)
  for (let i = 0; i < 10; i++) {
    const arc = (t) => [0.238, 1.245 + 0.127 * Math.sin((t * pi) / 10), 5.156 - 0.127 * Math.cos((t * pi) / 10)]
    rod(ink, arc(i), arc(i + 1), 0.023)
  }
  cyl(charcoal, 0.238, 1.201, 5.283, 0.028, 0.109)
  cyl(ink, 0.125, 0.964, 5.036, 0.025, 0.063)
  rod(ink, [0.125, 0.984, 5.036], [0.06, 1.043, 5.083], 0.012)
  cyl(sage, 0.802, 1.021, 5.002, 0.054, 0.18, 0.84)
  cyl(brass, 0.802, 1.127, 5.002, 0.019, 0.054)
  box(brass, 0.779, 1.154, 5.002, 0.08, 0.012, 0.023)
  cyl(cream, -0.808, 0.997, 5.206, 0.113, 0.13, 2)
  for (let i = 0; i < 8; i++) {
    const x = -0.808 + 0.124 * Math.sin(i * 2.39),
      z = 5.206 + 0.124 * Math.cos(i * 2.39)
    const y = 1.062 + 0.051 * (i > 4)
    ball([gold, rust, 0x9fbc4a, 0xe47631][i % 4], x, y, z, 0.068, 0.073, 0.067)
    rod(walnut, [x, y + 0.061, z], [x + 0.01, y + 0.085, z], 0.005)
  }
  ball(gold, -0.816, 1.142, 5.206, 0.08, 0.081, 0.081)
  for (const side of [-1, 1]) {
    const x = side * 0.806,
      z = 4.579
    block(x, z, 0.431, 0.414)
    shadow(x, z, 0.256, 0.264)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        rod(ink, [x + a * 0.173, 0.012, z + b * 0.165], [x + a * 0.108, 0.638, z + b * 0.108], 0.017)
      }
    rod(brass, [x - 0.148, 0.225, z - 0.147], [x + 0.148, 0.225, z - 0.147], 0.014)
    cyl(walnut, x, 0.631, z, 0.211, 0.07)
    cyl(moss, x, 0.684, z, 0.215, 0.061)
    cyl(ink, x, 2.821, 5.26, 0.079, 0.052)
    cyl(charcoal, x, 2.524, 5.26, 0.01, 0.63)
    cyl(brass, x, 2.208, 5.26, 0.052, 0.092)
    cyl(moss, x, 2.084, 5.26, 0.208, 0.197, 0.247)
    cyl(brass, x, 1.983, 5.26, 0.211, 0.014)
    cyl(0xffe0a5, x, 1.975, 5.26, 0.196, 0.004, 1, null, true)
    shadow(x, 5.24, 0.25, 0.227, 0.934, 0.13, 0.278, 0xffb457)
  }
  block(0, 7.267, 6.8, 0.666)
  block(-2.82, 7.181, 1.044, 0.838)
  shadow(0, 7.275, 6.74, 0.6)
  // Fridge with a few magnets and instant prints.
  box(charcoal, -2.824, 1.035, 7.217, 1.042, 2.07, 0.75, 0.04)
  box(0x999ba9, -2.824, 0.35, 6.812, 1.038, 0.557, 0.116, 0.025)
  box(ink, -2.824, 0.545, 6.73, 0.744, 0.023, 0.052, 0.01)
  for (const side of [-1, 1]) {
    box(0xafb2bd, -2.824 + side * 0.262, 1.36, 6.816, 0.51, 1.399, 0.116, 0.019)
    box(ink, -2.824 + side * 0.063, 1.313, 6.726, 0.026, 0.677, 0.082, 0.012)
  }
  for (const [x, y, a] of [
    [-3.161, 1.61, 0.135],
    [-2.561, 1.235, -0.184],
    [-2.663, 1.667, 0.069],
  ]) {
    box(white, x, y, 6.751, 0.162, 0.197, 0.008, 0, [0, 0, a])
    box(pick(spines), x, y + 0.014, 6.745, 0.136, 0.136, 0.006, 0, [0, 0, a])
    cyl(pick([rust, gold, sage]), x + 0.011, y + 0.081, 6.728, 0.023, 0.025, 1, [pi / 2, 0, 0])
  }
  box(dark, 0.559, 0.449, 7.316, 5.674, 0.898, 0.558)
  box(cream, 0.56, 0.904, 7.261, 5.676, 0.065, 0.663, 0.01)
  box(0xa7a096, 0.56, 1.28, 7.586, 5.667, 0.699, 0.023)
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 23; i++) {
      const x = -2.153 + i * 0.244 + (j % 2) * 0.122
      box(pick([0xf4e6ce, 0xebd8bc, 0xf2dec6]), x, 0.996 + j * 0.116, 7.571, 0.24, 0.112, 0.015)
    }
  for (let i = 0; i < 8; i++) {
    const x = -1.919 + i * 0.708
    for (const y of [0.371, 0.762]) {
      box(sage, x, y, 6.985, 0.698, y < 0.5 ? 0.568 : 0.192, 0.064, 0.008)
      box(brass, x, y < 0.5 ? 0.547 : 0.767, 6.935, 0.235, 0.018, 0.045)
    }
    if (i === 3 || i === 4) continue
    box(teak, x, 2.062, 7.39, 0.706, 0.87, 0.41)
    for (const side of [-1, 1]) {
      box(0xb6784e, x + side * 0.176, 2.064, 7.17, 0.348, 0.861, 0.045, 0.008)
      box(ink, x + side * 0.047, 1.771, 7.134, 0.014, 0.161, 0.029)
    }
    glowing(x, 1.628, 7.237, 0.708, 0.019, 0.043)
    quad(
      0xffc276,
      [x - 0.354, 1.627, 7.552],
      [x + 0.354, 1.627, 7.552],
      [x + 0.354, 0.945, 7.552],
      [x - 0.354, 0.945, 7.552],
      0.47,
      0.47,
      0,
      0,
    )
  }
  // Range, lit controls and extractor.
  box(charcoal, 0.559, 2.19, 7.427, 0.561, 0.949, 0.333)
  box(ink, 0.559, 1.748, 7.298, 1.304, 0.123, 0.598, 0.015)
  box(0x737687, 0.559, 1.77, 7.292, 1.313, 0.069, 0.612)
  glowing(0.559, 1.682, 7.245, 1.16, 0.014, 0.044)
  box(ink, 0.559, 0.48, 6.94, 1.012, 0.835, 0.154, 0.025)
  box(0x8f939d, 0.559, 0.791, 6.846, 1.009, 0.16, 0.047)
  box(0x373246, 0.559, 0.395, 6.859, 0.838, 0.429, 0.025, 0.033)
  box(0x151c2b, 0.559, 0.399, 6.842, 0.782, 0.361, 0.018)
  box(0xaaa7ab, 0.559, 0.646, 6.804, 0.849, 0.046, 0.087, 0.016)
  box(ink, 0.559, 0.796, 6.815, 0.245, 0.09, 0.023)
  glowing(0.559, 0.796, 6.801, 0.094, 0.014, 0.008, 0x93efd9)
  for (const k of [-2, -1, 1, 2]) cyl(ink, 0.559 + k * 0.196, 0.795, 6.814, 0.043, 0.045, 1, [pi / 2, 0, 0])
  box(ink, 0.559, 0.945, 7.237, 1.026, 0.035, 0.577, 0.01)
  for (const x of [0.32, 0.798])
    for (const z of [7.105, 7.37]) {
      cyl(charcoal, x, 0.963, z, 0.123, 0.008)
      cyl(ink, x, 0.967, z, 0.1, 0.006)
    }
  cyl(rust, 0.32, 1.038, 7.367, 0.124, 0.152)
  cyl(ink, 0.32, 1.12, 7.367, 0.13, 0.019)
  cyl(ink, 0.32, 1.144, 7.367, 0.038, 0.041)
  box(ink, 0.32, 1.075, 7.367, 0.361, 0.026, 0.038)
  // Coffee station, cutting boards, crock, kettle and herbs.
  plant(-1.984, 0.94, 7.268, 0.8, cream)
  box(ink, -1.448, 1.13, 7.329, 0.507, 0.379, 0.38, 0.039)
  box(charcoal, -1.448, 1.224, 7.118, 0.501, 0.195, 0.087, 0.016)
  box(stone, -1.448, 0.965, 7.116, 0.456, 0.055, 0.235, 0.011)
  for (const x of [-1.552, -1.344]) {
    cyl(brass, x, 1.215, 7.068, 0.038, 0.023, 1, [pi / 2, 0, 0])
    cyl(cream, x, 1.05, 7.081, 0.042, 0.119, 1.18)
    cyl(dark, x, 1.112, 7.081, 0.041, 0.004)
  }
  for (let i = 0; i < 3; i++) {
    const x = -0.914 + i * 0.172
    cyl([cream, peach, cream][i], x, 1.043, 7.313, 0.074, 0.209)
    cyl(walnut, x, 1.157, 7.313, 0.076, 0.025)
  }
  box(honey, 1.657, 1.154, 7.466, 0.318, 0.432, 0.039, 0.017, [0.185, 0, 0])
  cyl(teak, 1.877, 1.112, 7.358, 0.182, 0.038, 1, [1.37, 0, 0])
  cyl(cream, 2.198, 1.041, 7.337, 0.094, 0.211)
  for (let i = -1; i <= 1; i++) {
    rod(walnut, [2.196, 1.057, 7.332], [2.196 + i * 0.102, 1.326, 7.33], 0.011)
    ball(teak, 2.196 + i * 0.102, 1.336, 7.33, 0.038, 0.061, 0.015, [0, 0, -i * 0.32])
  }
  plant(2.997, 0.94, 7.282, 0.938, sage)
  // Open shelves on the side wall beside the bedroom door.
  block(3.285, 5.827, 0.23, 1.741)
  for (const y of [1.302, 1.82]) {
    box(teak, 3.272, y, 5.837, 0.249, 0.053, 1.699, 0.007)
    for (const z of [5.133, 6.534]) box(ink, 3.361, y - 0.084, z, 0.045, 0.169, 0.034)
  }
  books(3.258, 1.33, 5.089, 0.492, -1)
  plant(3.253, 1.85, 5.317, 0.925, cream)
  plant(3.254, 1.332, 6.455, 0.706, rust)
  books(3.258, 1.85, 5.925, 0.595, -1)
  for (let j = 0; j < 5; j++) cyl(cream, 3.253, 1.357 + 0.033 * j, 5.912, 0.087, 0.041, 1.3)

  // Bedroom, layered bed linen and a walnut slat headboard.
  rug(5.245, 2.433, 2.644, 2.721, 0x69877a, 0xd4bd8d)
  block(5.839, 2.399, 2.189, 1.83)
  shadow(5.82, 2.4, 2.163, 1.774, 0.018, 0.59, 0.137)
  box(dark, 5.894, 0.184, 2.4, 1.989, 0.304, 1.651, 0.027)
  box(teak, 5.823, 0.287, 2.4, 2.154, 0.188, 1.84, 0.049)
  box(walnut, 6.865, 0.586, 2.4, 0.139, 1.167, 1.918, 0.041)
  for (let i = -12; i <= 12; i++) box(teak, 6.782, 0.805, 2.4 + 0.074 * i, 0.038, 0.695, 0.056, 0.009)
  box(cream, 5.805, 0.466, 2.4, 2.033, 0.263, 1.772, 0.084)
  box(white, 5.512, 0.56, 2.4, 1.59, 0.215, 1.853, 0.099)
  box(stone, 6.188, 0.656, 2.4, 0.21, 0.125, 1.859, 0.058)
  box(0xc76445, 5.139, 0.659, 2.4, 0.682, 0.09, 1.914, 0.04)
  for (const side of [-1, 1]) {
    const z = 2.4 + side * 0.442
    box(white, 6.494, 0.752, z, 0.346, 0.467, 0.802, 0.132, [0, 0, -0.407])
    box(side === 1 ? sage : gold, 6.281, 0.813, z, 0.196, 0.386, 0.381, 0.083, [-0.104, 0, -0.202])
    box(0xc76445, 5.139, 0.552, 2.4 + side * 0.937, 0.681, 0.254, 0.044, 0.021)
    for (const x of [4.875, 4.925, 5.347, 5.401]) {
      box(sand, x, 0.706, 2.4, 0.017, 0.006, 1.85)
      box(sand, x, 0.551, 2.4 + side * 0.96, 0.017, 0.224, 0.006)
    }
    const nightstand = 2.4 + side * 1.269
    shadow(6.598, nightstand, 0.493, 0.487, 0.019)
    block(6.601, nightstand, 0.521, 0.548)
    box(walnut, 6.601, 0.278, nightstand, 0.48, 0.547, 0.521, 0.029)
    box(teak, 6.601, 0.553, nightstand, 0.518, 0.055, 0.549, 0.008)
    for (const y of [0.164, 0.412]) {
      box(honey, 6.354, y, nightstand, 0.029, 0.228, 0.479, 0.007)
      cyl(brass, 6.325, y, nightstand, 0.024, 0.041, 1, [0, 0, pi / 2])
    }
    if (side > 0) {
      cyl(brass, 6.599, 0.608, nightstand, 0.127, 0.048)
      cyl(brass, 6.599, 0.758, nightstand, 0.015, 0.28)
      cyl(0xffdb98, 6.599, 0.983, nightstand, 0.175, 0.266, 0.756, null, true)
    } else plant(6.589, 0.585, nightstand, 0.914, cream)
  }
  print(6.914, 1.826, 2.394, 1.122, 0.904, -1, 2)
  wallGlow(6.947, 0.943, 3.669, 0.462, 0.592, 0xffb12f, 0.53)
  // Recessed wardrobe with louvered panels.
  box(walnut, 5.224, 1.153, 4.461, 2.461, 2.306, 0.074)
  for (let i = 0; i < 4; i++) {
    const x = 4.337 + i * 0.591
    box(sand, x, 1.147, 4.417, 0.582, 2.198, 0.028)
    box(teak, x, 1.53, 4.397, 0.466, 1.287, 0.029)
    for (let j = 0; j < 19; j++) box(sand, x, 0.933 + j * 0.066, 4.376, 0.46, 0.06, 0.025, 0, [0.222, 0, 0])
    box(walnut, x + (i % 2 ? -0.214 : 0.214), 0.823, 4.371, 0.022, 0.197, 0.057)
  }
  plant(4.161, 0.003, 0.572, 1.674, sand)
  block(4.161, 0.572, 0.544, 0.544)
  shadow(4.161, 0.572, 0.268, 0.268)
  // Daylight crosses the open floor at an angle and falls off into the apartment.
  for (let i = 0; i < 4; i++) {
    const x = -1.851 + i * 1.323,
      y = 0.02,
      z = 3.87 + i * 0.296
    quad(
      0xffbc66,
      [x, y, 0.119],
      [x + 1.243, y, 0.119],
      [x + 1.243 - z * 0.343, y, z],
      [x - z * 0.343, y, z],
      0.203,
      0.203,
      0,
      0,
    )
  }
  for (const x of [3.629, 5.254]) {
    quad(
      0xffc779,
      [x, 0.019, 0.184],
      [x + 1.49, 0.019, 0.184],
      [x + 1.459, 0.019, 3.978],
      [x - 0.032, 0.019, 3.978],
      0.225,
      0.225,
      0,
      0,
    )
  }
  finish()
  return obstacles
}
