import * as THREE from 'three'

const ivory = 0xfaf8f2, ink = 0x27242b, brass = 0xd1a568
const leaf = 0.207
const faces = new THREE.MeshLambertMaterial({ vertexColors: true })
const canvas = 0xb0a291, webbing = 0x885139

// Keep the doors and contents in separate batches. Room lights affect both,
// with less light reaching the back of the recess than the opening.
function batch(recessed = false) {
  const positions = [], colors = [], indices = []
  const tint = new THREE.Color()
  function vertex(x, y, z, color, light = 1) {
    positions.push(x, y, z)
    const exposure = recessed ? 0.24 + 0.62 * THREE.MathUtils.smoothstep(x, -0.45, 0) : 1
    tint.set(color).multiplyScalar(light * exposure)
    colors.push(tint.r, tint.g, tint.b)
  }
  function quad(a, b, c, d) {
    indices.push(a, b, c, c, d, a)
  }
  // Join horizontal profiles from the outsole to the collar. The
  // foot-shaped outline is narrower at the heel and rounded at the toe.
  function shoe(x, y, z, angle, scale, style, leather, accent) {
    const cos = Math.cos(angle) * scale, sin = Math.sin(angle) * scale
    const sport = style === 'trainer'
    const boot = style === 'boot' || style === 'ankle'
    function point(u, h, v, color, light) {
      vertex(x + cos * u + sin * v, y + h * scale, z - sin * u + cos * v, color, light)
    }
    // Feather the foot's contact with the fabric inside the same opaque batch.
    const shadow = positions.length / 3
    point(0, 0.0006, 0, 0x3d332d, 1)
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * i / 5
      point(0.17 * Math.cos(a), 0.0006, 0.068 * Math.sin(a), canvas, 1)
      indices.push(shadow, shadow + 1 + (i + 1) % 10, shadow + 1 + i)
    }
    function ring(color, front, rear, width, height, rise = 0, first = false) {
      const start = positions.length / 3
      for (let i = 0; i < 10; i++) {
        const a = Math.PI * i / 5, t = 0.5 + 0.5 * Math.cos(a)
        const u = rear + (front - rear) * t
        const v = width * Math.sin(a) * (0.83 + 0.25 * t)
        point(u, height + rise * (1 - t), v, color, 0.67 + t * 0.32 + 0.10 * Math.sin(a))
        const n = start + i, next = start + (i + 1) % 10
        if (!first) quad(n - 10, n, next, next - 10)
      }
    }
    function cap() {
      const start = positions.length / 3 - 10
      for (let i = 1; i < 9; i++) indices.push(start, start + i + 1, start + i)
    }
    function detail(color, u, h, v, w, height, depth, slope = 0) {
      const start = positions.length / 3
      for (const up of [-1, 1]) {
        for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
          point(u + a * w / 2, h + up * height / 2 + a * slope, v + b * depth / 2, color, up > 0 ? 1 : 0.65)
        }
      }
      for (let i = start; i < start + 4; i++) {
        const next = start + (i + 1) % 4
        quad(i, i + 4, next + 4, next)
      }
      quad(start + 4, start + 7, start + 6, start + 5)
    }
    const base = sport ? 0 : 0.013
    if (!sport) detail(ink, -0.092, 0.01, 0, 0.074, 0.02, 0.069)
    ring(ink, 0.157, -0.135, 0.054, 0.001, base, true)
    ring(sport ? accent : ink, 0.161, -0.14, 0.057, 0.011, base)
    ring(sport ? ivory : 0x513729, 0.16, -0.141, 0.057, sport ? 0.037 : 0.018, 0.009)
    ring(leather, 0.156, -0.139, 0.055, 0.044, 0.021)
    ring(leather, 0.128, -0.138, 0.053, 0.061, 0.04)
    if (boot) {
      const top = style === 'boot' ? 0.458 : 0.225
      ring(leather, -0.003, -0.137, 0.049, 0.121, 0.017)
      ring(leather, -0.016, -0.141, 0.048, 0.162)
      ring(leather, 0.009, -0.153, 0.062, top - 0.035)
      ring(accent, 0.011, -0.155, 0.064, top - 0.029)
      ring(leather, 0.011, -0.155, 0.064, top)
      ring(ink, 0.003, -0.148, 0.055, top - 0.006)
      cap()
      detail(accent, -0.069, 0.14, 0, 0.124, 0.019, 0.093)
      detail(brass, -0.004, 0.14, 0, 0.015, 0.022, 0.029)
    } else {
      ring(sport ? accent : leather, 0.04, -0.139, 0.052, 0.083, 0.039)
      ring(leather, -0.015, -0.133, 0.049, 0.119, 0.005)
      ring(sport ? ivory : accent, -0.029, -0.124, 0.041, 0.122)
      ring(ink, -0.032, -0.122, 0.039, 0.113)
      cap()
      for (let i = 0; i < 4; i++) {
        detail(sport ? ivory : ink, 0.04 - i * 0.016, 0.09 + i * 0.01, 0, 0.008, 0.008, 0.056)
      }
      if (sport) detail(accent, -0.129, 0.108, 0, 0.023, 0.062, 0.029)
    }
  }
  function box(color, x, y, z, w, h, d) {
    // Duplicate corners for flat face normals.
    const p = positions.length / 3
    for (let i = 0; i < 24; i++) {
      const axis = Math.floor(i / 8)
      const side = i % 8 < 4 ? 1 : -1
      const v = [0, 0, 0]
      v[axis] = side
      v[(axis + 1) % 3] = (i % 4 === 0 || i % 4 === 3 ? -1 : 1) * side
      v[(axis + 2) % 3] = i % 4 < 2 ? -1 : 1
      vertex(x + v[0] * w / 2, y + v[1] * h / 2, z + v[2] * d / 2, color)
      if (i % 4 === 3) quad(p + i - 3, p + i - 2, p + i - 1, p + i)
    }
  }
  // Bake a soft contact shadow onto the lining where the organizer nearly
  // touches it. The shadow still follows the room's changing light.
  function lining(bottom, top) {
    const zs = [-0.846, -0.51, -0.39, 0.39, 0.51, 0.846]
    const ys = [0.02, bottom - 0.16, bottom, top, top + 0.1, 2.28]
    for (const [row, y] of ys.entries()) {
      for (const [col, z] of zs.entries()) {
        const p = positions.length / 3
        const behind = Math.abs(z) <= 0.39 && y >= bottom && y <= top
        const edge = Math.abs(z) > 0.8 || y < 0.1 || y > 2.2
        vertex(-0.448, y, z, 0xaa998a, behind ? 0.28 : edge ? 0.62 : 1)
        if (row && col) quad(p - zs.length - 1, p - 1, p, p - zs.length)
      }
    }
  }
  function strap(x0, y0, x1, y1, z) {
    for (const face of [-1, 1]) {
      const p = positions.length / 3
      for (const side of [-face, face]) {
        vertex(x0, y0, z + side * 0.039, webbing)
        vertex(x1, y1, z + side * 0.039, webbing)
      }
      quad(p, p + 2, p + 3, p + 1)
    }
  }
  // Each slat sits against an opaque back, so only its angled face is visible.
  function slat(y) {
    const p = positions.length / 3
    for (const side of [-1, 1]) {
      vertex(0.014, y, side * 0.08, ivory)
      vertex(0.001, y + 0.044, side * 0.08, ivory, 0.82)
    }
    quad(p, p + 1, p + 3, p + 2)
  }
  function build(name, count) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const mesh = count ? new THREE.InstancedMesh(geometry, faces, count) : new THREE.Mesh(geometry, faces)
    // The full sweep fits inside the same culling sphere.
    if (count) mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.11, 1.15, 0), 1.43)
    mesh.name = name
    return mesh
  }
  return { box, shoe, lining, strap, slat, build }
}

