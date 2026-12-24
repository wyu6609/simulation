// Adapted from William Yu's Pearl Garage passenger model and animated handset:
// https://github.com/wyu6609/pearl-garage/tree/main/src/model
// passengerHead.js, passengerBody.js, passengerPhone.js, passenger.js and footwell.js.
// Keep the original hair rig, rose fabric, hand morph targets, sneakers and feed.
// The seated pose, cloth and character animation are local to this scene.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const { clamp } = T.MathUtils
const vec = (...args) => new T.Vector3(...args)
const up = vec(0, 1, 0),
  down = vec(0, -1, 0)

const { PI, sin, cos, abs } = Math
const { lerp, smoothstep } = T.MathUtils
// Metres, sole to crown in the upright rest pose. The hair mesh extends
// 121 mm above the head origin. Keep the seat height independent of stature.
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

// The same repeating rose print is cut along two different grain lines.
// Paint in sRGB so the pale fabric keeps its colour under the garage lights.
function rosePrint() {
  const n = 256
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const a = (tau * (i % n)) / n,
      b = (tau * Math.floor(i / n)) / n
    const wash =
      0.5 +
      0.18 * sin(2 * a + b + sin(3 * b)) +
      0.21 * cos(a - b + sin(2 * a)) +
      0.12 * cos(3 * b - 4 * a) +
      0.04 * sin(11 * a + 7 * b)
    const flax = 5 * sin(i * 3.11)
    data.set([231 - wash * 101 + flax, 205 - wash * 34 + flax, 186 - wash * 61 + flax, 255], 4 * i)
  }
  function stroke(x, y, w, h, angle, rgb, alpha) {
    const c = cos(angle),
      s = sin(angle)
    const r = Math.ceil(Math.max(w, h))
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const u = (i * c + j * s) / w,
          v = (j * c - i * s) / h
        const a = alpha * (1 - smoothstep(u * u + v * v, 0.23, 1))
        if (!a) continue
        const k = 4 * (((Math.round(y + j) + n) % n) * n + ((Math.round(x + i) + n) % n))
        for (let m = 0; m < 3; m++) data[k + m] = lerp(data[k + m], rgb[m], a)
      }
  }
  for (const [x, y, r, a] of [
    [44, 43, 30, 0.8],
    [176, 145, 36, 2.7],
    [60, 208, 18, -1.4],
    [240, 92, 14, 2.1],
    [139, 15, 17, 3.8],
  ]) {
    for (let j = 0; j < 6; j++) {
      const angle = a + j * 1.29 + 0.42 * sin(j)
      const px = x + 1.43 * r * cos(angle),
        py = y + 1.43 * r * sin(angle)
      const tilt = angle + 0.48 * sin(j)
      stroke(px, py, r * 1.22, r * 0.42, tilt, j % 2 ? [66, 115, 78] : [107, 140, 85], 0.68)
      stroke(px, py, r * 0.83, r * 0.06, tilt, [206, 220, 150], 0.53)
    }
    stroke(x, y, r * 1.19, r * 1.15, 0, [192, 98, 122], 0.72)
    for (let j = 0; j < 17; j++) {
      const angle = a + j * 2.4,
        rad = r * (1 - j * 0.055)
      const px = x + 0.69 * rad * cos(angle),
        py = y + 0.69 * rad * sin(angle)
      stroke(px, py, rad * 0.49, rad * 0.86, angle, [169, 78, 97], 0.77)
      stroke(
        px + 0.17 * rad * cos(angle),
        py + 0.17 * rad * sin(angle),
        rad * 0.39,
        rad * 0.81,
        angle,
        j % 2 ? [255, 217, 208] : [255, 176, 194],
        0.95,
      )
    }
  }
  const texture = new T.DataTexture(data, n, n)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

// Body sections in millimetres, one indexed mesh per joint. The origin of
// each moving part is its anatomical hinge, not the centre of its geometry.
function shape(material, draw) {
  const vertices = [],
    colors = [],
    indices = [],
    uv = []
  const tint = new T.Color()
  function patch(color, n, m, sample) {
    const offset = vertices.length / 3
    tint.setHex(color)
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const [x, y, z, k = 1, u = i / n, v = j / m] = sample(i / n, j / m)
        vertices.push(x * 0.001, y * 0.001, z * 0.001)
        colors.push(tint.r * k, tint.g * k, tint.b * k)
        uv.push(u, v)
        if (i < n && j < m) {
          const a = offset + j * (n + 1) + i
          indices.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1)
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
  if (material.map) geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return new T.Mesh(geometry, material)
}

// Fit the skin, ribbons and bodice with the same cross-sections.
// Blend from the waist into a shorter torso and slope the collarbone
// down to each arm socket, leaving the base of the neck undistorted.
function torsoSection(x, y, z) {
  const upper = smoothstep(y, 0.1, 0.45)
  const collar = smoothstep(y, 0.354, 0.51)
  const slope = smoothstep(abs(z), 0.038, 0.188)
  const waist = 1 - smoothstep(y, 0.196, 0.355)
  const width = 0.955 - 0.065 * upper - 0.045 * collar * slope - 0.054 * waist * smoothstep(y, 0.065, 0.17)
  return [x * (0.964 - 0.034 * upper), y - (0.555 - neckHeight) * upper - 0.033 * collar * slope, z * width]
}

function fitTorso(mesh) {
  const { position } = mesh.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(i, ...torsoSection(position.getX(i), position.getY(i), position.getZ(i)))
  }
  mesh.geometry.computeVertexNormals()
  return mesh
}

