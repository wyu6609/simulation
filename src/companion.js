// Adapted from William Yu's Pearl Garage passenger model:
// https://github.com/wyu6609/pearl-garage/tree/main/src/model
// passengerHead.js, passengerBody.js and passenger.js.
import * as T from 'three'
import { stagedBuild } from './stagedBuild.js'
import { addHair, createHairGeometry } from './companionHair.js'
import { companionMaterial, joinRings } from './companionSurface.js'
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
function shape(mapped, draw, fit) {
  const vertices = [],
    colors = [],
    indices = [],
    distant = []
  const uv = [], tissue = [], rings = []
  const tint = new T.Color()
  function patch(color, n, m, sample) {
    const offset = vertices.length / 3
    rings.push([offset,n,m])
    // Count whole repeats around each pattern piece. Follow the garment
    // in bind space, so the yarn stays fixed when the elbow rotates.
    const repeats = Math.max(1, Math.round(n * .18))
    // Preserve every horizontal stripe, seam and limb joint. Only the
    // narrow cord and bracelet tubes can skip longitudinal rings.
    distantGrid(distant, offset, n, m, n === 48 ? 3 : 2, n === 6 ? 2 : 1)
    for (let j = 0; j <= m; j++) {
      const dye = typeof color === 'function' ? color(j) : color
      tint.setHex(dye)
      for (let i = 0; i <= n; i++) {
        const [x, y, z, k = 1] = sample(i / n, j / m)
        vertices.push(x * 0.001, y * 0.001, z * 0.001)
        tissue.push(dye === skin || dye === 0xf2c4b4 ? 255 : 0)
        uv.push(i / n * repeats, (y + .24*x) / 84)
        // Bake a restrained warm tint and contact shading into exposed skin only.
        const shade = dye === skin ? 1 - .035 * (1 - cos(tau * i / n)) : 1
        colors.push(tint.r * k * shade, tint.g * k * shade, tint.b * k * shade)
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
  if (mapped) {
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv,2))
    geometry.setAttribute('skinMask', new T.Uint8BufferAttribute(tissue,1,true))
  }
  finishSurface(geometry, indices, distant)
  joinRings(geometry, rings)
  return geometry
}

// Taper the shoulders at the neckline and follow the shirt through the waist.
function torsoSection(x, y, z) {
  const upper = smoothstep(y, 0.1, 0.45)
  const collar = smoothstep(y, 0.354, 0.51)
  const slope = smoothstep(abs(z), 0.038, 0.188)
  const waist = 1 - smoothstep(y, 0.218, 0.346)
  const width = 0.955 - 0.083 * upper - 0.045 * collar * slope - 0.083 * waist * smoothstep(y, 0.065, 0.17) - 0.035 * smoothstep(y, 0.548, 0.595)
  return [x * (0.964 - 0.034 * upper - 0.025 * smoothstep(y, 0.548, 0.595)), y - (0.555 - neckHeight) * upper - 0.033 * collar * slope, z * width]
}

function fitTorso(position) {
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(i, ...torsoSection(position.getX(i), position.getY(i), position.getZ(i)))
  }
}

