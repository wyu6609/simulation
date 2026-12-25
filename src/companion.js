// Adapted from William Yu's Pearl Garage passenger model:
// https://github.com/wyu6609/pearl-garage/tree/main/src/model
// passengerHead.js, passengerBody.js and passenger.js.
import * as T from 'three'
import { wrapDiffuse } from './characterLight.js'
import { attachDetail, distantGrid, finishSurface } from './companionLod.js'
import { islandSeat, laptop, islandCat, islandGlance, typingPause, typingActivity } from './island.js'
const { clamp } = T.MathUtils
const vec = (...args) => new T.Vector3(...args)
const down = vec(0, -1, 0)

const { PI, sin, cos, abs } = Math
const { lerp, smoothstep } = T.MathUtils
// Metres, sole to crown in the upright rest pose. The hair mesh extends
// 121 mm above the head origin.
const passengerHeight = 64 * 0.0254
const upperScale = 0.964
const neckHeight = 0.531
const standingHip = passengerHeight - upperScale * (neckHeight + 0.086 + 0.121)
const thighLength = 0.429
const shinLength = standingHip - 0.071 - thighLength

const tau = PI * 2
const skin = 0xeab599
const pearl = 0xfaf3e3
const thread = 0xb59579

const cotton = 0xfffdf7
const navy = 0x17243c
const camel = 0xbc8150

// Body sections in millimetres, one indexed mesh per joint. The origin of
// each moving part is its anatomical hinge, not the centre of its geometry.
function shape(material, draw, fit) {
  const vertices = [],
    colors = [],
    indices = [],
    distant = []
  const tint = new T.Color()
  function patch(color, n, m, sample) {
    const offset = vertices.length / 3
    // Preserve every horizontal stripe, seam and limb joint. Only the
    // narrow cord and bracelet tubes can skip longitudinal rings.
    distantGrid(distant, offset, n, m, n === 48 ? 3 : 2, n === 6 ? 2 : 1)
    for (let j = 0; j <= m; j++) {
      tint.setHex(typeof color === 'function' ? color(j) : color)
      for (let i = 0; i <= n; i++) {
        const [x, y, z, k = 1] = sample(i / n, j / m)
        vertices.push(x * 0.001, y * 0.001, z * 0.001)
        colors.push(tint.r * k, tint.g * k, tint.b * k)
        if (i < n && j < m) {
          const a = offset + j * (n + 1) + i
          indices.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1)
        }
      }
    }
    return offset
  }
  function loft(rows, color = skin, n = 14) {
    return patch(color, n, rows.length - 1, (u, v) => {
      const [y, d, w, x = 0, z = 0, k = 1] = rows[Math.round(v * (rows.length - 1))]
      return [x - d * cos(tau * u), y, z + w * sin(tau * u), k]
    })
  }
  function piping(color, points, radius) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    const n = points.length * 3
    const frames = path.computeFrenetFrames(n, false)
    const centers = path.getSpacedPoints(n)
    return patch(color, 6, n, (u, v) => {
      const i = Math.round(v * n)
      return centers[i]
        .clone()
        .addScaledVector(frames.normals[i], radius * cos(tau * u))
        .addScaledVector(frames.binormals[i], radius * sin(tau * u))
        .toArray()
    })
  }
  draw(loft, patch, piping)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  fit?.(geometry.attributes.position)
  finishSurface(geometry, indices, distant)
  return new T.Mesh(geometry, material)
}

// Taper the shoulders at the neckline and follow the shirt through the waist.
function torsoSection(x, y, z) {
  const upper = smoothstep(y, 0.1, 0.45)
  const collar = smoothstep(y, 0.354, 0.51)
  const slope = smoothstep(abs(z), 0.038, 0.188)
  const waist = 1 - smoothstep(y, 0.196, 0.355)
  const width = 0.955 - 0.065 * upper - 0.045 * collar * slope - 0.054 * waist * smoothstep(y, 0.065, 0.17)
  return [x * (0.964 - 0.034 * upper), y - (0.555 - neckHeight) * upper - 0.033 * collar * slope, z * width]
}

function fitTorso(position) {
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(i, ...torsoSection(position.getX(i), position.getY(i), position.getZ(i)))
  }
}

// Build the stripes into the same fabric surface as the folds. Extra rings
// at the edges of each navy band keep the pattern crisp as the arms move.
function stripedJersey(patch, rows, first, last, sleeve = false) {
  const levels = new Set(rows.map(([y]) => y))
  for (let y = first; y <= last; y += 24) {
    for (const edge of [y - 0.5, y, y + 6, y + 6.5]) levels.add(edge)
  }
  const rings = [...levels]
    .sort((a, b) => a - b)
    .map((y) => {
      const i = Math.max(
        1,
        rows.findIndex((row) => row[0] >= y),
      )
      const a = rows[i - 1],
        b = rows[i]
      const t = (y - a[0]) / (b[0] - a[0])
      const stripe = y >= first && y <= last + 6 && (y - first) % 24 <= 6
      const color = y >= 540 ? skin : stripe ? navy : cotton
      return [y, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3] ?? 0, b[3] ?? 0, t), color]
    })
  patch(
    (j) => rings[j][4],
    sleeve ? 28 : 48,
    rings.length - 1,
    (u, v) => {
      const [y, d, w, x] = rings[Math.round(v * (rings.length - 1))]
      const a = tau * u + PI,
        front = cos(a)
      const lower = sleeve ? 1 - smoothstep(y, -140, 26) : 1 - smoothstep(y, 210, 470)
      // Compression fans out from the tucked waist and the bent arm.
      // The folds share each joint's pivot and displace the stripe rings too.
      const bias = sin(2 * a + y * 0.013)
      const gather = lower * (sleeve ? 2.5 : 4.4) * sin(y * 0.106 + 2.6 * bias + sin(a))
      const fold = lower * (3.6 * sin(8 * a + y * 0.025) + 1.6 * sin(13 * a - y * 0.017)) + gather
      // Level the tucked hem on the inclined torso and scoop the neck in front.
      const hem = sleeve ? 0 : 22 * front * (1 - smoothstep(y, 163, 273))
      const neck = smoothstep(y, 474, 534) * (1 - smoothstep(y, 540, 556))
      const rise = hem - neck * 23 * Math.max(0, front) ** 2 + lower * (3 * sin(a * 3) + 3.5 * bias)
      const binding = y > 531 && y < 540 ? 0.89 : 1
      return [x - (d + fold) * front, y + rise, (w + fold) * sin(a), binding + fold * 0.022 + Math.min(0, gather) * 0.026]
    },
  )
}

