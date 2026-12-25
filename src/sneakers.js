import * as THREE from 'three'

// Cross sections in millimeters, from the heel to the upturned toe.
// The last four columns give the collar/vamp heights for each last.
const sections = [
  // z, half width, sole lift, low, high, runner, court
  [-145, 10, 4,  87, 143,  98,  92],
  [-137, 32, 1, 104, 155, 114, 108],
  [-116, 43, 0, 107, 159, 111, 114],
  [ -85, 46, 0,  94, 146,  96, 110],
  [ -51, 43, 0,  88, 147,  92, 104],
  [ -18, 44, 0, 102, 142, 108, 107],
  [  15, 48, 0,  90, 112,  94,  94],
  [  48, 52, 0,  77,  84,  78,  79],
  [  76, 54, 0,  68,  71,  68,  70],
  [ 106, 51, 2,  64,  65,  63,  65],
  [ 128, 40, 5,  56,  57,  55,  58],
  [ 141, 24, 9,  46,  48,  47,  48],
  [ 145,  9, 12, 39,  41,  42,  41],
]
const leather = 0, trim = 1, midsole = 2, rubber = 3, lining = 4, lace = 5
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

function sneaker(style) {
  const points = [], indices = []
  const high = style === 1, runner = style === 2, court = style === 3
  function panel(material, a, b, c, d, shade = 1) {
    const n = points.length
    for (const p of [a, b, c, d]) points.push({ p, material, shade })
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  const rows = sections.map(([z, width, lift, ...heights], i) => {
    const h = heights[style]
    const base = runner ? 37 - (z + 145) * 0.051 : court ? 32 : 28
    const sole = base + lift * 0.48
    const center = i > 7 ? -(i - 7) * 0.84 : 0
    const throat = [0, 0.22, 0.56, 0.62, 0.55, 0.49, 0.44, 0.38, 0.31][i] ?? 0.45
    function edge(side) {
      const p = (f, y) => [center + side * width * f, y, z]
      return [p(0.92, lift), p(1, lift + (runner ? 9 : 7)), p(0.99, sole),
        p(0.945, sole + (h - sole) * (i < 5 ? 0.44 : 0.54)),
        p(i < 5 ? 0.89 : 0.79, h - Math.min(10, (h - sole) * 0.39)),
        p(throat, h), p(throat * 0.83, 48)]
    }
    return [edge(-1), edge(1)]
  })

  for (let i = 0; i < rows.length - 1; i++) {
    const [left, right] = rows[i], [nextLeft, nextRight] = rows[i + 1]
    const opening = i >= 1 && i < 5
    for (const side of [0, 1]) {
      const a = rows[i][side], b = rows[i + 1][side]
      function strip(j, material, shade = 1) {
        if (side) panel(material, b[j], a[j], a[j + 1], b[j + 1], shade)
        else panel(material, a[j], b[j], b[j + 1], a[j + 1], shade)
      }
      strip(0, runner && i >= 6 && i <= 8 ? trim : rubber)
      strip(1, midsole)
      strip(2, i < 3 || (i >= 8 && !court) || (runner && i === 6) ? trim : leather, 0.85)
      strip(3, i < 2 || i === 4 || (runner && i === 7) || i >= 10 ? trim : leather)
      strip(4, opening ? (high || runner ? trim : leather) : i < 8 || i >= 10 ? trim : leather)
      if (opening) strip(5, lining, 0.56)
      // Sewn quarter panels, sloping forward across the side of the shoe.
      if (i >= 4 && i <= 6) {
        const lower = i === 4 ? 0.78 : i === 5 ? 0.55 : 0.1
        const upper = i === 4 ? 1 : i === 5 ? 0.87 : 0.43
        const out = (p, q, t) => {
          const r = mix(p, q, t)
          r[0] += side ? 0.8 : -0.8
          return r
        }
        const band = [out(a[3], a[4], lower), out(b[3], b[4], lower - 0.08),
          out(b[3], b[4], upper - 0.08), out(a[3], a[4], upper)]
        panel(court ? midsole : trim, ...(side ? band.reverse() : band))
      }
    }
    const top = opening ? 6 : 5
    const fabric = opening ? lining : i === 0 || i >= 10 ? trim : leather
    panel(fabric, left[top], nextLeft[top], nextRight[top], right[top], opening ? 0.26 : 1)
    panel(rubber, right[0], nextRight[0], nextLeft[0], left[0])
  }
  for (const i of [0, 12]) {
    const [a, b] = i ? rows[i] : rows[i].slice().reverse()
    for (let j = 0; j < 5; j++) panel(j === 0 ? rubber : j === 1 ? midsole : trim, a[j], b[j], b[j + 1], a[j + 1])
  }
  for (const i of [1, 5]) {
    const [a, b] = i === 1 ? rows[i] : rows[i].slice().reverse()
    panel(lining, a[6], b[6], b[5], a[5], 0.68)
  }

  // The tongue follows the instep. Anchor the laces, eyelets and tag to
  // that same surface, including the much steeper high-top profile.
  const tongue = [[-34, high ? 168 : runner ? 128 : 119, 23],
    ...sections.slice(5, 9).map(([z, , , ...h], i) => [z, h[style] + 3, 22 - i * 2])]
  for (let i = 0; i < tongue.length - 1; i++) {
    const [z, y, w] = tongue[i], [endZ, endY, endW] = tongue[i + 1]
    const at = (u, v, lift = 0) => [u * (w + (endW - w) * v), y + (endY - y) * v + lift, z + (endZ - z) * v]
    function ribbon(mat, u, v, to, t, width, lift) {
      panel(mat, at(u, v, lift), at(u, v + width, lift), at(to, t + width, lift), at(to, t, lift))
    }
    ribbon(runner ? lining : leather, -1, 0, 1, 0, 1, 0)
    if (i === 0) {
      ribbon(trim, -0.66, 0.1, 0.66, 0.1, 0.65, 0.6)
      ribbon(lace, -0.4, 0.32, 0.4, 0.32, 0.18, 1)
    } else {
      for (const v of [0.02, 0.51]) {
        for (const s of [-1, 1]) ribbon(lining, s * 0.86, v, s * 1.12, v, 0.2, 0.9)
        ribbon(lace, -1, v, 1, v + 0.27, 0.13, 1.6)
        ribbon(lace, -1, v + 0.27, 1, v, 0.13, 2.4)
      }
    }
  }
  // Two rows of punched leather at the toe.
  for (const v of [0.29, 0.64]) {
    for (const u of [-10, -5, 0, 5, 10]) {
      const [, y, z] = mix(rows[8][0][5], rows[9][0][5], v)
      panel(lining, [u - 1, y + 1, z - 1], [u - 1, y + 1, z + 1],
        [u + 1, y + 1, z + 1], [u + 1, y + 1, z - 1])
    }
  }
  const model = new THREE.BufferGeometry()
  model.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(point => point.p), 3))
  model.setIndex(indices)
  model.computeVertexNormals()
  return { points, indices, normals: model.attributes.normal.array }
}