function shoulders(loft, patch, piping) {
  loft(
    [
      [223, 70, 100],
      [285, 74, 122],
      [339, 79, 134],
      [366, 83, 138],
      [394, 85, 138],
      [420, 84, 139],
      [452, 77, 151],
      [474, 68, 165],
      [490, 59, 170],
      [502, 55, 166],
      [510, 51, 154],
      [516, 47, 135],
      [521, 45, 111],
      [527, 43, 82],
      [531, 42, 66],
      [538, 41, 51],
      [555, 40, 43, 0, 0, 0.9],
      [592, 41, 40, 0, 0, 0.76],
      [631, 43, 39, 0, 0, 0.68],
    ],
    skin,
    36,
  )
  for (const s of [-1, 1]) {
    // Narrow shoulder tape and crossed halter ribbons.
    const strap = [
      [-76, 393, 99 * s],
      [-62, 434, 106 * s],
      [-57, 470, 110 * s],
      [-43, 502, 115 * s],
      [-19, 517, 117 * s],
      [4, 521, 118 * s],
      [30, 513, 118 * s],
      [49, 494, 120 * s],
      [57, 463, 115 * s],
      [65, 419, 101 * s],
      [69, 362, 96 * s],
    ]
    const ribbon = [
      [-78, 390, 99 * s],
      [-75, 433, 83 * s],
      [-78, 466, 45 * s],
      [-68 - 2 * s, 493, 0],
      [-52, 515, -35 * s],
      [-28, 531, -54 * s],
      [15, 537, -51 * s],
      [52, 523, -42 * s],
      [59, 510, 0],
    ]
    piping(0xc79896, strap, 4.1)
    piping(0xa6b693, ribbon, 4)
    piping(
      pearl,
      ribbon.map(([x, y, z]) => [x - 2.5, y + 1.5, z]),
      1.3,
    )
    piping(
      0xe5c890,
      [
        [-60, 515, 23 * s],
        [-58, 509, 49 * s],
        [-52, 505, 80 * s],
        [-49, 499, 103 * s],
      ],
      1.7,
    )
  }
}

function bodice(loft, patch) {
  const ribs = [
    [50, 110, 160, 0],
    [116, 90, 134, 0],
    [167, 81, 119, 0],
    [224, 86, 121, 0],
    [280, 92, 130, -2],
    [322, 103, 138, -8],
    [355, 109, 142, -13],
    [381, 103, 140, -10],
    [407, 90, 138, -6],
    [430, 87, 136, -5],
  ]
  patch(0xffffff, 64, 36, (u, v) => {
    const a = (u - 0.5) * tau,
      c = cos(a),
      s = sin(a)
    const y = lerp(76, 362 + 26 * c + 24 * sin(2 * a) ** 2 * Math.max(0, c), v)
    const i = ribs.findIndex((row) => row[0] >= y)
    const j = Math.max(0, i - 1)
    const t = i > 0 ? (y - ribs[j][0]) / (ribs[i][0] - ribs[j][0]) : 0
    const at = (k) => lerp(ribs[j][k], ribs[i][k], t)
    const crease = sin(0.21 * y + 3 * s + sin(2 * a)) * (1 - smoothstep(y, 196, 342))
    const seam = Math.exp(-((Math.abs(a) - 0.61) ** 2) * 850) + Math.exp(-a * a * 1400)
    const fold =
      2.2 * crease +
      1.6 * seam +
      2 * smoothstep(v, 0.967, 1) +
      1.5 * sin(0.37 * y - 5 * c) * smoothstep(v, 0.68, 0.9) * Math.max(c, 0)
    const tint = 1 + 0.096 * crease - 0.22 * seam + 0.12 * smoothstep(v, 0.943, 1)
    return [at(3) - (at(1) + fold) * c, y, (at(2) + fold) * s, tint, u * 2, y / 425]
  })
}

