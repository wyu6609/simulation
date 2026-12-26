// William Yu's original Pearl Garage shoe. Keep in sync with the parked car revision.
// https://github.com/wyu6609/pearl-garage/blob/afc98a1ac2d6388fe8bbbede7240026dcc99cf29/src/model/airMax.js
import * as T from 'three'

// Last in millimetres from heel to toe. The ball at 196 mm stays on the
// pedal while the tread under the ankle stays planted on the mat.
// Length, half-width, tread height, foam edge, mudguard edge, upper height.
const last = [
  [-7, 0, 7, 33, 58, 81],
  [-4, 22, 4, 34, 57, 94],
  [2, 32, 2, 34, 55, 102],
  [11, 39, 0, 34, 54, 105],
  [24, 43, 0, 33, 53, 102],
  [42, 45, 0, 31, 52, 96],
  [63, 44, 0, 30, 49, 97],
  [78, 43, 1, 29, 47, 103],
  [93, 42, 3, 27, 45, 105],
  [108, 43, 4, 25, 43, 99],
  [126, 45, 2, 23, 42, 91],
  [148, 49, 0, 22, 40, 81],
  [172, 52, 0, 20, 38, 71],
  [196, 53, 0, 19, 37, 63],
  [214, 51, 0, 19, 36, 60],
  [229, 47, 2, 20, 36, 57],
  [242, 38, 5, 22, 37, 54],
  [251, 26, 10, 24, 39, 50],
  [256, 14, 14, 27, 41, 46],
  [258, 0, 17, 32, 42, 42],
]
const rubber = 0x111317,
  leather = 0x1a1c21,
  graphite = 0x30333a,
  white = 0xf1f2f4
const range = (steps) => Array.from({ length: steps + 1 }, (_, i) => i / steps)
const { lerp } = T.MathUtils
function section(x) {
  const i = Math.max(
    1,
    last.findIndex(([at]) => at >= x),
  )
  const a = last[i - 1],
    b = last[i]
  const t = (x - a[0]) / (b[0] - a[0])
  return a.map((v, j) => lerp(v, b[j], t))
}