// Build the stripes into the same fabric surface as the folds. Extra rings
// at the edges of each navy band keep the pattern crisp as the arms move.
function stripedJersey(patch, rows, first, last, sleeve = false) {
  // Interpolate the silhouette smoothly between the garment sections.
  // A monotone tangent prevents the ribs overshooting a cuff or collar.
  function slope(i, key) {
    if (i === 0 || i === rows.length - 1) return 0
    const delta = (a, b) => ((b[key] ?? 0) - (a[key] ?? 0)) / (b[0] - a[0])
    const l = delta(rows[i - 1], rows[i])
    const r = delta(rows[i], rows[i + 1])
    return l * r > 0 ? 2 * l * r / (l + r) : 0
  }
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
      function profile(key) {
        return lerp(a[key] ?? 0, b[key] ?? 0, t * t * (3 - 2 * t)) +
          (b[0] - a[0]) * t * (1 - t) * ((1 - t) * slope(i - 1, key) - t * slope(i, key))
      }
      const stripe = y >= first && y <= last + 6 && (y - first) % 24 <= 6
      const color = y >= 540 ? skin : stripe ? navy : cotton
      return [y, profile(1), profile(2), profile(3), color]
    })
  patch(
    (j) => rings[j][4],
    sleeve ? 28 : 48,
    rings.length - 1,
    (u, v) => {
      const [y, d, w, x] = rings[Math.round(v * (rings.length - 1))]
      const a = tau * u + PI,
        front = cos(a)
      const side = sin(a)
      const lower = sleeve ? 1 - smoothstep(y, -128, 22) : 1 - smoothstep(y, 194, 335)
      // Diagonal drag lines travel from the underarm toward the front,
      // relaxing into wider pleats where the jersey meets the waistband.
      const bias = sin(2 * a + y * 0.011)
      const grain = 2.4 * sin(7 * a + y * 0.019) + 1.4 * sin(11 * a - y * 0.018)
      const gather = lower * (sleeve ? 1.6 : 4.6) * sin(y * 0.102 + 2.2 * bias + side)
      const tension = sleeve
        ? smoothstep(y, -142, -52) * (1 - smoothstep(y, -12, 29)) * Math.max(0, -side)
        : smoothstep(y, 232, 358) * (1 - smoothstep(y, 382, 468)) * abs(side) ** 3
      const pull = 3.5 * tension * sin(y * 0.095 + front * 5)
      const fold = lower * grain + gather + pull
      // Level the tucked hem on the inclined torso and scoop the neck in front.
      const hem = sleeve ? 0 : 22 * front * (1 - smoothstep(y, 163, 273))
      const neck = smoothstep(y, 474, 534) * (1 - smoothstep(y, 540, 556))
      const rise = hem - neck * 23 * Math.max(0, front) ** 2 +
        lower * (2.5 * sin(a * 3) + 3.5 * bias) + pull * 0.7
      const binding = y > 531 && y < 540 ? 0.89 : 1
      const cuff = sleeve && y < -151 ? 0.72 : 1
      const shade = binding * cuff + fold * 0.018 + Math.min(0, gather + pull) * 0.024
      // The inner sleeve cap sits under the sloping shoulder seam.
      const inset = sleeve ? smoothstep(y, 4, 50) * 14 : 0
      return [x - (d + fold) * front, y + rise, (w + fold) * side - inset, shade]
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
      [182, 110, 160, -6],
      [193, 114, 161, -7],
      [207, 108, 155, -8],
      [220, 109, 154, -10],
      [247, 105, 150, -11],
      [283, 104, 149, -13],
      [319, 109, 153, -16],
      [350, 115, 159, -18],
      [377, 118, 164, -17],
      [405, 110, 165, -12],
      [442, 94, 169, -7],
      [475, 80, 183, -3],
      [493, 72, 190, -2],
      [504, 68, 186],
      [514, 65, 168],
      [523, 60, 135],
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
      [-153, 52, 49],
      [-151, 55, 51],
      [-145, 55, 51],
      [-143, 54, 50],
      [-113, 52, 50],
      [-72, 54, 51],
      [-24, 58, 55],
      [5, 59, 55],
      [22, 54, 50],
      [37, 41, 39],
      [46, 27, 23],
      [50, 0, 0],
    ],
    -137,
    31,
    true,
  )
}

// Twill folds gather around the knees and ankles. The outer seam follows
// the same contour on both mirrored legs.
function joggers(patch, rows, thigh = false) {
  patch(camel, 32, rows.length - 1, (u, v) => {
    const [y, d, w, x = 0, fullness = 1] = rows[Math.round(v * (rows.length - 1))]
    const a = tau * u + PI, front = cos(a), side = sin(a)
    // The fabric is taut over the kneecap. Compression builds on the
    // inner bend, with one seam running down the outer leg.
    const bend = thigh ? smoothstep(-y, 282, 386) : smoothstep(y, -103, -3)
    const slack = fullness * (1 - 0.75 * bend * Math.max(0, front))
    const crease = Math.max(0, fullness - 0.6) * sin(y * 0.116 + 2.7 * front + side)
    const creaseBias = sin(2 * a + y * 0.04)
    const pleat = 2.1 * sin(7 * a - y * 0.021) + 1.35 * sin(10 * a + y * 0.03)
    const seam = smoothstep(side, 0.957, 1) * smoothstep(w, 24, 48)
    const fold = slack * (3.7 * crease + pleat) + seam * 1.25
    const sag = slack * (4 * creaseBias + 1.6 * side)
    const shade = 1 + 0.026 * fold + Math.min(0, crease) * 0.057 - 0.098 * seam
    return [x - (d + fold) * front, y + sag, (w + fold) * side, shade]
  })
}