function fingers(loft, patch, piping, thumb) {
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
  for (const [z, dz, l, r] of [
    [-24, -4, 67, 8],
    [-8, 0, 74, 8],
    [8, 2, 68, 7.7],
    [23, 6, 54, 7],
  ]) {
    loft(
      [
        [-69, r, r, 0, z],
        [-87, r, r, 0, z],
        [-85 - l * 0.43, r * 0.85, r * 0.96, 2, z + dz * 0.4],
        [-85 - l * 0.71, r * 0.81, r * 0.88, 6, z + dz * 0.7],
        [-82 - l, r * 0.74, r * 0.8, 11, z + dz],
        [-85 - l, 0, 0, 12, z + dz],
      ],
      skin,
      8,
    )
  }
  thumb.start = loft(
    [
      [-12, 1, 1, 2, -17],
      [-28, 14, 14, 6, -24],
      [-44, 13, 14, 12, -34],
      [-64, 10, 10, 19, -43],
      [-79, 8, 8, 25, -46],
      [-84, 0, 0, 27, -46],
    ],
    skin,
    12,
  )
  thumb.end = piping(
    thread,
    Array.from({ length: 13 }, (_, j) => [19 * cos((j * PI) / 6), 5, 25 * sin((j * PI) / 6)]),
    1.8,
  )
}

function handShape(material) {
  const thumb = {}
  const hand = shape(material, (...parts) => fingers(...parts, thumb))
  const pos = hand.geometry.attributes.position
  const hold = pos.clone()
  for (let i = 0; i < pos.count; i++) {
    const d = -pos.getY(i) - 0.076
    if (d <= 0) continue
    const angle = d / 0.025
    hold.setXYZ(i, pos.getX(i) + 0.025 * (1 - cos(angle)), -0.076 - 0.025 * sin(angle), pos.getZ(i) * 0.9)
  }
  // A second grip wraps the fingertips around the far edge of the case.
  // The thumb has a separate travel so it can drag and release the feed.
  const cradle = pos.clone(),
    swipe = pos.clone()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    if (i >= thumb.start && i < thumb.end) {
      const reach = smoothstep(-y, 0.019, 0.08)
      cradle.setXYZ(i, x + 0.01 * reach, y - 0.012 * reach, z + 0.004 * reach)
      swipe.setXYZ(i, x - 0.001 * reach, y - 0.016 * reach, z - 0.019 * reach)
    } else if (y < -0.085) {
      const bend = smoothstep(-y, 0.106, 0.158)
      cradle.setXYZ(i, x + 0.004 * bend, y + 0.012 * bend, z)
    }
  }
  hand.geometry.morphAttributes.position = [hold, cradle, swipe]
  hand.updateMorphTargets()
  return hand
}

function sneaker(material) {
  // Keep the existing shoe's sculpted toe, ventilation and criss-cross
  // laces but use a low white leather upper with a gum rubber outsole.
  const shoe = makeShoe(material)
  const attr = shoe.geometry.attributes.color
  const palette = new Map(
    [
      [0x141518, 0xb5a18d],
      [0xb7b6b0, 0xf3efe5],
      [0x2b2f36, 0xfbfafa],
      [0x17191e, 0xdddde2],
      [0x737882, 0xfffefe],
    ].map(([a, b]) => [a, new T.Color(b)]),
  )
  const color = new T.Color()
  for (let i = 0; i < attr.count; i++) {
    const key = color.fromBufferAttribute(attr, i).getHex()
    const c = palette.get(key)
    if (c) attr.setXYZ(i, c.r, c.g, c.b)
  }
  shoe.geometry.scale(0.94, 0.9, 0.92).translate(0.053, -0.071, 0)
  return shoe
}

// One vertex-colour batch per rigid part, including the tread and laces.
function build(material, draw) {
  const parts = []
  function add(geometry, color, x = 0, y = 0, z = 0, tilt = 0) {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry
    geo.deleteAttribute('uv')
    geo.rotateZ(tilt).translate(x, y, z)
    const c = new T.Color(color)
    const rgb = new Float32Array(geo.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
    parts.push(geo)
  }
  const box = (color, x, y, z, d, h, w, r = 0.002, tilt = 0) =>
    add(r ? new RoundedBoxGeometry(d, h, w, 1, r) : new T.BoxGeometry(d, h, w), color, x, y, z, tilt)
  function cord(color, points, r) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    add(new T.TubeGeometry(path, points.length * 2, r, 4, false), color)
  }
  function rings(color, rows, section) {
    const pts = [],
      idx = [],
      n = 16
    rows.forEach((row, i) => {
      for (let j = 0; j < n; j++) {
        const angle = (2 * PI * j) / n
        pts.push(...section(row, cos(angle), sin(angle)))
        if (!i) continue
        const a = i * n + j,
          b = i * n + ((j + 1) % n)
        idx.push(a, b, a - n, b, b - n, a - n)
      }
    })
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    add(g, color)
  }
  draw(box, cord, rings)
  const mesh = new T.Mesh(mergeGeometries(parts), material)
  for (const g of parts) g.dispose()
  return mesh
}

