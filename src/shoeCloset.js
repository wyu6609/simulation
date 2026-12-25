import * as THREE from 'three'
import { layout } from './entryLayout.js'
import { createSneakers } from './sneakers.js'

const ivory = 0xfaf8f2, brass = 0xd1a568
const leaf = 0.207
const faces = new THREE.MeshLambertMaterial({ vertexColors: true })

function batch() {
  const positions = [], colors = [], indices = []
  const tint = new THREE.Color()
  function vertex(x, y, z, color, light = 1) {
    positions.push(x, y, z)
    tint.set(color).multiplyScalar(light)
    colors.push(tint.r, tint.g, tint.b)
  }
  function quad(a, b, c, d) {
    indices.push(a, b, c, c, d, a)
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
  return { box, slat, build }
}

// Each row has its own color mix. Ivory pairs sit high, saturated pairs
// break up the middle runs and darker leather sits near the floor.
const chalk = 0xfff8e9, bone = 0xe3d6c3, charcoal = 0x28242c, gum = 0xbb814b
const finishes = [
  [chalk, 0xaaa9a3, chalk], [bone, 0x987558, chalk], [0xfbfafb, charcoal, chalk],
  [charcoal, chalk, gum], [0x292e37, 0x626770, 0x323640], [0x312c31, 0xcb4233, bone],
  [0xe05a43, 0xf6ebdb, chalk], [0xb33335, 0x442127, bone], [chalk, 0xd4383a, chalk],
  [0xe4a454, 0x6d3628, gum], [0x608c74, 0xffefdc, bone], [0xd0e0da, 0x2b6153, chalk],
  [0x315777, chalk, bone], [0xabbed4, 0x35435a, chalk], [0xa286a7, 0xfae9e2, bone],
  [0x816754, 0x412f2c, bone], [0xeab29c, 0x7e4041, chalk], [0xaba6a4, 0x434148, chalk],
]
const palette = [
  [4, 15, null, 3, 17], [13, 12, 16, 10, 11], [5, 8, 7, 2, 6],
  [0, 1, 14, 3, 0], [2, 0, 17, 1, 0],
]

function furnish(group) {
  const depth = layout.closetDepth
  const walnut = 0x57392d, trim = 0x916345, oak = 0x794f38, shadow = 0x362421
  const { box, build } = batch()
  const lights = batch()
  const pairs = []
  // A recessed kick and end panels keep the shelves behind both door stacks.
  box(walnut, -depth / 2, 2.31, 0, depth, 0.05, 1.8)
  box(shadow, -depth + 0.014, 1.15, 0, 0.028, 2.3, 1.8)
  box(walnut, -0.31, 0.061, 0, 0.31, 0.122, 1.68)
  for (const side of [-1, 1]) {
    box(oak, -depth / 2, 1.15, side * 0.868, depth, 2.3, 0.064)
    box(walnut, -0.28, 1.15, side * 0.815, 0.42, 2.3, 0.042)
    box(trim, -0.072, 1.15, side * 0.815, 0.016, 2.3, 0.043)
  }
  // Leave a spot for today's pair. Slight changes of rotation, depth and
  // profile keep the sneakers in pairs without an exact retail grid.
  for (let row = 0; row <= palette.length; row++) {
    const top = 0.15 + row * 0.30
    box(oak, -0.29, top - 0.014, 0, 0.406, 0.028, 1.59)
    box(trim, -0.087, top - 0.014, 0, 0.008, 0.018, 1.59)
    if (row) lights.box(chalk, -0.098, top - 0.03, 0, 0.014, 0.004, 1.57)
    if (row === palette.length) break
    palette[row].forEach((finish, i) => {
      if (finish === null) return
      const n = row * 5 + i
      const [color, accent, sole] = finishes[finish]
      const x = -0.288 + 0.015 * Math.cos(n * 19), z = (i - 2) * 0.31
      const yaw = Math.PI / 2 + 0.085 * Math.sin(n * 14)
      pairs.push({ x, y: top, z, yaw, style: (n + row * 2) % 4, color, accent, sole })
      box(shadow, x, top + 0.0002, z, 0.271, 0.0004, 0.215)
    })
  }

  // Shoe boxes on the high shelf, with overlapping lids and size labels.
  for (const [center, stack] of [[-0.55, [charcoal, bone]], [-0.26, [0xa65a39]], [0.49, [bone, charcoal]]]) {
    stack.forEach((color, i) => {
      const y = 1.65 + 0.142 * i
      const z = center + i * 0.008
      const x = -0.29 - 0.014 * i
      box(color, x, y + 0.064, z, 0.345, 0.128, 0.25)
      box(shadow, x, y + 0.113, z, 0.346, 0.004, 0.251)
      box(color, x, y + 0.128, z, 0.352, 0.028, 0.257)
      box(chalk, x + 0.174, y + 0.061, z + 0.042, 0.002, 0.058, 0.115)
      for (let k = 0; k < 4; k++)
        box(charcoal, x + 0.176, y + 0.076 - k * 0.01, z + 0.057, 0.002, 0.004, k ? 0.054 : 0.065)
      box(charcoal, x + 0.176, y + 0.061, z + 0.004, 0.002, 0.032, 0.019)
    })
  }
  const led = lights.build('Shelf lighting')
  led.material = new THREE.MeshBasicMaterial({ color: 0xffdea0 })
  group.add(build('Walnut sneaker shelves'), led, createSneakers(pairs))
}

// Four linked leaves per side fold at alternating hinges. Each run projects
// only a single leaf into the hall, even when the doors reverse mid-fold.
export function createShoeCloset(scene, x, z) {
  const root = new THREE.Group()
  root.name = 'Shoe closet'
  root.position.set(x, 0, z)
  scene.add(root)
  const frame = batch()
  for (const side of [-1, 1]) {
    frame.box(ivory, -0.023, 1.143, side * 0.873, 0.094, 2.286, 0.054)
    frame.box(0xc2b9ae, -0.024, 1.14, side * 0.831, 0.024, 2.28, 0.032)
  }
  frame.box(ivory, -0.023, 2.311, 0, 0.094, 0.058, 1.8)
  frame.box(0xb2a799, -0.02, 0.005, 0, 0.073, 0.01, 1.8)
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
    // Defer the collection until the first opening and reuse it on every fold.
    if (progress > 0 && !content.children.length) furnish(content)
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