function crewNeck(_, patch) {
  // The folded white ribbing and exposed neck share the last few rings.
  stripedJersey(
    patch,
    [
      [132, 79, 123, -4],
      [155, 89, 141, -4],
      [170, 99, 155, -5],
      [183, 115, 164, -6],
      [196, 117, 165, -7],
      [206, 111, 161, -8],
      [226, 113, 163, -9],
      [270, 110, 160, -11],
      [320, 112, 160, -12],
      [354, 114, 160, -10],
      [387, 106, 161, -8],
      [414, 99, 164, -6],
      [447, 92, 172, -3],
      [475, 82, 184, -2],
      [494, 72, 188, -1],
      [510, 66, 171],
      [522, 60, 132],
      [532, 55, 91],
      [534, 57, 89],
      [537, 54, 83],
      [539.5, 48, 76],
      [540, 47, 75],
      [547, 43, 56],
      [555, 40, 43],
      [592, 41, 40],
      [631, 43, 39],
    ],
    180,
    516,
  )
}

function sleeve(_, patch) {
  stripedJersey(
    patch,
    [
      [-154, 32, 30],
      [-153, 58, 53],
      [-151, 61, 56],
      [-145, 61, 56],
      [-143, 60, 55],
      [-113, 59, 54],
      [-64, 57, 54],
      [-17, 59, 58],
      [14, 58, 60],
      [43, 49, 52],
      [59, 30, 31],
      [65, 0, 0],
    ],
    -137,
    31,
    true,
  )
}

// Twill folds gather around the knees and ankles. The outer seam follows
// the same contour on both mirrored legs.
function joggers(patch, rows) {
  patch(camel, 32, rows.length - 1, (u, v) => {
    const [y, d, w, x = 0, fullness = 1] = rows[Math.round(v * (rows.length - 1))]
    const a = tau * u + PI
    const crease = Math.max(0, fullness - 0.65) * sin(2 * a + 0.126 * y + sin(a))
    const fold = 3.2 * crease + fullness * (2.1 * sin(7 * a - y * 0.021) + 1.5 * sin(11 * a + y * 0.03))
    const ripple = fullness * 4 * sin(2 * a + y * 0.057)
    const seam = 0.08 * smoothstep(sin(a), 0.985, 1)
    return [x - (d + fold) * cos(a), y + ripple, (w + fold) * sin(a), 1 + 0.033 * fold - seam]
  })
}

function waistband(loft, patch, piping) {
  // The seat rests flat on the stool. The higher waist follows the torso.
  joggers(patch, [
    [-94, 0, 0, 15, 0],
    [-94, 53, 121, 15, 0],
    [-81, 82, 148, 16, 0.3],
    [-55, 102, 164, 11, 0.6],
    [-18, 114, 171, 8],
    [25, 114, 170, 3],
    [62, 115, 162, -5],
    [88, 112, 156, -11, 1.5],
    [105, 109, 146, -17, 1.4],
    [115, 103, 137, -22, 0.3],
  ])
  loft(
    [
      [104, 107, 143, -19, 0, 0.83],
      [108, 110, 145, -20],
      [112, 108, 143, -21, 0, 0.9],
      [128, 106, 140, -25],
      [145, 104, 138, -29, 0, 0.92],
      [149, 106, 139, -29],
      [153, 103, 137, -30],
      [152, 78, 104, -30, 0, 0.75],
    ],
    camel,
    40,
  )

  // Drawstring bow, two uneven loops and free ends resting on the lap.
  for (const side of [-1, 1]) {
    const loop = side === 1 ? 39 : 34
    piping(
      cotton,
      [
        [-130, 130, 14 * side],
        [-137, 129, 0],
        [-138, 138, 21 * side],
        [-133, 138, loop * side],
        [-134, 127, (loop - 2) * side],
        [-139, 124, 13 * side],
        [-140, 129, 0],
      ],
      3.1,
    )
    piping(
      cotton,
      [
        [-139, 129, 0],
        [-138, 112, 11 * side],
        [-137, 86, 18 * side],
        [-145, 54, 24 * side],
        [-161, 46, 33 * side],
        [-190, 44, 42 * side],
        [-206, 44, 47 * side],
        ...(side > 0
          ? [
              [-221, 39, 47],
              [-238, 31, 47],
            ]
          : []),
      ],
      3,
    )
  }
  piping(
    pearl,
    [
      [-139, 122, 1],
      [-142, 129, 0],
      [-138, 135, -2],
    ],
    5.5,
  )
}

function trouserThigh(_, patch) {
  joggers(patch, [
    [74, 5, 5, 0, 0],
    [49, 69, 68, 0, 0.3],
    [5, 94, 88, 0, 0.25],
    [-55, 89, 88, -6, 0.45],
    [-114, 85, 83, -12, 0.65],
    [-174, 77, 78, -16, 0.7],
    [-216, 75, 73, -16],
    [-264, 73, 69, -8],
    [-306, 70, 65, -2],
    [-346, 65, 62, 0, 1.3],
    [-365, 68, 63, 1, 1.4],
    [-381, 62, 59, 1],
    [-409, 61, 58],
    [-432, 58, 58, 0, 0.65],
    [-455, 50, 50, 0, 0.5],
    [-476, 32, 32, 0, 0.3],
    [-485, 1, 1, 0, 0],
  ])
}