function makeShoe(material) {
  // Sections run from the heel out to the toe. The ball of the sole
  // sits exactly at (-.196, 0, 0) in this frame.
  return build(material, (box, cord, rings) => {
    const shape = [
      // length, half-width, outsole height, upper height
      [-0.006, 0.001, 0.006, 0.042],
      [0.002, 0.03, 0.003, 0.085],
      [0.025, 0.041, 0, 0.103],
      [0.064, 0.043, 0, 0.107],
      [0.091, 0.042, 0.003, 0.101],
      [0.119, 0.044, 0.004, 0.092],
      [0.154, 0.049, 0, 0.078],
      [0.193, 0.052, 0, 0.063],
      [0.215, 0.05, 0, 0.06],
      [0.236, 0.042, 0.003, 0.056],
      [0.25, 0.028, 0.009, 0.049],
      [0.257, 0.001, 0.016, 0.034],
    ]
    const round = (t, p) => Math.sign(t) * Math.abs(t) ** p
    const layer = (color, low, high, scale, power) =>
      rings(color, shape, ([x, w, b, h], c, s) => {
        const top = high ? b + high : h
        return [-x, T.MathUtils.lerp(b + low, top, 0.5 + 0.5 * round(c, power)), w * scale * round(s, power)]
      })
    layer(0x141518, 0, 0.011, 1, 0.35)
    layer(0xb7b6b0, 0.006, 0.021, 1.005, 0.38)
    layer(0x2b2f36, 0.017, null, 0.98, 0.76)
    for (const s of [-1, 1]) {
      cord(
        0x17191e,
        [
          [-0.01, 0.042, s * 0.035],
          [-0.08, 0.043, s * 0.042],
          [-0.14, 0.048, s * 0.046],
          [-0.19, 0.04, s * 0.051],
          [-0.235, 0.033, s * 0.041],
        ],
        0.0035,
      )
      cord(
        0x17191e,
        [
          [-0.072, 0.093, s * 0.028],
          [-0.116, 0.08, s * 0.032],
          [-0.181, 0.058, s * 0.031],
        ],
        0.006,
      )
    }
    for (let i = 0; i < 6; i++) {
      const x = 0.085 + i * 0.0165,
        h = 0.107 - (x - 0.085) * 0.388
      for (const s of [-1, 1]) {
        cord(
          0x737882,
          [
            [-x, h - 0.014, s * 0.03],
            [-x - 0.008, h - 0.001 + s * 0.001, 0],
            [-x - 0.016, h - 0.018, -s * 0.03],
          ],
          0.0022,
        )
      }
    }
    for (let i = 0; i < 4; i++) {
      for (let j = -2; j <= 2; j++)
        box(
          0x141518,
          -0.199 - i * 0.008,
          0.062 - (i * 0.0013 + j * j * 0.00095),
          j * 0.01,
          0.0026,
          0.001,
          0.0026,
          0,
        )
    }
  })
}