// Bake both feet into a single draw, preserving the three independent
// color choices for each pair without a custom shader or texture atlas.
export function createSneakers(pairs) {
  const group = new THREE.Group()
  group.name = 'Sneakers'
  if (!pairs.length) return group
  const templates = [0, 1, 2, 3].map(sneaker)
  const count = pairs.reduce((n, pair) => n + templates[pair.style].points.length * 2, 0)
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3)
  const colors = new Uint8Array(count * 3)
  const indices = count <= 65535 ? new Uint16Array(count * 1.5) : new Uint32Array(count * 1.5)
  let vertex = 0, index = 0
  for (const { x, y, z, yaw, style, color, accent, sole } of pairs) {
    const { points, indices: faces, normals: source } = templates[style]
    const palette = [color, accent, sole, style === 3 ? 0xa47547 : 0x282530, 0x242330, 0xfff6de]
      .map(value => new THREE.Color(value))
    const c = Math.cos(yaw), s = Math.sin(yaw)
    for (const foot of [-1, 1]) {
      const offset = vertex / 3
      for (let i = 0; i < points.length; i++) {
        const { p, material, shade } = points[i]
        const lateral = foot * (60 + p[0])
        positions[vertex] = x + (lateral * c + p[2] * s) / 1000
        positions[vertex + 1] = y + p[1] / 1000
        positions[vertex + 2] = z + (p[2] * c - lateral * s) / 1000
        normals[vertex] = source[3 * i] * foot * c + source[3 * i + 2] * s
        normals[vertex + 1] = source[3 * i + 1]
        normals[vertex + 2] = source[3 * i + 2] * c - source[3 * i] * foot * s
        const tint = palette[material]
        colors[vertex++] = Math.round(tint.r * shade * 255)
        colors[vertex++] = Math.round(tint.g * shade * 255)
        colors[vertex++] = Math.round(tint.b * shade * 255)
      }
      // Mirroring the last also reverses winding on the left shoe.
      for (let i = 0; i < faces.length; i += 3) {
        indices[index++] = offset + faces[i]
        indices[index++] = offset + faces[i + (foot > 0 ? 1 : 2)]
        indices[index++] = offset + faces[i + (foot > 0 ? 2 : 1)]
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3, true))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.computeBoundingBox()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }))
  mesh.name = 'Sneaker pairs'
  group.add(mesh)
  return group
}