function waistband(loft, patch, piping) {
  // The seat rests flat on the stool. The higher waist follows the torso.
  joggers(patch, [
    [-94, 0, 0, 15, 0],
    [-94, 53, 121, 15, 0],
    [-81, 82, 148, 16, 0.3],
    [-60, 105, 165, 9, 0.4],
    [-34, 115, 172, 8, 0.55],
    [-8, 118, 174, 7, 0.74],
    [25, 116, 172, 3, 0.85],
    [50, 114, 167, -2],
    [70, 112, 160, -7, 1.2],
    [85, 110, 154, -12, 1.3],
    [101, 106, 145, -16, 1.1],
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
    [-99, 86, 84, -11, 0.75],
    [-118, 85, 83, -12, 1.16],
    [-137, 84, 82, -13, 1.11],
    [-163, 81, 80, -15, 0.84],
    [-208, 77, 75, -14, 0.63],
    [-263, 74, 71, -10, 0.79],
    [-304, 71, 66, -6, 0.88],
    [-328, 69, 64, -4, 1.07],
    [-345, 68, 63, -2, 1.25],
    [-364, 68, 63, -1, 1.37],
    [-381, 66, 62, 0, 1.23],
    [-401, 64, 60, 0, 0.86],
    [-425, 61, 58, 0, 0.56],
    [-442, 58, 55, 0, 0.42],
    [-461, 49, 47, 0, 0.36],
    [-477, 32, 33, 0, 0.22],
    [-485, 17, 18, 0, 0.12],
    [-488, 0, 0, 0, 0],
  ], true)
}

function trouserLeg(loft, patch) {
  joggers(patch, [
    [54, 2, 2, 0, 0],
    [40, 39, 39, 0, 0.4],
    [19, 54, 55, 0, 0.32],
    [-5, 58, 56, 0, 0.64],
    [-22, 57, 55, 1, 1.13],
    [-39, 56, 54, 3, 1.32],
    [-57, 59, 57, 5, 1.23],
    [-73, 61, 58, 7, 0.98],
    [-109, 64, 59, 9, 0.78],
    [-151, 63, 58, 9, 0.67],
    [-190, 60, 56, 7, 0.82],
    [-215, 57, 54, 6],
    [-234, 55, 52, 5, 1.25],
    [-249, 57, 54, 5, 1.36],
    [-263, 53, 50, 4, 1.3],
    [-276, 55, 52, 3, 1.46],
    [-288, 48, 47, 2, 1.15],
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
}

function handShape(mapped) {
  const digits = []
  const hand = shape(mapped, (loft, patch) => {
    // Wrist, heel of the palm and a slightly cupped metacarpal fan.
    loft([
      [20, 8, 9], [14, 14, 18], [6, 15.5, 20], [0, 16, 21], [-14, 15, 26],
      [-29, 15, 32, 1, -2], [-47, 14.5, 35, 1, -1], [-62, 13, 36],
      [-73, 11.5, 36, -1], [-79, 10, 35, -1], [-84, 8, 32, -1], [-87, 3, 22],
    ], skin, 16)
    // The four knuckles describe a shallow arc. Each curved finger ends
    // in a distinct fingertip pad with a short, pearly nail on the back.
    for (const [z, dz, length, r] of [
      [-24, -5, 68, 8.1], [-7, -1, 74, 8.2], [10, 2, 68, 7.7], [25, 6, 54, 6.9],
    ]) {
      const tip = -82 - length
      const start = loft([
        [-68, r * .62, r * .66, 0, z],
        [-77, r * .94, r, -1.3, z],
        [-81, r + 1, r, -1.7, z],
        [-89, r, r * .97, -2, z + dz * .1],
        [-82 - length * .4, r * .93, r * .94, 1.4, z + dz * .4],
        [-82 - length * .48, r * .82, r * .9, 3.4, z + dz * .5, .96],
        [-82 - length * .67, r * .82, r * .85, 9, z + dz * .74],
        [tip + 10, 5.8, r * .8, 16, z + dz],
        [tip + 4, 5.8, r * .75, 20, z + dz],
        [tip + 1, 4, r * .56, 21.6, z + dz],
        [tip - 1, .5, .5, 22, z + dz],
      ], skin, 8)
      patch(0xf2c4b4, 4, 3, (u, v) => {
        const a = (2 * u - 1) * (.57 + .26 * sin(v * PI))
        return [16 + v * 4 - 6.13 * cos(a), tip + 10 - 6 * v, z + dz + r * .78 * sin(a)]
      })
      digits.push({ start, tip:-tip * .001 })
    }
    const thumb = loft([
      [-12, 1, 1, 2, -17], [-26, 12, 13, 4, -21], [-42, 13, 14, 9, -30],
      [-54, 11, 11, 14, -38], [-66, 9, 9, 16, -43], [-77, 8, 8, 18, -46],
      [-82, 6, 6, 19, -46], [-85, 1, 1, 20, -46],
    ], skin, 12)
    digits.forEach((digit, i) => {
      digit.end = digits[i + 1]?.start ?? thumb
    })
  }, position => {
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i)
      position.setZ(i, position.getZ(i) * (1 - .035 * smoothstep(-y, .014, .085)))
    }
  })
  // Local +X presses the key. Curl from the proximal joint, drawing the
  // pad back toward the palm as it lands. Nails use the same deformation.
  const pos = hand.attributes.position
  hand.morphTargetsRelative = true
  hand.morphAttributes.position = digits.map(({ start, end, tip }) => {
    const delta = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
    for (let i = start; i < end; i++) {
      const bend = smoothstep(-pos.getY(i), .076, tip - .005)
      delta.setXYZ(i, .011 * bend, .004 * bend * bend, 0)
    }
    return delta
  })
  return hand
}