function trouserLeg(loft, patch) {
  joggers(patch, [
    [54, 2, 2, 0, 0],
    [40, 39, 39, 0, 0.4],
    [19, 55, 55, 0, 0.5],
    [-5, 58, 56],
    [-41, 56, 53, 3, 1.5],
    [-62, 61, 58, 6, 1.3],
    [-110, 64, 59, 9],
    [-151, 63, 58, 9],
    [-208, 58, 55, 6],
    [-239, 54, 51, 5, 1.4],
    [-255, 58, 54, 5, 1.6],
    [-266, 52, 49, 4, 1.3],
    [-277, 55, 53, 3, 1.6],
    [-288, 48, 47, 2, 1.5],
    [-295, 40, 39, 1, 0.5],
  ])
  loft(
    [
      [-289, 41, 40, 1, 0, 0.85],
      [-294, 43, 42, 1],
      [-298, 42, 40, 1, 0, 0.89],
      [-316, 39, 37],
      [-322, 40, 38],
      [-325, 37, 35, 0, 0, 0.86],
      [-324, 24, 22, 0, 0, 0.65],
    ],
    camel,
    26,
  )
  loft([
    [-311, 30, 27],
    [-325, 29, 26, 0, 0, 0.84],
    [-352, 26, 24],
    [-384, 26, 25],
    [-406, 20, 20],
    [-414, 1, 1],
  ])
}

function handShape(material) {
  const digits = []
  const hand = shape(material, (loft, _, piping) => {
    loft([
      [24, 3, 3],
      [14, 16, 21],
      [0, 17, 23],
      [-21, 16, 30],
      [-48, 15, 35],
      [-72, 13, 36],
      [-84, 10, 33],
      [-90, 1, 22],
    ])
    for (const [z, dz, length, r] of [
      [-24, -4, 67, 8],
      [-8, 0, 74, 8],
      [8, 2, 68, 7.7],
      [23, 6, 54, 7],
    ]) {
      const start = loft(
        [
          [-69, r, r, 0, z],
          [-87, r, r, 0, z],
          [-85 - length * 0.43, r * 0.85, r * 0.96, 3, z + dz * 0.4],
          [-85 - length * 0.71, r * 0.81, r * 0.88, 10, z + dz * 0.7],
          [-82 - length, 6, r * 0.8, 20, z + dz],
          [-85 - length, 0, 0, 24, z + dz],
        ],
        skin,
        8,
      )
      digits.push({ start, tip: (82 + length) * 0.001 })
    }
    const thumb = loft(
      [
        [-12, 1, 1, 2, -17],
        [-28, 14, 14, 6, -24],
        [-44, 13, 14, 12, -34],
        [-64, 10, 10, 16, -43],
        [-79, 8, 8, 18, -46],
        [-84, 0, 0, 23, -46],
      ],
      skin,
      12,
    )
    digits.forEach((digit, i) => {
      digit.end = digits[i + 1]?.start ?? thumb
    })
    piping(
      thread,
      Array.from({ length: 13 }, (_, j) => [19 * cos((j * PI) / 6), 5, 25 * sin((j * PI) / 6)]),
      1.8,
    )
  })
  // With the palms down on the keyboard, local +X presses the key.
  const pos = hand.geometry.attributes.position
  hand.geometry.morphTargetsRelative = true
  hand.geometry.morphAttributes.position = digits.map(({ start, end, tip }) => {
    const delta = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
    for (let i = start; i < end; i++) {
      const bend = smoothstep(-pos.getY(i), 0.082, tip)
      delta.setXYZ(i, 0.011 * bend, 0.003 * bend, 0)
    }
    return delta
  })
  hand.updateMorphTargets()
  return hand
}

// The ankle is the origin. Elliptic sections turn from the heel through
// the arch into the ball of the foot. Mirror the medial edge at each joint.
function bareFoot(loft, patch) {
  loft([
    [33, 19, 20],
    [15, 25, 24],
    [-8, 30, 27],
    [-28, 37, 29, -5],
    [-44, 32, 24, -6],
    [-51, 0, 0],
  ])
  // Approximate US women's 8, 241 mm from heel to longest toe.
  const rows = [
    [51, -35, 1, 1],
    [40, -34, 19, 18],
    [21, -34, 28, 26],
    [-9, -32, 31, 29],
    [-46, -31, 26, 30],
    [-87, -35, 22, 36],
    [-119, -42, 20, 41],
    [-139, -44, 18, 41],
    [-151, -46, 14, 37],
    [-160, -46, 3, 32],
  ]
  patch(skin, 14, rows.length - 1, (u, v) => {
    const [x, y, d, w] = rows[Math.round(v * (rows.length - 1))]
    return [x, y - d * cos(u * tau), w * sin(u * tau)]
  })
  for (const [z, length, radius] of [
    [-29, 46, 10],
    [-10.5, 44, 8.5],
    [6.5, 38, 8],
    [21.5, 32, 7],
    [34, 24, 6.5],
  ]) {
    patch(skin, 8, 5, (u, v) => {
      const r = radius * sin(v * PI) ** 0.56
      return [-144 - v * length, -49 + v * 4 - r * cos(u * tau), z + r * sin(u * tau)]
    })
  }
}

function joint(parent, x, y, z) {
  const pivot = new T.Group()
  pivot.position.set(x, y, z)
  parent.add(pivot)
  return pivot
}