export function makeAirMax(material) {
  // A single indexed casting shared by the two feet, with independent
  // vertices at the edges of the foam, rubber, leather and mesh panels.
  const points = [],
    colors = [],
    triangles = []
  const tint = new T.Color()
  function surface(color, rows, cols, point) {
    const n = cols.length
    rows.forEach((row, i) => {
      cols.forEach((col, j) => {
        const k = points.length / 3
        const [x, y, z] = point(row, col)
        points.push(-x, y, z)
        tint.set(typeof color === 'function' ? color(i, j) : color)
        colors.push(tint.r, tint.g, tint.b)
        if (i && j) triangles.push(k - n - 1, k - 1, k, k - n - 1, k, k - n)
      })
    })
  }
  // The top of the mesh is broad over the toes and narrows near the tongue.
  function upper(x, z, rise = 0) {
    const [, w, , , edge, top] = section(x)
    const arc = Math.max(0, 1 - Math.abs(z / (0.95 * w)) ** 2.6)
    return [x, edge + (top - edge) * Math.sqrt(arc) + rise, z]
  }
  const mesh = last.flatMap((row, i) => {
    if (row[0] < 172 || row[0] >= 251) return [row]
    const span = last[i + 1][0] - row[0]
    const count = Math.ceil(span / 2.7)
    return Array.from({ length: count }, (_, n) => section(row[0] + (span * n) / count))
  })
  const weave = (i, j) => {
    if (mesh[i][0] < 172) return graphite
    return j % 2 || (i + (j >> 1)) % 2 ? 0x3f424a : 0x282b32
  }
  for (const side of [-1, 1]) {
    const band = (color, profile) =>
      surface(color, last, profile, ([x, w, b, mid, edge], [width, height]) => [
        x,
        height(b, mid, edge),
        side * w * width,
      ])
    band(rubber, [
      [0, (b) => b],
      [0.9, (b) => b],
      [0.99, (b) => b + 2],
      [1, (b) => b + 6],
      [0.96, (b) => b + 7],
    ])
    band(white, [
      [0.96, (b) => b + 5],
      [1, (b) => b + 7],
      [1.01, (_, mid) => mid - 4],
      [0.99, (_, mid) => mid - 1],
      [0.93, (_, mid) => mid + 1],
    ])
    band(leather, [
      [0.93, (_, mid) => mid - 2],
      [1, (_, mid) => mid - 0.5],
      [1, (_, mid) => mid + 5],
      [0.99, (_, m, edge) => edge - 2],
      [0.975, (_, m, edge) => edge],
      [0.93, (_, m, edge) => edge + 1],
    ])
    surface(weave, mesh, range(23), ([x, w, , , edge, top], t) => [
      x,
      edge + (top - edge) * Math.sin((t * Math.PI) / 2),
      side * w * 0.95 * Math.cos((t * Math.PI) / 2) ** (2 / 2.6),
    ])

    // A black polyurethane cradle wraps the visible heel air chamber.
    const heel = (color, contour, offset) =>
      surface(color, contour, [0, 1], ([x, low, high], t) => [
        x,
        lerp(low, high, t),
        side * (section(x)[1] * 1.01 + offset),
      ])
    heel(
      0x202227,
      [
        [4, 33, 33],
        [11, 22, 34],
        [24, 6, 33],
        [42, 5, 31],
        [63, 5, 30],
        [78, 6, 29],
        [93, 8, 27],
        [108, 9, 25],
        [128, 8, 8],
      ],
      0.7,
    )
    heel(
      0x090a0d,
      [
        [17, 18, 19],
        [20, 13, 25],
        [24, 11, 27],
        [42, 10, 26],
        [63, 10, 25],
        [78, 11, 24],
        [86, 12, 23],
        [92, 17, 18],
      ],
      1.3,
    )
    heel(
      0x888f93,
      [
        [20, 18, 19],
        [24, 14, 24],
        [42, 13, 23],
        [63, 13, 22],
        [78, 14, 21],
        [85, 15, 20],
        [87, 17, 18],
      ],
      1.9,
    )
    heel(
      0xd8dce0,
      [
        [24, 20, 22],
        [42, 19, 22],
        [63, 19, 21],
        [82, 18, 19],
      ],
      2.1,
    )

    for (const x of [143, 174, 199, 220]) {
      const base = section(x)[2]
      heel(
        rubber,
        [
          [x - 3, base + 4, base + 4],
          [x, base + 4, base + 10],
          [x + 3, base + 4, base + 4],
        ],
        0.4,
      )
    }

    // Wrap the overlays around the curved quarter panel.
    function patch(color, contour, offset) {
      surface(color, contour, range(4), ([x, low, high], t) => {
        const [, w, , , edge, top] = section(x)
        const y = lerp(low, high, t)
        const fraction = Math.max(0, (y - edge) / (top - edge))
        return [x, y, side * (0.95 * w * (1 - fraction ** 2) ** (1 / 2.6) + offset)]
      })
    }
    patch(
      leather,
      [
        [2, 54, 97],
        [11, 53, 100],
        [24, 52, 95],
        [42, 59, 81],
        [56, 64, 72],
        [72, 56, 87],
        [83, 49, 96],
        [93, 46, 98],
        [108, 44, 90],
        [126, 43, 82],
        [148, 41, 72],
        [172, 40, 60],
        [185, 39, 52],
        [195, 38, 38],
      ],
      1.4,
    )
    patch(
      graphite,
      [
        [98, 80, 88],
        [108, 71, 91],
        [126, 52, 83],
        [140, 46, 77],
        [148, 52, 74],
        [154, 65, 70],
        [160, 68, 68],
      ],
      2.5,
    )
    for (let i = 0; i < 5; i++) {
      const h = 57 + i * 3
      patch(
        0x14161a,
        [
          [122 - i * 2, h + 6, h + 7],
          [137, h, h + 1],
          [146, h - 4, h - 3],
        ],
        3.2,
      )
    }
    patch(
      0x111216,
      [
        [2, 89, 96],
        [11, 91, 101],
        [24, 87, 97],
        [42, 79, 91],
        [55, 78, 88],
        [68, 82, 92],
        [80, 92, 99],
      ],
      1.9,
    )
    patch(
      white,
      [
        [4, 80, 80],
        [11, 76, 78],
        [24, 69, 75],
        [42, 61, 70],
        [63, 54, 65],
        [78, 49, 63],
        [93, 46, 61],
        [104, 45, 61],
        [110, 46, 63],
        [114, 48, 69],
        [118, 51, 71],
        [121, 55, 67],
        [122, 59, 63],
      ],
      3.3,
    )
    patch(
      white,
      [
        [108, 79, 79],
        [111, 73, 78],
        [114, 68, 76],
        [118, 66, 71],
        [121, 63, 67],
      ],
      3.3,
    )
  }
  // Raised tongue, perforated eyestays and broad flat black laces.
  function tongue(x, z, extra = 0) {
    const height = 2 + 20 * (1 - T.MathUtils.smoothstep(x, 86, 126))
    return upper(x, z, height * (1 - (z / 36) ** 2) + extra)
  }
  const across = range(12).map((t) => 2 * t - 1)
  surface(leather, [81, 86, 95, 101, 109, 117, 126, 144, 162, 180, 187], across, (x, u) =>
    tongue(x, (x < 85 ? 21 : 29) * u),
  )
  surface(rubber, [0, 1], across, (t, u) => {
    const [x, y, z] = tongue(81, 21 * u)
    return [x - 8 * t, y - 30 * t, z]
  })
  for (const side of [-1, 1]) {
    surface(leather, [81, 86, 95, 101, 109, 117, 126, 144, 162, 180, 187], [0, 1], (x, t) => {
      const [, y, z] = tongue(x, side * (x < 85 ? 21 : 29))
      return [x, y - 14 * t, z + side * 3 * t]
    })
    surface(rubber, [86, 96, 108, 126, 148, 172, 182, 188], range(6), (x, t) =>
      upper(x, side * lerp(23, 0.87 * section(x)[1], t), 3),
    )
    for (let i = 0; i < 6; i++) {
      const start = 108 + i * 12
      surface(0x08090b, range(10), [0, 1], (t, r) =>
        upper(
          start + 2 + r * 4 * Math.cos(2 * Math.PI * t),
          side * (29 + r * 4 * Math.sin(2 * Math.PI * t)),
          3.7,
        ),
      )
      surface(i % 2 ? 0x222327 : 0x292b31, range(5), across, (u, v) => {
        const x = start + (11 * (v + 1)) / 2 + 7 * (u - 0.5)
        return tongue(
          x,
          30 * v * side,
          3.25 + 1.2 * side + 1.9 * Math.sin(Math.PI * u) - 3 * v ** 6,
        )
      })
    }
  }
  // Italic tongue label and miniature contrasting check.
  const label = (rows) =>
    surface(white, rows, range(4), ([z, lo, hi], t) =>
      tongue(87 + 1.4 * lerp(lo, hi, t), z * 1.55, 1.15),
    )
  label([
    [-9, 6, 6],
    [-7.7, 0, 6],
    [-7, 0, 5],
    [-6, 1, 6],
    [-5.4, 0, 6],
    [-4, 0, 0],
  ])
  label([
    [-3.7, 6, 6],
    [-2.4, 0, 6],
    [-1.7, 0, 6],
    [-0.4, 0, 0],
  ])
  label([
    [-1.3, 6, 6],
    [0, 0, 6],
    [0.7, 0, 6],
    [2, 0, 0],
  ])
  label([
    [0, 3, 3],
    [0.9, 2, 5],
    [3, 0, 2],
    [4.6, 0, 0],
  ])
  label([
    [1, 3, 3],
    [2, 3, 6],
    [3.4, 6, 6],
  ])
  label([
    [3.9, 6, 6],
    [5.2, 0, 6],
    [6, 0, 6],
    [7.3, 0, 0],
  ])
  for (const i of [0, 2.4, 4.8])
    label([
      [5.5, i, i + 1],
      [9.1 - i * 0.2, i, i + 1],
    ])
  label([
    [-9, 7, 8],
    [-8, 8, 10],
    [-7, 8.6, 11],
    [-5, 8.8, 11.1],
    [-3, 8.5, 10.8],
    [0, 7.8, 9.7],
    [4, 7, 8.1],
    [9, 6, 6],
  ])

  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geom.setIndex(triangles)
  geom.scale(0.001, 0.001, 0.001)
  geom.computeVertexNormals()
  return new T.Mesh(geom, material)
}