function bracelet() {
  // A single draw for a fine gold bangle, bezel and pearl cabochon.
  return shape(false, (loft, patch, piping) => {
    piping(0xe4bb71, Array.from({ length: 13 }, (_, j) => {
      const a = j * PI / 6
      return [18 * cos(a), 7 + 1.5 * sin(a), 22 * sin(a)]
    }), 1.28)
    loft([[12,1,1,-20], [11,3,3,-20], [7,4.6,4.6,-20], [3,3,3,-20], [2,1,1,-20]], thread, 8)
    loft([[10,1,1,-24], [7,3.6,3.6,-24], [4,1,1,-24]], pearl, 8)
  })
}

function bareFoot(_, patch) {
  // One continuous sweep from inside the trouser cuff to the toes.
  // Each row describes instep (x,y), heel/sole (x,y), half width. The
  // cross sections turn through the ankle so no joint seam is exposed.
  const rows = [
    [-8,89,48,75,26], [-11,74,43,61,26], [-14,55,37,43,24],
    [-17,35,32,23,23], [-20,20,30,9,24], [-24,10,32,-3,27],
    [-30,3,38,-12,27], [-37,0,47,-22,27], [-45,-2,51,-35,28],
    [-55,-4,47,-47,29], [-64,-7,37,-57,29], [-73,-10,19,-62,30],
    [-82,-13,-5,-61,30], [-90,-16,-32,-56,31], [-98,-18,-61,-54,34],
    [-104,-19,-88,-57,38], [-111,-21,-107,-60,40],
    [-119,-22,-119,-62,41], [-133,-24,-133,-62,42], [-146,-28,-146,-60,40],
    [-155,-34,-155,-57,37], [-162,-44,-162,-50,31],
  ]
  patch(skin, 16, rows.length - 1, (u, v) => {
    const [top, high, bottom, low, width] = rows[Math.round(v * (rows.length - 1))]
    const a = u * tau, h = (1 - cos(a)) / 2
    // The medial arch rises on the big-toe side before mirroring.
    const arch = smoothstep(bottom,-115,-58) * (1 - smoothstep(bottom,-58,10))
    const inside = Math.max(0,-sin(a)) * arch
    return [lerp(top,bottom,h), lerp(high,low,h) + 12 * inside * h,
      width * sin(a) + 5 * inside, (1 - .13 * h) * (.75 + .25 * smoothstep(v,0,.105))]
  })
  const profile = [.76,.9,.94,.88,.95,1,.98,.92,.73,0]
  for (const [z, length, radius] of [
    [-29,44,10.5], [-9.5,41,8.5], [7,35,7.6], [22,29,6.9], [35,23,6.1],
  ]) {
    function toe(a, v, polish = 0) {
      const r = radius * profile[Math.round(v * 9)] + polish
      const reach = v + .074 * smoothstep(v,.66,.89) * (1 - smoothstep(v,.89,1))
      return [-146 - reach * length, -48 + 2 * sin(v * PI) + 2 * v + r * cos(a), z + r * sin(a) - v]
    }
    patch(skin, 8, 9, (u, v) => toe(u*tau, v))
    patch(0xf1c1af, 4, 2, (u, v) => toe((u-.5) * (1.28 + .38 * sin(PI*v)), (5+2*v)/9, .34))
  }
}

function joint(parent, x, y, z) {
  const pivot = new T.Group()
  pivot.position.set(x, y, z)
  parent.add(pivot)
  return pivot
}

export function* sculptBody(mapped = true) {
  const torso = shape(mapped, crewNeck, fitTorso)
  yield
  // The sleeve and upper arm share a shoulder transform and material.
  // Keep independent rings and normals inside one draw at each detail level.
  const arm = shape(mapped, (loft, patch) => {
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
      [-194, 31, 28],
      [-224, 29, 26, .5],
      [-253, 27, 25, 1],
      [-270, 26, 25, 1],
      [-282, 25, 25, 1],
      [-290, 24, 24, 1],
      [-298, 21, 21],
      [-305, 15, 15],
      [-309, 9, 9],
      [-311, 0, 0],
    ])
    sleeve(loft, patch)
  })
  const lower = shape(mapped, (loft) =>
    loft([
      [24, 0, 0],
      [20, 13, 13],
      [13, 20, 20],
      [6, 24, 24],
      [0, 25, 25],
      [-15, 26, 26],
      [-36, 29, 28, -1],
      [-53, 30, 28, -1.5],
      [-78, 28, 27, -1],
      [-106, 25, 25],
      [-139, 22, 23],
      [-170, 20, 21],
      [-197, 18, 20],
      [-226, 16, 20],
      [-249, 16, 20],
      [-266, 0, 0],
    ]),
  )
  yield
  const palm = handShape(mapped)
  yield
  const thigh = shape(mapped, trouserThigh)
  const leg = shape(mapped, trouserLeg)
  yield
  const foot = shape(mapped, bareFoot, position => {
    for (let i = 0; i < position.count; i++) {
      // Keep the ankle and sole contact unchanged while tapering the forefoot.
      position.setZ(i, position.getZ(i) * (1 - .04 * smoothstep(-position.getX(i), .035, .145)))
    }
  })
  yield
  const waist = shape(mapped, waistband)
  return { torso, arm, lower, palm, thigh, leg, foot, waist, bangle: bracelet() }
}