// The rose skirt follows the two thighs over the knees. The lower section is
// fixed on the cushion, while the waist seam moves with the breathing cycle.
function skirt(root, material, left, right, spine, top) {
  const n = 64,
    m = 32
  const mesh = shape(material, (_, patch) => {
    patch(0xffffff, n, m, (u, v) => {
      const d = lerp(-0.076, 0.737, v)
      const tint = 1 - 0.16 * Math.exp(-((d - 0.224) ** 2) * 8000) + 0.09 * cos(tau * 12 * u)
      return [0, 0, 0, tint, u * 2, -d / 0.425]
    })
  })
  mesh.name = 'passenger-skirt'
  root.add(mesh)
  const geo = mesh.geometry,
    pos = geo.attributes.position
  pos.setUsage(T.DynamicDrawUsage)
  geo.boundingSphere = new T.Sphere(new T.Vector3(-0.18, -0.1, 0), 0.7)
  const join = top.geometry.attributes.position,
    waist = new T.Vector3()
  const knee = new T.Vector3(),
    ankle = new T.Vector3()
  const center = new T.Vector3(),
    delta = new T.Vector3()
  let settled = false
  return function drape() {
    if (!settled) {
      for (const { hip, knee: k, ankle: a } of [left, right]) {
        const p = k.position.clone().applyQuaternion(hip.quaternion).add(hip.position)
        knee.addScaledVector(p, 0.5)
        const foot = a.position.clone().applyQuaternion(k.quaternion).applyQuaternion(hip.quaternion).add(p)
        ankle.addScaledVector(foot, 0.5)
        delta.addScaledVector(foot, hip.position.z > 0 ? 0.5 : -0.5)
      }
    }
    const pitch = Math.atan2(-knee.x, -knee.y)
    for (let j = 0; j <= m; j++) {
      const d = lerp(-0.076, 0.737, j / m)
      if (settled && d >= 0.009) break
      const calf = Math.max(0, (d - thighLength) / shinLength)
      center
        .copy(knee)
        .multiplyScalar(clamp(d / thighLength, 0, 1))
        .lerp(ankle, calf)
      if (d < 0) center.y = -d
      const flare = smoothstep(d, 0.21, 0.49)
      const tilt = pitch * smoothstep(d, -0.022, 0.137) * (1 - smoothstep(d, 0.295, 0.505))
      const width =
        0.146 +
        0.017 * smoothstep(d, -0.076, 0.006) -
        0.019 * smoothstep(d, 0.05, 0.21) +
        0.015 * flare +
        0.013 * calf +
        calf * (abs(delta.z) - 0.083)
      const depth =
        0.103 +
        0.013 * smoothstep(d, -0.076, 0.006) -
        0.024 * smoothstep(d, 0.033, 0.189) -
        flare * 0.018 +
        calf * 0.021
      for (let i = 0; i <= n; i++) {
        const a = tau * (i / n - 0.5),
          c = cos(a),
          s = sin(a)
        const wave = sin(a * 12 + sin(3 * a - 2 * d))
        const fold =
          0.002 * sin(126 * d + 3 * s) * (1 - flare) +
          (0.002 + 0.016 * flare) * (wave + 0.32 * sin(a * 20 + d * 9))
        const bend = (depth + fold) * c
        let x = center.x - bend * cos(tilt),
          z = center.z + (width + fold) * s
        let y = center.y + bend * sin(tilt) + calf * 0.007 * wave
        if (d < 0.009) {
          waist.fromBufferAttribute(join, i).multiplyScalar(upperScale).applyQuaternion(spine.quaternion)
          const t = smoothstep(d, -0.076, 0.009)
          x = lerp(waist.x, x, t)
          y = lerp(waist.y - 0.076 - d, y, t)
          z = lerp(waist.z, z, t)
        }
        pos.setXYZ(j * (n + 1) + i, x, y, z)
      }
    }
    pos.needsUpdate = true
    if (!settled) geo.computeVertexNormals()
    settled = true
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
  const satin = new T.MeshStandardMaterial({
    map: rosePrint(),
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.58,
  })
  const top = fitTorso(shape(satin, bodice))
  spine.add(fitTorso(shape(matte, shoulders)), top)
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
  const leg = shape(matte, (loft) =>
    loft([
      [-182, 0, 0],
      [-202, 41, 36, 7],
      [-232, 43, 37, 8],
      [-280, 34, 31, 4],
      [-341, 26, 24],
      [-384, 27, 24],
      [-406, 23, 23],
      [-420, 0, 0],
    ]),
  )
  const shoe = sneaker(matte)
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
    segment(ankle, shoe)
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
  const drape = skirt(root, satin, left, right, spine, top)

  return { root, spine, neck, left, right, updateCloth: drape }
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
    if (!batches.has(finish)) batches.set(finish, { points: [], colors: [], ids: [] })
    const { points, colors, ids } = batches.get(finish)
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
      // Sculpt features directly into the face, keeping the profile
      // continuous even when viewed across the cabin.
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
    // Channel highlights from the part to the tips. Keep a solid lining
    // in the back of the drape so it also reads in the passenger mirror.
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
  for (const [finish, { points, colors, ids }] of batches) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setIndex(ids)
    geo.scale(0.001, 0.001, 0.001)
    geo.computeVertexNormals()
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      ...properties[finish],
    })
    if (finish === 'eyes') head.userData.blink = blinkController(geo.attributes.position, closed, gaze)
    const mesh = finish === 'hair' ? new T.SkinnedMesh(geo, mat) : new T.Mesh(geo, mat)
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
      // Pull the drape closer to the back when leaning into the headrest.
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

// Keep the dynamic eye buffer small and skip unchanged frames.
function blinkController(position, closed, gaze) {
  position.setUsage(T.DynamicDrawUsage)
  const open = position.array.slice()
  const delta = open.map((p, i) => closed[i] * 0.001 - p)
  let last = 0,
    lastLook = 0
  return (amount, look = 0) => {
    if (last === amount && lastLook === look) return
    last = amount
    lastLook = look
    const shift = (1 - amount) * look
    for (let i = 0; i < open.length; i++) position.array[i] = open[i] + amount * delta[i] + shift * gaze[i]
    position.needsUpdate = true
  }
}

