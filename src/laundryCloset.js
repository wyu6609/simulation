import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createLaundryStack } from './laundryStack.js'

const oak = 0xc7905d, honey = 0xe2b27c, walnut = 0x785036
const leaf = 0.274
const wood = new THREE.MeshLambertMaterial({ vertexColors: true })

// Bake the joinery once. The frame, four moving leaves and two pulls take
// three draws in total, regardless of the number of blades in the vents.
function joinery() {
  const parts = []
  const tint = new THREE.Color()
  function piece(geometry, color, x, y, z, tilt = 0, shade = 1) {
    const p = geometry.attributes.position
    const rgb = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
    tint.set(color)
    for (let i = 0; i < p.count; i++) {
      const k = p.getY(i) > 0 ? shade : 1
      rgb.setXYZ(i, tint.r * k, tint.g * k, tint.b * k)
    }
    geometry.setAttribute('color', rgb)
    parts.push(geometry.rotateX(tilt).translate(x, y, z))
  }
  function box(color, x, y, z, width, height, depth, tilt, shade) {
    piece(new THREE.BoxGeometry(width, height, depth), color, x, y, z, tilt, shade)
  }
  function build(name, count, material = wood) {
    const geometry = mergeGeometries(parts)
    const mesh = count ? new THREE.InstancedMesh(geometry, material, count) : new THREE.Mesh(geometry, material)
    mesh.name = name
    // Include the entire sweep, so the closed pose cannot cull an open fold.
    if (count) mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.17, 0.15), 1.36)
    return mesh
  }
  return { piece, box, build }
}

function frame() {
  const { box, build } = joinery()
  box(0x776353, 0, 1.17, -1.04, 1.2, 2.34, 0.04)
  box(0xad9880, 0, 0.0125, -0.51, 1.2, 0.025, 1.02)
  box(0x887263, 0, 2.32, -0.51, 1.2, 0.04, 1.02)
  box(oak, 0, 0.0125, 0.01, 1.2, 0.025, 0.02)
  box(oak, 0, 2.32, 0.01, 1.2, 0.04, 0.02)
  box(walnut, 0, 2.296, -0.016, 1.1, 0.008, 0.04)
  for (const side of [-1, 1]) {
    box(0xb5a18c, side * 0.58, 1.1625, -0.51, 0.04, 2.275, 1.02)
    box(oak, side * 0.58, 1.1625, 0.01, 0.04, 2.275, 0.02)
    box(honey, side * 0.564, 1.1625, 0.021, 0.006, 2.275, 0.003)
    box(walnut, side * 0.554, 1.1625, -0.021, 0.012, 2.275, 0.058)
  }
  const trim = build('Laundry trim')
  // Only the fixed lining contributes to the apartment's cached shadows.
  trim.castShadow = true
  return trim
}

function doors() {
  const { box, build } = joinery()
  const width = leaf - 0.003
  box(0x65432e, 0, 1.162, 0.003, width, 2.258, 0.006)
  for (const side of [-1, 1]) {
    box(oak, side * 0.117, 1.162, 0.018, 0.037, 2.258, 0.026)
    box(honey, side * 0.101, 1.162, 0.032, 0.005, 2.258, 0.003)
    box(0xb27b50, side * 0.13, 1.162, 0.0315, 0.002, 2.258, 0.002)
  }
  for (const [bottom, top] of [[0.033, 0.139], [1.023, 1.121], [2.201, 2.291]]) {
    box(0xd29a62, 0, (bottom + top) / 2, 0.017, 0.197, top - bottom, 0.024)
    box(honey, 0, top - 0.004, 0.03, 0.197, 0.005, 0.003)
  }
  // Recess each blade's upper edge into the shade of the one above it.
  const tones = [0xdca66d, 0xd4a16c, 0xe2ae79, 0xd9a56f, 0xdca977]
  for (const [bottom, top, count] of [[0.139, 1.023, 22], [1.121, 2.201, 27]]) {
    const step = (top - bottom) / count
    for (let i = 0; i < count; i++) {
      box(tones[i % tones.length], 0, bottom + step * (i + 0.5), 0.017,
        0.197, step * 0.98, 0.006, -0.46, 0.52)
    }
  }
  return build('Laundry louvers', 4)
}

function pulls() {
  const { piece, build } = joinery()
  for (const y of [1.002, 1.142]) {
    piece(new THREE.CylinderGeometry(0.015, 0.015, 0.005, 12), 0x946236, 0, y, 0.032, Math.PI / 2)
    piece(new THREE.CylinderGeometry(0.006, 0.006, 0.027, 10), 0xd8a765, 0, y, 0.048, Math.PI / 2)
  }
  piece(new THREE.CylinderGeometry(0.009, 0.009, 0.183, 12), 0xe6b76e, 0, 1.072, 0.061)
  return build('Laundry pulls', 2, new THREE.MeshPhongMaterial({
    vertexColors: true, specular: 0xffd596, shininess: 44,
  }))
}

export function createLaundryCloset(scene, x, z) {
  const root = new THREE.Group()
  root.name = 'Laundry closet'
  root.position.set(x, 0, z)
  root.rotation.y = -Math.PI / 2
  const stack = new THREE.Group(), leaves = doors(), handles = pulls()
  stack.name = 'Laundry stack'
  root.add(frame(), stack, leaves, handles)
  scene.add(root)

  const m = new THREE.Matrix4(), offset = new THREE.Matrix4()
  let open = false, progress = 0
  function fold() {
    const angle = 1.46 * THREE.MathUtils.smoothstep(progress, 0, 1)
    const span = leaf * Math.cos(angle)
    const out = 0.024 + leaf * Math.sin(angle) / 2
    if (progress > 0 && !stack.children.length) createLaundryStack(stack).updateWorldMatrix(true, true)
    stack.visible = progress > 0
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? -1 : 1
      // Outer edges pivot on the jambs. The meeting edges slide along
      // the track, while the two centre hinges swing toward the hall.
      const center = side * (2 * leaf - (i % 2 + 0.5) * span)
      m.makeRotationY(side * (i % 2 ? -angle : angle)).setPosition(center, 0, out)
      leaves.setMatrixAt(i, m)
      if (i % 2) handles.setMatrixAt(i >> 1, m.multiply(offset.makeTranslation(-side * 0.114, 0, 0)))
    }
    leaves.instanceMatrix.needsUpdate = true
    handles.instanceMatrix.needsUpdate = true
  }
  fold()
  return {
    get open() { return open },
    setOpen(value) { open = value },
    update(dt) {
      if (progress === Number(open)) return
      progress = THREE.MathUtils.clamp(progress + (open ? dt : -dt) / 0.7, 0, 1)
      fold()
    },
  }
}