function makePassengerBody(face, matte, body) {
  const root = new T.Group()
  const spine = joint(root, 0, 0, 0)
  spine.scale.setScalar(upperScale)
  const neck = joint(spine, 0, neckHeight, 0)
  face.position.set(-0.076, 0.086, 0)
  neck.add(face)
  spine.add(new T.Mesh(body.torso, matte))
  root.add(new T.Mesh(body.waist, matte))
  const gold = new T.MeshStandardMaterial({ vertexColors:true, metalness:.68, roughness:.32, side:T.DoubleSide })
  function side(s) {
    const hip = joint(root, 0, 0, 0.083 * s)
    const knee = joint(hip, 0, -thighLength, 0)
    const ankle = joint(knee, 0, -shinLength, 0)
    const shoulder = joint(spine, ...torsoSection(-0.006, 0.475, 0.17 * s))
    const elbow = joint(shoulder, 0, -0.286, 0)
    const wrist = joint(elbow, 0, -0.25, 0)
    const segment = (pivot, geometry, name = '') => {
      const part = new T.Mesh(geometry, matte)
      part.name = name
      part.scale.z = s
      pivot.add(part)
      return part
    }
    if (s === 1) wrist.add(new T.Mesh(body.bangle, gold))
    segment(shoulder, body.arm, 'Companion upper arm')
    segment(elbow, body.lower)
    segment(hip, body.thigh)
    segment(ankle, body.foot, 'Companion foot')
    return {
      hip,
      knee,
      ankle,
      shoulder,
      elbow,
      wrist,
      hand: segment(wrist, body.palm, 'Companion hand'),
      shin: segment(knee, body.leg),
    }
  }
  const left = side(1),
    right = side(-1)
  return { root, spine, neck, left, right }
}