function hangingRack() {
  const { box, shoe, lining, strap, build } = batch(true)
  const rod = 0xb3a291, piping = 0xdfcdb2
  const levels = [0.56, 1.06, 1.395, 1.73]
  const top = levels.at(-1), bottom = levels[0] - 0.016
  const mid = (top + bottom) / 2, height = top - bottom

  // Recessed lining, sill and rail sockets. Leave the floor clear beneath the bag.
  lining(bottom, top)
  box(0x756254, -0.246, 0.034, 0, 0.412, 0.028, 1.692)
  box(0x625553, -0.246, 2.27, 0, 0.412, 0.022, 1.692)
  box(rod, -0.234, 2.015, 0, 0.035, 0.035, 1.68)
  for (const side of [-1, 1]) {
    box(0x948479, -0.246, 1.15, side * 0.838, 0.412, 2.26, 0.016)
    box(0x524844, -0.234, 2.015, side * 0.812, 0.088, 0.088, 0.038)
    // Webbing wraps the rail, then splits to support the front and back edges.
    const z = side * 0.293
    box(webbing, -0.234, 2.039, z, 0.059, 0.014, 0.078)
    for (const end of [-1, 1]) {
      box(webbing, -0.234 + end * 0.024, 1.997, z, 0.012, 0.077, 0.078)
      strap(-0.234 + end * 0.024, 1.96, -0.234 + end * 0.177, top, z)
    }
    box(webbing, -0.051, top - 0.009, z, 0.009, 0.05, 0.078)
    box(brass, -0.045, top - 0.009, z, 0.005, 0.014, 0.014)
  }

  // Canvas cubbies with bound edges. The tall bottom row fits boots.
  box(0x776b62, -0.414, mid, 0, 0.008, height, 0.792)
  for (const z of [-0.39, 0, 0.39]) {
    box(canvas, -0.234, mid, z, 0.36, height, 0.012)
    box(piping, -0.055, mid, z, 0.014, height, 0.018)
  }
  for (const y of levels) {
    box(canvas, -0.234, y - 0.008, 0, 0.36, 0.016, 0.784)
    box(piping, -0.055, y - 0.008, 0, 0.014, 0.02, 0.796)
  }

  function pair(row, side, angle, scale, style, leather, accent) {
    for (const foot of [-1, 1]) {
      shoe(-0.234 + foot * 0.008, levels[row], side * 0.195 + foot * 0.074,
        angle + foot * 0.045, scale, style, leather, accent)
    }
  }
  pair(0, 1, 0.12, 0.94, 'boot', 0x793f2c, 0xa96845)
  pair(0, -1, -0.17, 1, 'ankle', 0x443e44, 0x896854)
  pair(1, 1, 0.23, 1, 'dress', 0xa45e39, 0x693621)
  pair(2, 1, 0.08, 1, 'trainer', ivory, 0x385679)
  pair(2, -1, -0.16, 0.89, 'trainer', 0xc18077, ivory)
  return build('Hanging shoe organizer')
}