function makePassengerBody(face) {
  const root = new T.Group()
  const spine = joint(root, 0, 0, 0)
  spine.scale.setScalar(upperScale)
  const neck = joint(spine, 0, neckHeight, 0)
  face.position.set(-0.076, 0.086, 0)
  neck.add(face)
  const matte = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.78,
  })
  matte.onBeforeCompile = shader => wrapDiffuse(shader, true)
  spine.add(shape(matte, crewNeck, fitTorso))
  const arm = shape(matte, (loft) =>
    loft([
      [38, 0, 0],
      [36, 14, 12],
      [30, 24, 22],
      [22, 31, 29],
      [12, 36, 33],
      [-4, 39, 36],
      [-29, 40, 36],
      [-62, 38, 35],
      [-104, 35, 32],
      [-156, 33, 30],
      [-206, 31, 28],
      [-250, 27, 25],
      [-280, 25, 24],
      [-289, 25, 24],
      [-300, 21, 20],
      [-309, 12, 11],
      [-311, 0, 0],
    ]),
  )
  const lower = shape(matte, (loft) =>
    loft([
      [24, 0, 0],
      [13, 20, 20],
      [0, 25, 24],
      [-15, 27, 26],
      [-42, 29, 28],
      [-73, 28, 27],
      [-114, 25, 24],
      [-167, 20, 21],
      [-226, 16, 20],
      [-249, 16, 20],
      [-266, 0, 0],
    ]),
  )
  const palm = handShape(matte)
  const thigh = shape(matte, trouserThigh)
  const leg = shape(matte, trouserLeg)
  const foot = shape(matte, bareFoot)
  foot.name = 'Companion foot'
  const sleeves = shape(matte, sleeve)
  root.add(shape(matte, waistband))
  function side(s) {
    const hip = joint(root, 0, 0, 0.083 * s)
    const knee = joint(hip, 0, -thighLength, 0)
    const ankle = joint(knee, 0, -shinLength, 0)
    const shoulder = joint(spine, ...torsoSection(-0.006, 0.475, 0.17 * s))
    const elbow = joint(shoulder, 0, -0.286, 0)
    const wrist = joint(elbow, 0, -0.25, 0)
    const segment = (pivot, mesh) => {
      const part = mesh.clone()
      part.scale.z = s
      pivot.add(part)
      return part
    }
    segment(shoulder, arm)
    segment(elbow, lower)
    segment(shoulder, sleeves)
    segment(hip, thigh)
    segment(ankle, foot)
    return {
      hip,
      knee,
      ankle,
      shoulder,
      elbow,
      wrist,
      hand: segment(wrist, palm),
      shin: segment(knee, leg),
    }
  }
  const left = side(1),
    right = side(-1)
  return { root, spine, neck, left, right }
}