// Sculpt in millimetres relative to the bridge of the nose. The meshes
// share a vertex colour palette so even tiny details batch by finish.
export function* sculptFace() {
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
    if (!batches.has(finish)) batches.set(finish, { points: [], colors: [], ids: [], distant: [], rings: [] })
    const { points, colors, ids, distant, rings } = batches.get(finish)
    rings.push([points.length / 3,nx,ny])
    // Keep the eye and mouth contours on the mirror LOD.
    const skipRows = nx === 88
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
    [-106, 14, 5.5, 45],
    [-101, 24.5, 0, 62],
    [-92, 37.5, -2, 84],
    [-80, 48.5, -1, 113],
    [-64, 59.5, -4, 138],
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
  // Each ring shares one profile, and the eye and lip projections also
  // ask for the same section twice. Keep just the most recent sample.
  let lastY, lastSection
  function section(y) {
    if (y === lastY) return lastSection
    lastY = y
    let i = 1
    while (i < profile.length - 1 && profile[i][0] < y) i++
    const a = profile[i - 1],
      b = profile[i],
      t = (y - a[0]) / (b[0] - a[0])
    // A monotone cubic between samples avoids visible plane changes
    // along the cheek, jaw and brow without adding any new triangles.
    const c = profile[Math.max(0,i-2)], d = profile[Math.min(profile.length-1,i+1)]
    lastSection = [1,2,3].map(j => {
      const slope = (p,q) => 2*p*q / (p+q)
      const h = b[0]-a[0], sec = (b[j]-a[j])/h
      const prev = c===a ? sec : (a[j]-c[j])/(a[0]-c[0])
      const next = b===d ? sec : (d[j]-b[j])/(d[0]-b[0])
      const m = prev*sec>0 ? h*slope(prev,sec) : 0
      const n = next*sec>0 ? h*slope(sec,next) : 0
      return mix(a[j],b[j],t*t*(3-2*t))+t*(1-t)*((1-t)*m-t*n)
    })
    return lastSection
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
      x -= 5.85 * bell(y + 22, 19) * bell(a - 39, 21)
      x -= bell(z, 9 + 3 * bell(y + 29, 13)) * (6 * bell(y + 16, 27) + 12 * bell(y + 31, 11))
      x -= 6.7 * bell(a - 11, 5.9) * bell(y + 35, 6)
      x += .88 * bell(y + 46, 7) * bell(z, 3)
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
      const cheek = bell(a - 44, 23) * bell(y + 22, 16)
      const shadow = bell(a - 32, 20) * bell(y - 4, 10)
      const tip = bell(a, 13) * bell(y + 39, 5)
      return scratch
        .copy(paint(skin))
        .lerp(paint(0xe5978d), .38 * cheek)
        .lerp(paint(0xe89b86), .22 * bell(y + 29,9) * bell(z,14))
        .lerp(paint(0x87514a), .27 * shadow + .26 * tip)
        .multiplyScalar(1 - 0.125 * soft(a, 45, 70) - 0.23 * soft(-y, 92, 108))
    },
  )

  yield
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
    oval(0xe4a388, [74, -8, s*72], [12, 25, 8], 14)
    oval(0xc5816b, [72,-6,s*78], [6.2,13.5,2.2], 10)
    strand(0xeeb295, [[67,-23,77*s],[62,1,76*s],[70,15,76*s],
      [81,9,76*s],[85,-4,76*s],[79,-17,76*s]],2.25,17)
    // Small hinged gold hoops with pearl drops follow the ear on turns.
    const loop = Array.from({length:11},(_,j)=>{
      const a = tau*j/10
      return [68+3.5*cos(a),-32+8.3*sin(a),s*(77+5.8*cos(a))]
    })
    strand(0xf5c477,loop,1.15,18,'gold')
    oval(0xffdc95, [68,-25,79*s],[2.2,2.3,2.4],8,'gold')
    oval(0xfff1d5, [68,-41,77*s],[3.25,3.65,3.25],10,'gold')
    oval(0x783a32, pt(-37.8, 10.6, 0.45), [1.1, 1.1, 2.5])
    sheet(
      21,
      4,
      expressive((u, v, jaw, round, grin, annoyed) => {
        // Draw the inner ends together, with one skeptical raised arch.
        const inner = 1 - soft(u, 0, 0.68)
        const arch = sin(u * PI)
        const y =
          16.8 + .46*s + 3.5 * sin(u * PI * .91) - 2.95 * u ** 4 + v * (.3 + 4.1 * arch ** .57) * (1.26 - .53 * u)
        const furrow = -6.3 * inner + (s === 1 ? 3.6 : -1.3) * arch
        return pt(y + annoyed * furrow, 11 + 47 * u - 2.1 * inner * annoyed, 1.1)
      }),
      (u, v) => scratch.copy(paint(0x382524)).lerp(paint(0xa4775b), .52 * bell(u,.138) + .14 * v),
      'expression',
    )
    const eye = (u, v) => {
      const width = sin(PI * u)
      return pt((v - .435) * 10.65 * width ** .72 + 2.3 * u - 1.18, 16 + 31 * u, 0.47 + 3.65 * width * sin(v * PI))
    }
    const moving = () => batches.get('eyes').points.length
    sheet(
      36,
      13,
      eye,
      (u, v, x, y, z) => {
        const r = Math.hypot(abs(z) - 31.35, y - .6)
        if (r < 3.2) return 0x130f11
        if (r < 6.15) return r > 5.43 ? 0x241918 : y > 0 ? 0x39221c : 0x74452c
        const shade = .62*soft(v,.64,1) + .39*(1-soft(sin(PI*u),0,.42))
        return scratch.copy(paint(0xf5e7de)).lerp(paint(0xae7668),shade)
      },
      'eyes',
    )
    oval(0xffffff, pt(2.2, 31.1 + s * 1.85, 4.03), [0.64, 1.17, 1.06], 8, 'eyes')
    oval(0xf3e4ce, pt(-1.4, 31.1 - s * 2.28, 3.92), [0.38, 0.46, 0.55], 6, 'eyes')
    const edge = moving()
    strand(
      0x231519,
      Array.from({ length: 15 }, (_, i) => eye(i / 14, 1)),
      (t) => 0.22 + sin(t * PI) ** 0.63 * (.61 + .94 * t),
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
      const y = 2.3 * u - 1.18 - 2.3 * sin(PI * u)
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
    yield
  }

  // A soft lip line curves with the small smile when she looks up.
  function mouth(u, v, jaw, rounded, grin, annoyed) {
    const z = (u - 0.5) * (46.5 + 5.8 * jaw - 16 * rounded + 5.8 * grin - 2.5 * annoyed)
    const w = sin(u * PI)
    if (annoyed && v > 0.5) v = Math.max(0.5, 1.5 * v - 0.5)
    const press = 1 - annoyed * (0.72 - 0.52 * soft(abs(v - 0.5), 0.07, 0.4))
    const seam = -62 + (2.25 - 6.5 * annoyed) * (1 - w) + .6 * (u-.5)
    const y = seam + press * (v - .5) * (12.2 + 2.9 * bell(abs(z) - 5.5, 4)) * w ** .72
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
      const lip = v < .5 ? 0xd37d76 : 0xb45b5b
      const seam = bell(v-.5,.073)
      return scratch.copy(paint(lip)).lerp(paint(0x6d3436),.87*seam)
        .lerp(paint(skin), .32 * soft(abs(v-.5),.34,.5)+.17*(1-w))
    },
    'expression',
  )

  yield
  const surfaces = { hair: createHairGeometry() }
  yield

  for (const [finish, { points, colors, ids, distant, rings }] of batches) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.scale(0.001, 0.001, 0.001)
    finishSurface(geo, ids, distant)
    joinRings(geo, rings)
    if (finish === 'matte') {
      const uv = [], mask = []
      for (let i=0;i<points.length;i+=3) {
        uv.push((points[i+2]+.44*points[i])/92, points[i+1]/92)
        mask.push(255)
      }
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      geo.setAttribute('skinMask',new T.Uint8BufferAttribute(mask,1,true))
    }
    if (finish === 'eyes') {
      // Send two weights per frame instead of uploading all the eye vertices.
      const delta = geo.attributes.position.array.map((p, i) => closed[i] * 0.001 - p)
      geo.morphTargetsRelative = true
      geo.morphAttributes.position = [new T.BufferAttribute(delta, 3), new T.Float32BufferAttribute(gaze, 3)]
    }
    if (finish === 'expression') {
      geo.morphAttributes.position = expressions.map(({ points }) => new T.Float32BufferAttribute(points, 3))
    }
    surfaces[finish] = geo
  }
  return surfaces
}