const width = 128
const postHeight = 224
const screenRows = 272
const palettes = [
  // Zenith, horizon, distant hills, shore, foreground.
  [0x509ad8, 0xffdfaa, 0x719692, 0x28585b, 0x16505e],
  [0x392e64, 0xff986b, 0x98536e, 0x302b4c, 0x272148],
  [0x198ab6, 0xc3fbf5, 0x6eb1a7, 0x167975, 0x9fddbb],
  [0x465379, 0xfce0dd, 0xc4b4c1, 0x575477, 0x303653],
  [0x558bca, 0xffcf79, 0xd98c55, 0x8c4937, 0x542326],
  [0x080d30, 0x62558b, 0x222448, 0x0c162b, 0x08152d],
  [0x8bb5e0, 0xf0f6ff, 0xdde8f4, 0x667fa1, 0x1c3955],
  [0x9186c3, 0xffcfb4, 0xc38591, 0x6f425a, 0x40243d],
  [0x215c83, 0xd0e3b3, 0x91ae82, 0x40553e, 0x193831],
  [0x69b7d5, 0xfbf7ed, 0xbed3d8, 0x4a6a7d, 0x2b6979],
]

// Draw the whole feed once. The texture wraps vertically so the screen
// can coast continuously under the stationary glass, camera and thumb.
function makeFeed() {
  const height = postHeight * palettes.length
  const data = new Uint8Array(width * height * 4).fill(255)
  let seed = 57
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function mix(a, b, amount) {
    const t = Math.max(0, Math.min(1, amount))
    const channel = (n) => ((1 - t) * ((a >> n) & 255) + t * ((b >> n) & 255)) << n
    return channel(16) | channel(8) | channel(0)
  }
  palettes.forEach(([sky, horizon, hills, shore, water], post) => {
    function pixel(x, y, rgb) {
      const i = 4 * ((height - post * postHeight - 1 - y) * width + x)
      data[i] = rgb >> 16
      data[i + 1] = rgb >> 8
      data[i + 2] = rgb
    }
    function rect(x, y, w, h, c) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) pixel(x + i, y + j, c)
    }
    function dot(x, y, r, c) {
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) pixel(x + i, y + j, c)
    }

    const sun = 24 + ((post * 51) % 80)
    const city = post % 2
    const level = 95 + Math.round(6 * Math.sin(post))
    for (let y = 0; y < 139; y++) {
      const ripple = (noise() - 0.5) * 0.58 * (y - level)
      for (let x = 0; x < width; x++) {
        const dx = x - sun
        const distance = dx * dx + (y - 44) ** 2
        const grain = noise()
        let c = mix(sky, horizon, y / 74)
        c = mix(c, 0xfff5d2, distance < 80 ? 1 : 110 / (distance + 210))
        if (y > 73 + 13 * Math.sin(x * 0.053 + post) + 6 * Math.sin(x * 0.16) + grain * 3) c = hills
        if (city) {
          const roof = level - 13 - Math.abs(Math.sin(Math.floor(x / 9) * 32 + post)) * 38
          if (y > roof) c = x % 3 === 1 && y % 4 === 1 && grain < 0.41 ? horizon : shore
        } else if (y > 81 + 13 * Math.cos(x * 0.041 + post) + grain * 5) c = shore
        if (y >= level) {
          c = mix(water, horizon, (0.47 * (139 - y)) / 48 + 0.1 * grain)
          if (Math.abs(dx + ripple) < 6 + grain * 7) c = mix(c, 0xffefcf, grain * 0.7)
        }
        pixel(x, y + 27, mix(c, 0xffffff, grain * 0.04))
      }
    }
    const ink = 0x252632
    dot(14, 13, 9, sky)
    dot(14, 11, 3, horizon)
    rect(10, 15, 9, 4, shore)
    rect(28, 9, 23 + post * 2, 3, ink)
    rect(28, 15, 15, 2, 0xa3a6ac)
    for (const x of [112, 116, 120]) dot(x, 12, 1, ink)
    dot(10, 176, 3, 0xed4663)
    dot(15, 176, 3, 0xed4663)
    for (let j = 0; j < 6; j++) rect(7 + j, 177 + j, 12 - 2 * j, 1, 0xed4663)
    dot(30, 178, 5, ink)
    dot(30, 178, 3, 0xffffff)
    rect(26, 181, 2, 3, ink)
    rect(113, 173, 8, 10, ink)
    rect(115, 175, 4, 7, 0xffffff)
    rect(7, 191, 23, 3, ink)
    rect(33, 191, 47 + post * 3, 3, 0x7e8087)
    rect(7, 198, 33 + post * 5, 2, 0xa4a4aa)
    rect(7, 207, 19, 2, 0xc6c7d0)
    rect(0, postHeight - 1, width, 1, 0xdbdbe1)
  })
  const texture = new T.DataTexture(data, width, height)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapT = T.RepeatWrapping
  texture.repeat.y = screenRows / height
  texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

// Rounded slab outlines in millimetres. The display faces local +Z.
function outline(w, h, r) {
  const x = w / 2,
    y = h / 2
  const shape = new T.Shape()
  shape.moveTo(x - r, -y)
  shape.absarc(x - r, -y + r, r, -Math.PI / 2, 0)
  shape.absarc(x - r, y - r, r, 0, Math.PI / 2)
  shape.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI)
  shape.absarc(-x + r, -y + r, r, Math.PI, 1.5 * Math.PI)
  return shape
}