// Sculpt in millimetres relative to the bridge of the nose. The meshes
// share a vertex colour palette so even tiny details batch by finish.
function makePassengerHead() {
  const head = new T.Group()
  head.name = 'passenger-face'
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
  const skin = 0xeab599
  const batches = new Map()
  function sheet(nx, ny, point, color, finish = 'matte') {
    if (!batches.has(finish)) batches.set(finish, { points: [], colors: [], ids: [], distant: [] })
    const { points, colors, ids, distant } = batches.get(finish)
    // Keep the eye and mouth contours. The broad cheek surface and loose
    // locks can also skip alternating rows once smaller than a pixel.
    const skipRows = nx === 88 || (finish === 'hair' && nx > 1 && nx <= 10)
    distantGrid(distant, points.length / 3, nx, ny, finish === 'eyes' ? 1 : 2, skipRows ? 2 : 1)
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

  // Rings from chin to crown: height, half-width, front and back planes.
  // Broad cheekbones taper into a small round chin.
  const profile = [
    [-108, 1, 21, 24],
    [-106, 15, 5, 45],
    [-101, 26, -1, 62],
    [-92, 39, -3, 84],
    [-80, 50, -2, 113],
    [-64, 60, -4, 138],
    [-49, 67, -5, 151],
    [-33, 72, -5, 162],
    [-17, 74, -5, 169],
    [1, 73, -3, 174],
    [17, 72, -5, 176],
    [36, 72, -4, 175],
    [54, 70, 1, 170],
    [74, 63, 9, 161],
    [89, 50, 25, 148],
    [99, 34, 42, 132],
    [105, 16, 65, 110],
    [107, 1, 86, 89],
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
      // Sculpt features directly into the face for a continuous profile.
      x += 2.1 * bell(y, 9) * bell(a - 31, 18) - 1.3 * bell(y - 16, 7) * bell(a - 30, 20)
      x -= 6.7 * bell(y + 22, 17) * bell(a - 39, 21)
      x -= bell(z, 9 + 3 * bell(y + 29, 13)) * (6 * bell(y + 16, 27) + 12 * bell(y + 31, 11))
      x -= 7.9 * bell(a - 12, 5.7) * bell(y + 35, 6)
      x -= 3.6 * bell(y + 63, 13) * bell(z, 22)
      x -= 2.4 * bell(y + 92, 11) * bell(z, 22)
      x += 1.5 * bell(a - 27, 4) * bell(y + 59, 5)
    }
    return [x, y, z]
  }
  const face = (y, z, d = 0) => [contour(y, Math.asin(z / section(y)[0]))[0] - d, y, z]
  sheet(
    88,
    56,
    (u, v) => {
      const t = 2 * u - 1
      return contour(mix(-108, 107, v), PI * t * (0.34 + 0.66 * abs(t) ** 1.7))
    },
    (u, v, x, y, z) => {
      const a = abs(z)
      const cheek = bell(a - 45, 20) * bell(y + 22, 15)
      const shadow = bell(a - 32, 20) * bell(y - 4, 10)
      const tip = bell(a, 13) * bell(y + 39, 5)
      return scratch
        .copy(paint(skin))
        .lerp(paint(0xe78390), 0.45 * cheek)
        .lerp(paint(0x753a39), 0.48 * shadow + 0.39 * tip)
        .multiplyScalar(1 - 0.16 * soft(a, 45, 70) - 0.3 * soft(-y, 92, 108))
    },
  )

  // Batch the lips and brows in one draw. Bake each expression against
  // the face contour so both features follow the skin throughout a turn.
  const expressions = [
    [1, 0, 0, 0],
    [1, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ].map((pose) => ({ pose, points: [] }))
  function expressive(point) {
    return (u, v) => {
      for (const { pose, points } of expressions) {
        for (const x of point(u, v, ...pose)) points.push(x * 0.001)
      }
      return point(u, v, 0, 0, 0, 0)
    }
  }

  const closed = [],
    gaze = []
  for (const s of [-1, 1]) {
    const pt = (y, z, d) => face(y, z * s, d)
    oval(0xd8937d, [75, -8, s * 72], [12, 25, 8], 14)
    oval(0xffe4b1, [68, -26, s * 77], [3.6, 3.8, 4], 10, 'gold')
    oval(0x783a32, pt(-37.8, 10.6, 0.45), [1.1, 1.1, 2.5])
    sheet(
      21,
      4,
      expressive((u, v, jaw, round, grin, annoyed) => {
        // Draw the inner ends together, with one skeptical raised arch.
        const inner = 1 - soft(u, 0, 0.68)
        const arch = sin(u * PI)
        const y =
          14.6 + 4.6 * sin(u * PI * 0.83) - 2.8 * u ** 4 + v * (0.4 + 4.55 * arch ** 0.52) * (1.3 - 0.5 * u)
        const furrow = -6.3 * inner + (s === 1 ? 3.6 : -1.3) * arch
        return pt(y + annoyed * furrow, 11 + 47 * u - 2.1 * inner * annoyed, 1.1)
      }),
      (u, v) => scratch.copy(paint(0x423131)).lerp(paint(0x9b6650), 0.57 * bell(u, 0.12) + 0.15 * v),
      'expression',
    )
    const eye = (u, v) => {
      const width = sin(PI * u)
      return pt((v - 0.4) * 9.6 * width ** 0.77 + 3.3 * u - 1.95, 16 + 31 * u, 0.47 + 3.65 * width * sin(v * PI))
    }
    const moving = () => batches.get('eyes').points.length
    sheet(
      36,
      13,
      eye,
      (u, v, x, y, z) => {
        const r = Math.hypot(abs(z) - 31.1, y - 0.96)
        if (r < 3.2) return 0x130f11
        if (r < 6.05) return r > 5.35 ? 0x241918 : y > 0 ? 0x39221c : 0x6c402b
        return v > 0.8 ? 0xd4b7ac : 0xffeee7
      },
      'eyes',
    )
    oval(0xffffff, pt(2.2, 31.1 + s * 1.85, 4.03), [0.64, 1.17, 1.06], 8, 'eyes')
    oval(0xf3e4ce, pt(-1.4, 31.1 - s * 2.28, 3.92), [0.38, 0.46, 0.55], 6, 'eyes')
    const edge = moving()
    strand(
      0x231519,
      Array.from({ length: 15 }, (_, i) => eye(i / 14, 1)),
      (t) => 0.24 + sin(t * PI) ** 0.63 * (0.54 + 0.8 * t),
      16,
      'eyes',
    )
    strand(0x332022, [eye(0.83, 1), eye(0.97, 1), pt(3.2, 51, 0.4)], (t) => 0.95 * (1 - t), 5, 'eyes')
    // A delicate lid crease and tapered lash line frame the animated blink.
    strand(
      0xb27a62,
      Array.from({ length: 12 }, (_, i) => {
        const u = 0.11 + i / 13.2
        return pt(eye(u, 1)[1] + 2.55, 16 + 31 * u, 0.55)
      }),
      (t) => 0.36 * sin(t * PI),
      13,
    )
    const points = batches.get('eyes').points
    for (let i = closed.length; i < moving(); i += 3) {
      const z = points[i + 2]
      const u = T.MathUtils.clamp((abs(z) - 16) / 31, 0, 1)
      const y = 3.3 * u - 1.95 - 2.3 * sin(PI * u)
      // Shift the painted iris and its two catchlights together over the
      // curved eye. Keep the inner corners, lashes and eyelids stationary.
      if (i < edge) {
        const dz = 2.42 * soft(sin(PI * u), 0, 0.77)
        const py = points[i + 1]
        gaze.push((face(py, z + dz, 0)[0] - face(py, z, 0)[0]) * 0.001, 0, dz * 0.001)
        closed.push(...face(y, z, -0.8))
      } else {
        gaze.push(0, 0, 0)
        const top = eye(u, 1)
        closed.push(face(y, z, 0.7)[0] + points[i] - top[0], y + points[i + 1] - top[1], z)
      }
    }
  }

  // Separate upper lip, teeth, mouth and lower lip at a common seam.
  function mouth(u, v, jaw, rounded, grin, annoyed) {
    const z = (u - 0.5) * (46.5 + 5.8 * jaw - 16 * rounded + 5.8 * grin - 2.5 * annoyed)
    const w = sin(u * PI)
    // Close the band of teeth into the seam in the pressed-lip target.
    if (annoyed && v > 0.5) v = Math.max(0.5, 1.5 * v - 0.5)
    const press = 1 - annoyed * (0.72 - 0.52 * soft(abs(v - 0.5), 0.07, 0.4))
    const seam = -63 + (4.2 - 7.4 * annoyed) * (1 - w)
    const y = seam + press * (v - 0.5) * (14 + 3 * bell(abs(z) - 6, 4)) * w ** 0.72
    const gap = jaw * w ** 0.55 * (soft(v, 0.31, 0.62) * 12 - 9)
    const pout = sin(PI * v) ** 0.6 + 0.85 * sin(2 * PI * v) ** 2
    const lift = grin * (4.1 * (1 - w) ** 1.25 + 1.3 * v * w)
    return face(y + gap + lift, z, 0.94 + w * (1.7 + pout + 3.2 * rounded))
  }
  sheet(
    30,
    12,
    expressive(mouth),
    (u, v) => {
      const w = sin(PI * u)
      if (v < 0.34 || v > 0.62 || w < 0.15) return v < 0.5 ? (v > 0.15 ? 0xd57670 : 0xb65255) : 0xae4d51
      return w > 0.49 && v >= 0.51 ? 0xffeee3 : 0x5c2229
    },
    'expression',
  )

  // Long hair drawn in two sweeps from the part, with a continuous
  // underlayer behind the shoulders. Heights and depths are in mm.
  // [height, front, back, radius, angle to the first exposed lock]
  const flow = [
    [120, 80, 80, 0, 0],
    [117, 55, 113, 23, 0],
    [109, 26, 143, 46, 0],
    [99, 11, 165, 61, 0],
    [84, 1, 177, 72, 0],
    [74, -4, 182, 78, 0.03],
    [63, -8, 188, 83, 0.27],
    [46, -11, 190, 87, 0.5],
    [26, -12, 192, 92, 0.76],
    [6, -11, 194, 95, 0.92],
    [-18, -9, 195, 98, 0.99],
    [-45, -7, 194, 100, 1.04],
    [-78, -6, 194, 102, 1.11],
    [-111, 3, 194, 105, 1.35],
    [-134, 45, 196, 109, 1.65],
    [-164, 95, 201, 115, 1.93],
    [-205, 134, 207, 126, 1.99],
    [-254, 137, 215, 134, 2.02],
    [-306, 138, 224, 139, 2.02],
    [-355, 138, 235, 140, 2.06],
    [-407, 131, 244, 132, 2.12],
    [-462, 124, 250, 125, 2.22],
  ]
  const lastRow = flow.length - 1
  function curtain(u, v, s, inside = false) {
    let [y, front, back, w, start] = flow[Math.round(v * lastRow)]
    const tail = soft(-y, 86, 420)
    const crown = soft(y, 53, 120)
    const a = mix(start, PI, u)
    const spread = (1 - abs(cos(a)) ** 4) * crown
    y +=
      spread * 4 * soft(w, 0, 23) +
      tail ** 3 * (19 * sin(36 * u + 1.3 * s) + 14 * sin(89 * u) + 13 * sin(161 * u) + 63 * (1 - u) ** 2)
    // Channel highlights from the part to the tips over the solid lining.
    const part = -4 * (1 - u) ** 2 * soft(w, 0, 23)
    const curl = 0.98 * sin(56 * u + 2 * v) + 0.57 * sin(107 * u + 3 * v)
    const r = curl * soft(w, 0, 73) - (inside ? mix(11, 17, tail) * (1 - 0.94 * soft(v, 0.86, 1)) : 0)
    const x = mix(front, back, (1 - cos(a)) / 2) - r * cos(a) - tail * (20 + 8 * sin(17 * u))
    const side = w * sin(a) + r * sin(a)
    const z = part + s * (side + tail * (1 - u) * (33 + sin(7 * v) * 16))
    return [x, y, z]
  }
  const silk = (u, v) => {
    const shade = 0.46 + 0.13 * sin(231 * u + v) + 0.19 * sin(101 * u + 1.8 * v) + 0.15 * cos(38 * u - 2 * v)
    return scratch
      .copy(paint(0x0c0a10))
      .lerp(paint(0x2a2530), shade)
      .multiplyScalar(0.78 + 0.27 * bell(v - 0.27, 0.13) + 0.24 * bell(v - 0.67, 0.08))
  }
  for (const s of [-1, 1]) {
    sheet(48, lastRow, (u, v) => curtain(u, v, s), silk, 'hair')
    sheet(24, lastRow, (u, v) => curtain(u, v, s, true), 0x100d14, 'hair')
    sheet(1, lastRow, (u, v) => curtain(0, v, s, !!u), 0x17131c, 'hair')
    sheet(48, 1, (u, v) => curtain(u, 1, s, !!v), 0x141118, 'hair')
  }

  // Loose, flattened locks frame the face. Stagger their roots and
  // lengths so one side hangs over the shoulder and one tucks behind.
  function lock(path, width, thickness, shade, s) {
    const curve = new T.CatmullRomCurve3(path.map(([x, y, z]) => vec([x, y, z * s - 4 + 2.7 * bell(y - 30, 26)])))
    const count = 2 * path.length
    const points = curve.getPoints(count)
    sheet(
      width > 4 ? 10 : 6,
      count,
      (u, v) => {
        const i = Math.round(count * v)
        const point = points[i]
        const tangent = points[Math.min(count, i + 1)].clone().sub(points[Math.max(0, i - 1)])
        const angle = Math.atan2(tangent.z * s, -tangent.y)
        const q = cos(u * PI * 2),
          h = sin(u * PI * 2)
        const taper = (0.32 + 0.68 * soft(v, 0, 0.18)) * (1 - soft(v, 0.33, 1) * 0.98)
        const depth = thickness * taper * q
        const across = width * taper * h
        return [point.x + depth, point.y + across * sin(angle), point.z + s * across * cos(angle)]
      },
      (u, v) =>
        scratch.copy(paint(shade)).multiplyScalar(0.85 + 0.24 * cos(8 * PI * u) + 0.24 * bell(v - 0.26, 0.08)),
      'hair',
    )
  }
  for (const s of [-1, 1]) {
    lock(
      [
        [24, 90, 3],
        [2, 77, 17],
        [-2, 54, 37],
        [0, 29, 61],
        [10, 4, 77],
        [20, -32, 86],
        [26, -79, 94],
        [50, -115, 103],
        [99, -136, 110],
        [167, -151, 112],
      ],
      11,
      5,
      0x19151e,
      s,
    )
    lock(
      [
        [28, 88, 2],
        [5, 74, 7],
        [-5, 56, 21],
        [-7, 29, 42],
        [0, 10, 61],
        [10, -12, 74],
        [19, -33, 79],
      ],
      2.9,
      1.6,
      0x211b22,
      s,
    )
    lock(
      [
        [16, 81, 9],
        [3, 70, 6],
        [-7, 53, 14],
        [-10, 34, 29],
        [-7, 18, 51],
        [8, 2, 69],
      ],
      1.35,
      0.59,
      0x473338,
      s,
    )
    lock(
      [
        [19, 84, 8],
        [1, 70, 12],
        [-6, 57, 25],
        [-11, 33, 38],
        [-5, 15, 54],
        [9, -1, 69],
      ],
      0.91,
      0.45,
      0x2f252c,
      s,
    )
    lock(
      [
        [20, 87, 2],
        [6, 73, 3],
        [-2, 58, 13],
        [-6, 39, 26],
        [-3, 21, 42],
        [3, 7, 57],
      ],
      0.71,
      0.56,
      0x332835,
      s,
    )
    lock(
      [
        [13, 85, 8],
        [3, 72, 16],
        [-4, 50, 29],
        [-5, 32, 45],
        [0, 13, 62],
        [7, -16, 77],
      ],
      1.15,
      0.83,
      0x2c232b,
      s,
    )
    lock(
      [
        [12, 81, 20],
        [8, 65, 44],
        [12, 42, 65],
        [17, 10, 81],
        [21, -42, 89],
        [33, -78, 94],
        [45, -112, 103],
        [84, -134, 106],
        [156, -145, 116],
        [201, -258, 130],
      ],
      13,
      9,
      0x16141c,
      s,
    )
    lock(
      [
        [32, 75, 55],
        [31, 33, 84],
        [38, -4, 93],
        [47, -48, 99],
        [62, -97, 99],
        [102, -121, 104],
        [151, -142, 113],
        [180, -194, 123],
        [197, -300, 143],
        [219, -403, 145],
      ],
      14,
      10,
      0x1c1821,
      s,
    )
    if (s === 1) {
      lock(
        [
          [38, 28, 76],
          [20, 8, 81],
          [15, -56, 91],
          [-1, -103, 95],
          [-17, -144, 112],
          [-32, -214, 118],
          [-45, -282, 130],
          [-37, -356, 143],
        ],
        4.5,
        2.5,
        0x342832,
        s,
      )
      lock(
        [
          [32, 44, 73],
          [19, 8, 79],
          [18, -56, 88],
          [9, -106, 98],
          [-9, -142, 119],
          [-25, -206, 132],
          [-41, -292, 142],
          [-32, -363, 146],
        ],
        11,
        5,
        0x18141d,
        s,
      )
      lock(
        [
          [42, -10, 87],
          [21, -70, 96],
          [14, -101, 101],
          [-14, -153, 128],
          [-27, -210, 144],
          [-30, -278, 151],
          [-17, -340, 143],
        ],
        3,
        2,
        0x282029,
        s,
      )
    } else {
      lock(
        [
          [20, 44, 60],
          [8, 13, 74],
          [12, -28, 81],
          [11, -76, 89],
          [17, -108, 92],
          [40, -126, 84],
          [92, -132, 92],
        ],
        7,
        4,
        0x18151d,
        s,
      )
    }
  }

  const properties = {
    matte: { roughness: 0.91 },
    eyes: { roughness: 0.69 },
    expression: { roughness: 0.73 },
    hair: { roughness: 0.57, metalness: 0.1 },
    gold: { roughness: 0.31, metalness: 0.5 },
  }
  for (const [finish, { points, colors, ids, distant }] of batches) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.scale(0.001, 0.001, 0.001)
    finishSurface(geo, ids, distant)
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      ...properties[finish],
    })
    if (finish === 'matte' || finish === 'expression') mat.onBeforeCompile = shader => wrapDiffuse(shader, true)
    const mesh = finish === 'hair' ? new T.SkinnedMesh(geo, mat) : new T.Mesh(geo, mat)
    if (finish === 'eyes') {
      // Send two weights per frame instead of uploading all the eye vertices.
      const delta = geo.attributes.position.array.map((p, i) => closed[i] * 0.001 - p)
      geo.morphTargetsRelative = true
      geo.morphAttributes.position = [new T.BufferAttribute(delta, 3), new T.Float32BufferAttribute(gaze, 3)]
      mesh.updateMorphTargets()
      head.userData.blink = (amount, look) => {
        mesh.morphTargetInfluences[0] = amount
        mesh.morphTargetInfluences[1] = (1 - amount) * look
      }
    }
    if (finish === 'expression') {
      geo.morphAttributes.position = expressions.map(({ points }) => new T.Float32BufferAttribute(points, 3))
      mesh.updateMorphTargets()
      head.userData.speak = (wide, round, grin = 0, annoyed = 0) => {
        mesh.morphTargetInfluences[0] = wide
        mesh.morphTargetInfluences[1] = round
        mesh.morphTargetInfluences[2] = grin
        mesh.morphTargetInfluences[3] = annoyed
      }
    }
    if (finish === 'hair') {
      // Weight the loose lengths instead of turning the whole hair cap.
      // Pull the drape closer to the back when leaning over the keyboard.
      const still = geo.attributes.position
      const bones = new T.Uint16BufferAttribute(new Uint16Array(still.count * 4), 4)
      const weights = new T.Float32BufferAttribute(new Float32Array(still.count * 4), 4)
      const sway = still.clone(),
        rest = still.clone(),
        tuck = still.clone(),
        lock = still.clone()
      for (let i = 0; i < still.count; i++) {
        const end = soft(-still.getY(i), 0.055, 0.45)
        // Anchor the long sections to the shoulders so a glance cannot
        // swing the entire drape through the passenger's arm.
        const shoulder = soft(-still.getY(i), 0.054, 0.177)
        bones.setY(i, 1)
        weights.setXY(i, 1 - shoulder, shoulder)
        const behind = soft(still.getX(i), 0.04, 0.11)
        // Slide only the loose lock by her left temple, keeping the
        // centre part, hairline and the far side of the head anchored.
        const weight =
          soft(still.getZ(i), 0.037, 0.077) *
          (1 - soft(still.getX(i), 0.069, 0.151)) *
          soft(still.getY(i), -0.218, -0.059) *
          (1 - soft(still.getY(i), 0.024, 0.086))
        tuck.setXYZ(i, 0.037 * weight, 0.007 * weight, 0.006 * weight)
        // Only the lock over the left shoulder follows the fingers.
        const pull =
          soft(still.getZ(i), 0.077, 0.108) *
          (1 - soft(still.getX(i), 0, 0.044)) *
          soft(-still.getY(i), 0.073, 0.175)
        lock.setXYZ(i, -0.038 * pull, 0.027 * pull, 0.034 * pull)
        sway.setX(i, 0.028 * end)
        sway.setY(i, 0.009 * end)
        sway.setZ(i, 0.047 * end)
        rest.setX(i, (0.172 - still.getX(i)) * shoulder * behind)
        rest.setY(i, 0.047 * end * behind)
        rest.setZ(i, Math.sign(still.getZ(i)) * 0.012 * end * behind)
      }
      geo.setAttribute('skinIndex', bones)
      geo.setAttribute('skinWeight', weights)
      head.userData.bindHair = (neck, spine) => {
        mesh.bind(new T.Skeleton([neck, spine]), mesh.matrixWorld)
      }
      geo.morphTargetsRelative = true
      geo.morphAttributes.position = [sway, rest, tuck, lock]
      mesh.updateMorphTargets()
      head.userData.motion = (wave, seat, brush = 0, curl = 0) => {
        mesh.morphTargetInfluences[0] = wave
        mesh.morphTargetInfluences[1] = seat
        mesh.morphTargetInfluences[2] = brush
        mesh.morphTargetInfluences[3] = curl
      }
    }
    head.add(mesh)
  }
  return head
}