// Materials, animation callbacks and the skeleton stay local to the active
// scene. The worker only provides the immutable geometry for this one rig.
function* makePassengerHead(matte, prepared) {
  const surfaces = prepared ?? (yield* sculptFace())
  const head = new T.Group()
  head.name = 'passenger-face'
  addHair(head, surfaces.hair)
  const properties = {
    eyes: { roughness: 0.36 },
    expression: { roughness: 0.69 },
    gold: { roughness: 0.26, metalness: 0.68 },
  }
  for (const [finish, geo] of Object.entries(surfaces)) {
    if (finish === 'hair') continue
    const mat = finish === 'matte' ? matte : new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      ...properties[finish],
    })
    if (finish === 'expression') mat.onBeforeCompile = shader => wrapDiffuse(shader, true)
    const mesh = new T.Mesh(geo, mat)
    mesh.name = 'Companion ' + finish
    if (finish === 'eyes') {
      head.userData.blink = (amount, look) => {
        mesh.morphTargetInfluences[0] = amount
        mesh.morphTargetInfluences[1] = (1 - amount) * look
      }
    }
    if (finish === 'expression') {
      head.userData.speak = (wide, round, grin = 0, annoyed = 0) => {
        mesh.morphTargetInfluences[0] = wide
        mesh.morphTargetInfluences[1] = round
        mesh.morphTargetInfluences[2] = grin
        mesh.morphTargetInfluences[3] = annoyed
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
export function createCompanion(scene, matte = companionMaterial(), face) {
  return stagedBuild(() => buildCompanion(scene, matte, face))()
}

function* buildCompanion(scene, matte, face, prepared) {
  if (!face) face = yield* makePassengerHead(matte)
  const body = prepared ?? (yield* sculptBody(!!matte.normalMap))
  const { root, spine, neck, left, right } = makePassengerBody(face, matte, body)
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
    const ankle = new T.Quaternion().setFromEuler(new T.Euler(0, 0.1 * side, 0.548 + 0.018 * side, 'YZX'))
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
    const phase = beat - step
    // A quick downstroke, brief contact, and slower release. Neighboring
    // fingers curl a little without ever touching the keyboard.
    const press = active * (smoothstep(phase, .22, .47) - smoothstep(phase, .53, .91))
    const finger = fingers[step % fingers.length]
    const morphs = limb.hand.morphTargetInfluences
    for (let i = 0; i < morphs.length; i++) {
      const loose = .08 + .05 * sin(2.1 * time + i + side)
      morphs[i] = lerp(loose, i === finger ? 1 : abs(i - finger) === 1 ? .21 : .04, press)
    }
    const sweep = sin(3.1 * time + 2 * side)
    const settle = 1 - press
    const relax = 1 - active
    target.set(
      home.x + .093 + side * .004 + .01 * active * sin(4.9 * time + side) + .008 * relax,
      // Key face + 36.8 mm of fingertip reach in local units.
      home.y + .0146 + upperScale * .0368 + settle * (.003 + side * .001 + .0014 * sweep - .006 * relax),
      home.z + side * (.077 + active * .014 * sweep + .004 * relax) + .004,
    )
    target.applyQuaternion(inverse).multiplyScalar(1 / upperScale)
    pole.set(0, -1, side * (.215 + .035 * relax) + .045).applyQuaternion(inverse)
    handAngle.y = -side * (.106 + .024 * sweep + .055 * relax)
    handAngle.z = -PI / 2 + settle * (.015 * sweep + .015 * relax)
    hand.setFromEuler(handAngle).premultiply(inverse)
    solve(limb.shoulder, limb.elbow, limb.wrist, target, pole, hand)
  }

  function lid(time, at) {
    const t = time - at
    return smoothstep(t, -.064, 0) - smoothstep(t, .032, .145)
  }

  function update(time) {
    const glance = islandGlance(time)
    const pause = typingPause(time)
    const typing = typingActivity(time, pause)
    // Reuse the original two idle oscillators: a relaxed breath and a slower
    // seated weight transfer. The shirt and hair already follow these joints.
    const breath = sin(time * 1.43 + .24 * sin(.61 * time))
    const shift = sin(time * .72)
    spine.rotation.set(
      -.021 + shift * .016 + .025 * pause,
      .025 + .055 * glance + .008 * sin(.8 * time),
      .207 + .012 * breath - .034 * pause,
      'YXZ',
    )
    inverse.copy(spine.quaternion).invert()

    // Solve the gaze in spine space, allowing for the height of the eyes
    // above the neck joint. Glance at the cat between bursts of typing.
    target.copy(screen).lerp(tabby, glance).applyQuaternion(inverse).addScaledVector(neck.position, -upperScale)
    const yaw = Math.atan2(target.z, -target.x)
    const pitch =
      Math.atan2(-target.y, Math.hypot(target.x, target.z)) + Math.asin((0.086 * upperScale) / target.length())
    neck.rotation.set(
      0.022 * shift + 0.07 * glance,
      yaw + 0.015 * sin(time * 1.24),
      pitch + 0.009 * breath,
      'YZX',
    )
    // Rest the eyes between bursts and briefly close them on the turn.
    const t = time % 13.8
    const blink = lid(t, 2.13) + lid(t, 5.39) + lid(t, 7.67) + lid(t, 11.58) + .72 * lid(t, 11.91)
    // Lead the turn slightly with the eyes, then settle as the head catches up.
    const lead = islandGlance(time + 0.16) - glance
    face.userData.blink(blink, 0.12 * sin(time * 2.7) * (1 - glance) + 0.9 * lead)
    face.userData.speak(0, 0, 0.13 + 0.27 * glance + 0.035 * shift)
    face.userData.motion(.055 * shift + .018 * breath - .065 * lead, .12)

    const beat = 2.46 * time + 0.18 * sin(3.52 * time) + 0.1 * sin(1.32 * time)
    type(left, 1, time, beat, typing)
    type(right, -1, time, beat + 3.5 + .14 * sin(2.8 * time), typing)
  }
  root.updateMatrixWorld(true)
  face.userData.bindHair(neck, spine)
  update(0)
  return update
}

// Build once in the idle queue, or on first sight if the player turns early. Animation still requires a visible island or reflection.
export function kitchenCompanion(scene, prepared) {
  const anchor = new T.Group()
  anchor.name = 'Companion'
  scene.add(anchor)
  let animate, matte, body, lastPose = -Infinity
  const prepareFace = stagedBuild(function* () {
    matte = companionMaterial()
    const surfaces = prepared?.take()
    body = surfaces?.body
    return yield* makePassengerHead(matte, surfaces?.head)
  })
  const prepare = stagedBuild(function* () {
    const face = prepareFace()
    animate = yield* buildCompanion(anchor, matte, face, body)
    body = null
    anchor.children[0].name = 'Seated typist'
  })
  function update(time, dt, reflection, eye) {
    anchor.userData.reusePose = false
    if (!anchor.visible && !reflection) {
      lastPose = -Infinity
      return false
    }
    // Distant typing and breathing sample absolute time. The nearby
    // keyboard and every first frame after being hidden stay responsive.
    if (eye && animate && (eye.x-islandSeat.x)**2 + (eye.z-islandSeat.z)**2 > 16) {
      const hz = scene.userData.tier === 0 && scene.userData.constrained ? 12 : 24
      if (Math.floor(time*hz) === Math.floor(lastPose*hz)) {
        anchor.userData.reusePose = true
        return true
      }
    }
    lastPose = time
    prepare()
    animate(time, dt)
    return true
  }
  update.prepareFace = prepareFace
  update.prepare = prepare
  return update
}