// One draw for the satin case, controls, raised lenses and glass surround.
function handset() {
  const parts = []
  function add(tint, geometry) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry
    part.deleteAttribute('uv')
    const color = new T.Color(tint)
    const rgb = new Float32Array(3 * part.attributes.position.count)
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i)
    part.setAttribute('color', new T.BufferAttribute(rgb, 3))
    parts.push(part)
  }
  function slab(color, x, y, z, w, h, r, depth, bevel) {
    const part = new T.ExtrudeGeometry(outline(w, h, r), {
      depth,
      bevelEnabled: !!bevel,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 2,
      curveSegments: 3,
    })
    add(color, part.translate(x, y, z))
  }
  function disk(color, x, y, z, radius, depth) {
    add(color, new T.CylinderGeometry(radius, radius, depth, 12).rotateX(Math.PI / 2).translate(x, y, z))
  }
  const glass = 0x0a0c12,
    trim = 0xabc1b7
  slab(0x91ab9f, 0, 0, -3.3, 74, 154, 11, 6.6, 1.2)
  slab(glass, 0, 0, 4, 73, 153, 11, 0.6, 0.24)
  slab(glass, 0, 67.7, 5, 20, 5, 2.4, 0.28, 0)
  disk(0x243151, 6.9, 67.7, 5.32, 1.5, 0.15)
  slab(glass, 0, -70.2, 5, 25, 1.2, 0.55, 0.3, 0)
  for (const [x, y, h] of [
    [38, 14, 21],
    [-38, 30, 11],
    [-38, 13, 11],
  ])
    add(trim, new T.BoxGeometry(1.6, h, 3.8).translate(x, y, 0))
  slab(trim, 14, 53, -6, 37, 38, 9, 1.5, 0.53)
  for (const [x, y] of [
    [22, 62],
    [22, 44],
    [6.4, 53],
  ]) {
    disk(0x495050, x, y, -6.97, 8.35, 1.5)
    disk(0xd1d6d1, x, y, -7.76, 7.97, 0.34)
    disk(glass, x, y, -7.99, 7.42, 0.31)
    disk(0x202a40, x, y, -8.2, 4.35, 0.25)
    disk(0x0b1022, x, y, -8.36, 2.9, 0.15)
    disk(0x7996ba, x + 1.8, y + 2.7, -8.45, 1, 0.16)
  }
  disk(0xfff0cf, 6.4, 65.5, -6.65, 3.1, 0.6)
  disk(0x282932, 6.4, 40.5, -6.65, 2.8, 0.6)
  const geometry = mergeGeometries(parts)
  return new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.31,
      metalness: 0.28,
    }),
  )
}

// The palm is diagonal behind the upright display, with the wrist below it.
const phoneRoll = 0.86
function makePassengerPhone(wrist) {
  const phone = new T.Group()
  phone.name = 'Passenger phone'
  phone.position.set(0.02, -0.103, -0.03)
  phone.quaternion.set(0.5, -0.5, 0.5, -0.5)
  phone.rotateZ(-phoneRoll)
  phone.scale.setScalar(0.001)
  phone.visible = false
  wrist.add(phone)

  const feed = makeFeed()
  const panel = new T.ShapeGeometry(outline(69, 147, 9), 5)
  const { position, uv } = panel.attributes
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 69 + 0.5, position.getY(i) / 147 + 0.5)
  const screen = new T.Mesh(panel, new T.MeshBasicMaterial({ map: feed, toneMapped: false }))
  screen.position.z = 5.02
  phone.add(handset(), screen)

  return (visible, feedOffset = 0) => {
    phone.visible = visible
    feed.offset.y = 1 - feed.repeat.y * (1 + feedOffset)
  }
}

// Two-bone solver. The end joint has an independent orientation for the
// shoe or the hand. All targets and bend directions are in parent space.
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

// The floor and sofa catch a soft shadow even outside the sunlit area.
function contacts(root) {
  const positions = [],
    colors = [],
    indices = []
  function ellipse(x, surface, z, a, b) {
    const first = positions.length / 3
    positions.push(x, surface - root.position.y, z)
    colors.push(0.018, 0.006, 0.026, 0.57)
    for (let i = 0; i < 20; i++) {
      positions.push(x + a * cos((tau * i) / 20), surface - root.position.y, z + b * sin((tau * i) / 20))
      colors.push(0.018, 0.006, 0.026, 0)
      indices.push(first, first + 1 + ((i + 1) % 20), first + 1 + i)
    }
  }
  ellipse(-0.048, 0.462, 0, 0.276, 0.27)
  for (const s of [-1, 1]) ellipse(-0.548, 0.014, s * 0.09, 0.174, 0.098)
  const geo = new T.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  const mesh = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  )
  mesh.raycast = () => {}
  root.add(mesh)
}