// Four linked leaves per side fold at alternating hinges. Each run projects
// only a single leaf into the hall, even when the doors reverse mid-fold.
export function createShoeCloset(scene, x, z) {
  const root = new THREE.Group()
  root.name = 'Shoe closet'
  root.position.set(x, 0, z)
  scene.add(root)
  const frame = batch()
  frame.box(0x594239, -0.47, 1.15, 0, 0.02, 2.3, 1.8)
  for (const side of [-1, 1]) {
    frame.box(ivory, -0.228, 1.143, side * 0.873, 0.504, 2.286, 0.054)
    frame.box(0xc2b9ae, -0.024, 1.14, side * 0.831, 0.024, 2.28, 0.032)
  }
  frame.box(ivory, -0.228, 2.311, 0, 0.504, 0.058, 1.8)
  frame.box(0xb2a799, -0.228, 0.01, 0, 0.504, 0.02, 1.8)
  const content = new THREE.Group()
  content.name = 'Shoe collection'
  content.visible = false
  root.add(frame.build('Closet trim'), content)

  const panel = batch()
  panel.box(0xbdb9af, -0.005, 1.15, 0, 0.01, 2.25, leaf - 0.002)
  for (const side of [-1, 1]) panel.box(ivory, 0.003, 1.15, side * 0.091, 0.02, 2.25, 0.022)
  for (const y of [0.064, 1.054, 2.236]) panel.box(ivory, 0.003, y, 0, 0.02, 0.078, 0.16)
  for (const [bottom, count] of [[0.104, 19], [1.096, 23]]) {
    for (let i = 0; i < count; i++) panel.slat(bottom + i * 0.0478)
  }
  const leaves = panel.build('Closet louvers', 8)
  const grip = batch()
  grip.box(0xa07a4e, 0.022, 1.054, 0, 0.02, 0.026, 0.027)
  grip.box(brass, 0.035, 1.054, 0, 0.016, 0.047, 0.047)
  const handles = grip.build('Closet pulls', 2)
  root.add(leaves, handles)

  const m = new THREE.Matrix4(), offset = new THREE.Matrix4()
  function fold(progress) {
    const angle = 1.405 * progress * progress * (3 - 2 * progress)
    const span = leaf * Math.cos(angle)
    const out = 0.008 + leaf * Math.sin(angle) / 2
    if (progress > 0 && !content.children.length) content.add(hangingRack())
    content.visible = progress > 0
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1
      const center = side * (4 * leaf - (i % 4 + 0.5) * span)
      m.makeRotationY(side * (i % 2 ? angle : -angle)).setPosition(out, 0, center)
      leaves.setMatrixAt(i, m)
      if (i % 4 === 3) handles.setMatrixAt(i < 4 ? 0 : 1, m.multiply(offset.makeTranslation(0, 0, -side * 0.052)))
    }
    leaves.instanceMatrix.needsUpdate = true
    handles.instanceMatrix.needsUpdate = true
  }
  let open = false, progress = 0
  fold(progress)
  return {
    get open() { return open },
    setOpen(value) { open = value },
    update(dt) {
      if (progress === Number(open)) return
      progress = THREE.MathUtils.clamp(progress + (open ? dt : -dt) / 0.68, 0, 1)
      fold(progress)
    },
  }
}