// Two-bone solver. The end joint has an independent orientation for the
// foot or the hand. All targets and bend directions are in parent space.
function solver() {
  const direction = vec(),
    joint = vec(),
    distal = vec()
  const a = new T.Quaternion(),
    b = new T.Quaternion()
  return function solve(first, second, third, target, pole, end) {
    const l1 = -second.position.y,
      l2 = -third.position.y
    direction.subVectors(target, first.position)
    const length = clamp(direction.length(), Math.abs(l1 - l2) + 0.0001, l1 + l2 - 0.00001)
    direction.normalize()
    const along = (length * length + l1 * l1 - l2 * l2) / (2 * length)
    joint
      .copy(pole)
      .addScaledVector(direction, -direction.dot(pole))
      .normalize()
      .multiplyScalar(Math.sqrt(Math.max(0, l1 * l1 - along * along)))
      .addScaledVector(direction, along)
    distal.copy(direction).multiplyScalar(length).sub(joint).normalize()
    a.setFromUnitVectors(down, joint.normalize())
    b.setFromUnitVectors(down, distal)
    first.quaternion.copy(a)
    second.quaternion.copy(a.invert()).multiply(b)
    third.quaternion.copy(b.invert()).multiply(end)
  }
}

// The rig faces local -X. Turning the stool through a quarter turn puts
// forward along world +Z and places the hands on opposite sides of the keys.
export function createCompanion(scene) {
  const face = makePassengerHead()
  const { root, spine, neck, left, right } = makePassengerBody(face)
  root.name = 'Companion'
  root.position.copy(islandSeat)
  root.rotation.y = islandSeat.yaw
  root.traverse(attachDetail)
  scene.add(root)

  const solve = solver()
  const target = vec()
  const pole = vec()
  const hand = new T.Quaternion()
  const inverse = new T.Quaternion()
  const home = vec(islandSeat.z - laptop.z, laptop.y - islandSeat.y, laptop.x - islandSeat.x)
  const screen = home.clone().add(vec(-0.15, 0.1355, 0))
  const tabby = vec(
    islandSeat.z - islandCat.z + 0.09,
    islandCat.y - islandSeat.y + 0.246,
    islandCat.x - islandSeat.x - 0.06,
  )

  // Rest the ball of each foot on the round rail and lift the heels slightly.
  // Work back from the sole contact to the ankle in the stool's local frame.
  for (const limb of [left, right]) {
    const side = limb === left ? 1 : -1
    const ankle = new T.Quaternion().setFromEuler(new T.Euler(0, 0.1 * side, 0.53 + 0.02 * side, 'YZX'))
    target.set(0.119, 0.062 + 0.015, 0).applyQuaternion(ankle)
    target.add(vec(islandSeat.z - 4.72, 0.275 - islandSeat.y, 0.1 * side))
    pole.set(-1, 0, 0.07 * side)
    solve(limb.hip, limb.knee, limb.ankle, target, pole, ankle)
    limb.shin.scale.y = shinLength / 0.389
  }

  // Stagger the hands and release each key before pressing the next.
  // Keeping all typing targets in the stool frame lets the torso breathe
  // and shift without moving the hands through the top of the keyboard.
  const fingers = [0, 1, 0, 2, 1, 0, 3, 1, 2, 0, 1]
  const handAngle = new T.Euler(0, 0, -PI / 2, 'YZX')
  function type(limb, side, time, beat, active) {
    const step = Math.floor(beat)
    const press = active * sin(PI * (beat - step)) ** 4
    const morphs = limb.hand.morphTargetInfluences
    morphs.fill(0)
    morphs[fingers[step % fingers.length]] = press
    target.set(
      home.x + 0.094 + active * 0.01 * sin(4.9 * time + side),
      home.y + 0.054 - press * 0.004,
      home.z + side * (0.081 + active * 0.012 * sin(3.1 * time + 2 * side)),
    )
    target.applyQuaternion(inverse).multiplyScalar(1 / upperScale)
    pole.set(0, -1, side * 0.22).applyQuaternion(inverse)
    handAngle.y = -side * 0.11
    hand.setFromEuler(handAngle).premultiply(inverse)
    solve(limb.shoulder, limb.elbow, limb.wrist, target, pole, hand)
  }

  function update(time) {
    const glance = islandGlance(time)
    const pause = typingPause(time)
    const typing = typingActivity(time, pause)
    const breath = sin(time * 1.77)
    const shift = sin(time * 0.93)
    spine.rotation.set(shift * 0.012, 0.055 * glance, 0.21 + 0.008 * breath - 0.034 * pause, 'YXZ')
    inverse.copy(spine.quaternion).invert()

    // Solve the gaze in spine space, allowing for the height of the eyes
    // above the neck joint. Glance at the cat between bursts of typing.
    target.copy(screen).lerp(tabby, glance).applyQuaternion(inverse).addScaledVector(neck.position, -upperScale)
    const yaw = Math.atan2(target.z, -target.x)
    const pitch =
      Math.atan2(-target.y, Math.hypot(target.x, target.z)) + Math.asin((0.086 * upperScale) / target.length())
    neck.rotation.set(
      0.015 * shift + 0.07 * glance,
      yaw + 0.015 * sin(time * 1.24),
      pitch + 0.012 * breath,
      'YZX',
    )
    const blink = Math.max(0, cos(1.73 * time + 1 + 0.48 * sin(0.9 * time))) ** 194
    // Lead the turn slightly with the eyes, then settle as the head catches up.
    const lead = islandGlance(time + 0.16) - glance
    face.userData.blink(blink, 0.16 * sin(time * 3.2) * (1 - glance) + 0.9 * lead)
    face.userData.speak(0, 0, 0.16 + 0.27 * glance + 0.04 * shift)
    face.userData.motion(0.045 * shift, 0.12)

    const beat = 2.46 * time + 0.18 * sin(3.52 * time) + 0.1 * sin(1.32 * time)
    type(left, 1, time, beat, typing)
    type(right, -1, time, beat + 3.5, typing)
  }
  root.updateMatrixWorld(true)
  face.userData.bindHair(neck, spine)
  update(0)
  return update
}