// Keep the character in the passenger rig's native frame, facing local -X.
// All IK targets below are expressed relative to the seated hip.
export function createCompanion(scene) {
  const face = makePassengerHead()
  const { root, spine, neck, left, right, updateCloth } = makePassengerBody(face)
  root.name = 'Companion'
  root.position.set(-2.762, 0.539, 1.704)
  root.rotation.y = PI
  scene.add(root)
  root.updateMatrixWorld(true)
  face.userData.bindHair(neck, spine)
  const phone = makePassengerPhone(left.wrist)
  contacts(root)
  const solve = solver()
  const aim = vec(),
    pole = vec(),
    temp = vec()
  const inverse = new T.Quaternion(),
    hand = new T.Quaternion()
  const phoneAngle = new T.Euler(0, 0, 0, 'YZX')
  const restAngle = new T.Euler(0, 0, 0, 'YXZ')
  const heel = new T.Quaternion(),
    tap = new T.Quaternion()
  const sideAxis = vec(0, 0, 1)
  for (const limb of [left, right]) {
    const sign = limb === left ? 1 : -1
    aim.set(-0.483, 0.087 - root.position.y, sign * 0.086)
    pole.set(aim.y, -aim.x, sign * 0.015)
    solve(limb.hip, limb.knee, limb.ankle, aim, pole, new T.Quaternion().setFromAxisAngle(up, sign * 0.035))
    limb.shin.scale.y = shinLength / 0.389
  }
  heel.copy(left.ankle.quaternion)
  const hands = (limb) => {
    aim
      .add(temp.set(0, 0.076 * upperScale, 0).applyQuaternion(hand))
      .applyQuaternion(inverse)
      .multiplyScalar(1 / upperScale)
    hand.premultiply(inverse)
    solve(limb.shoulder, limb.elbow, limb.wrist, aim, pole, hand)
  }
  // Uneven pauses, a short thumb drag, and a longer inertial coast.
  const drags = [
    [0.76, 0.7],
    [3.45, 0.82],
    [5.12, 0.95],
    [9.16, 0.73],
    [12.51, 0.8],
  ]
  function update(time) {
    const period = 15.38
    let swipe = 0,
      feed = (Math.floor(time / period) * 4) % 140
    for (const [start, length] of drags) {
      const age = (time % period) - start
      swipe += smoothstep(age, 0, 0.18) * (1 - smoothstep(age, 0.24, 0.53))
      feed += length * (0.46 * smoothstep(age, 0, 0.2) + 0.54 * smoothstep(age, 0.1, 0.64))
    }
    const breath = sin(1.77 * time),
      shift = sin(0.86 * time)
    const blink = Math.max(0, cos(1.73 * time + 1 + 0.48 * sin(0.9 * time))) ** 194
    const smile = 0.15 + 0.13 * shift + 0.35 * Math.max(0, sin(0.54 * time - 1)) ** 8
    spine.rotation.set(0.008 * shift, 0.02 * cos(0.57 * time), -0.097 + 0.012 * breath, 'YXZ')
    neck.rotation.set(
      0.045 * sin(1.23 * time),
      0.365 + 0.035 * sin(0.94 * time),
      0.606 + 0.025 * cos(1.23 * time) - 0.042 * swipe,
      'YXZ',
    )
    face.userData.blink(blink, 0.26 + 0.055 * sin(4.2 * time))
    face.userData.speak(0, 0, smile)
    face.userData.motion(0.05 * shift, 1)
    inverse.copy(spine.quaternion).invert()
    aim.set(-0.251 - 0.007 * shift, 0.367 + 0.006 * breath + 0.006 * swipe, 0.121 + 0.009 * shift)
    hand.setFromEuler(phoneAngle.set(PI / 2 + phoneRoll + 0.04 * shift, 0.425, 0.484 - 0.062 * swipe))
    pole.set(0.34, -1, 0.42)
    hands(left)
    left.hand.morphTargetInfluences[1] = 1
    left.hand.morphTargetInfluences[2] = swipe
    phone(true, feed)
    aim.set(-0.271, 0.117 + 0.002 * breath, -0.067)
    hand.setFromEuler(restAngle.set(0, 0.55, -1.62))
    pole.set(0.16, -1, -0.1)
    hands(right)
    right.hand.morphTargetInfluences[0] = 0.18
    const bounce = 0.031 * Math.max(0, sin(time * 1.06)) * (1 + sin(time * 4.8))
    left.ankle.quaternion.copy(heel).multiply(tap.setFromAxisAngle(sideAxis, -bounce))
    updateCloth()
  }
  update(0)
  return update
}
