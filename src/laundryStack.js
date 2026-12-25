import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Local +Z faces the hall. Bake the molded parts, appliques and lettering
// into one room-lit mesh so the closed closet can cull everything at once.
export function createLaundryStack() {
  const stack = new THREE.Group()
  stack.name = 'Laundry stack'
  const positions = [], normals = [], colors = [], indices = []
  const tint = new THREE.Color()
  function part(shape, color, x, y, z) {
    const offset = positions.length / 3
    const { position, normal } = shape.attributes
    tint.set(color)
    for (let i = 0; i < position.count; i++) {
      const depth = z + position.getZ(i)
      const light = 0.32 + 0.68 * THREE.MathUtils.smoothstep(depth, -0.89, -0.1)
      positions.push(x + position.getX(i), y + position.getY(i), depth)
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      colors.push(tint.r * light, tint.g * light, tint.b * light)
      if (!shape.index) indices.push(offset + i)
    }
    if (shape.index) for (const i of shape.index.array) indices.push(offset + i)
  }
  function box(color, x, y, z, w, h, d, r = 0) {
    part(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d), color, x, y, z)
  }
  function face(color, x, y, z, w, h, angle = 0) {
    part(new THREE.PlaneGeometry(w, h).rotateZ(angle), color, x, y, z)
  }
  function arc(color, x, y, z, inner, outer, start = 0, length = 2 * Math.PI) {
    const sides = Math.max(Math.ceil(length * 3), Math.ceil(outer * length * 32))
    part(new THREE.RingGeometry(inner, outer, sides, 1, start, length), color, x, y, z)
  }
  const white = 0xfafbf9, steel = 0xb8bdc3, slate = 0x545760, black = 0x15171c
  const front = -0.149
  // The 686 x 772 mm footprint includes the handles and glass. The leveling
  // feet sit on the 25 mm sill and the top of the dryer is at 1.914 m.
  box(0x594639, 0, 0.0255, -0.506, 0.694, 0.001, 0.72, 0.0004)
  for (const side of [-1, 1]) {
    for (const z of [-0.782, -0.216]) {
      part(new THREE.CylinderGeometry(0.035, 0.036, 0.02, 12), slate, side * 0.289, 0.035, z)
    }
  }
  box(0x9a9ea4, 0, 0.98, -0.51, 0.677, 1.854, 0.699)
  for (const [base, top] of [[0.045, 0.91], [1.032, 1.914]]) {
    box(white, 0, (base + top) / 2, -0.5065, 0.686, top - base, 0.715, 0.014)
  }

  function portal(y, dryer) {
    // Broad dark bezel, polished metal lip and the blue-gray interior of
    // the drum seen through the smoked glass. No transparent sorting pass.
    part(new THREE.CylinderGeometry(0.269, 0.277, 0.047, 56).rotateX(Math.PI / 2),
      black, 0, y, front + 0.022)
    part(new THREE.TorusGeometry(0.266, 0.0055, 6, 56), steel, 0, y, -0.098)
    arc(0xeef4fa, 0, y, -0.092, 0.264, 0.267, 1.69, 1.15)
    arc(0x777d87, 0, y, -0.092, 0.263, 0.266, 3.2, 0.74)
    arc(0x31333d, 0, y, -0.102, 0.181, 0.185)
    arc(0x1b1e26, 0, y, -0.102, 0, 0.18)
    arc(0x424753, 0, y - 0.005, -0.101, 0.135, 0.173, 3.27, 2.88)
    arc(0x2d3441, 0, y - 0.009, -0.1, 0.109, 0.136)
    arc(0x373d49, 0, y - 0.009, -0.099, 0.054, 0.061)
    for (let i = 0; i < 21; i++) {
      const a = 3.38 + i * 0.132
      face(0x292d35, 0.155 * Math.cos(a), y - 0.005 + 0.155 * Math.sin(a), -0.098, 0.011, 0.005, a)
    }
    if (!dryer) arc(0x636976, 0, y - 0.003, -0.097, 0.171, 0.176, 3.7, 1.96)
    // Two soft bands of reflected window light across the upper left edge.
    arc(0x404550, 0, y, -0.097, 0.188, 0.257, 1.82, 0.42)
    arc(0x303540, 0, y, -0.097, 0.188, 0.257, 2.29, 0.14)
    arc(0x565e6a, 0, y, -0.096, 0.162, 0.175, 1.65, 0.98)
    arc(0x303441, 0, y, -0.097, 0.212, 0.26, 5.21, 0.66)
  }
  portal(0.467, false)
  portal(1.473, true)

  // LG medallion and wordmark on the upper fascia, drawn as shapes so the
  // appliance doesn't need a font, an image download or a canvas texture.
  const logo = 1.835
  part(new THREE.CircleGeometry(0.027, 28), 0xb21749, -0.267, logo, front + 0.001)
  arc(white, -0.267, logo, front + 0.002, 0.019, 0.0215, 1.64, 4.72)
  face(white, -0.252, logo, front + 0.002, 0.012, 0.0025)
  face(white, -0.267, logo, front + 0.002, 0.0025, 0.025)
  face(white, -0.264, logo - 0.012, front + 0.002, 0.008, 0.0025)
  part(new THREE.CircleGeometry(0.003, 8), white, -0.276, logo + 0.009, front + 0.002)
  face(slate, -0.226, logo, front + 0.001, 0.008, 0.035)
  face(slate, -0.218, logo - 0.014, front + 0.001, 0.024, 0.007)
  arc(slate, -0.186, logo, front + 0.001, 0.011, 0.0185, 0.75, 5.55)
  face(slate, -0.178, logo - 0.002, front + 0.001, 0.019, 0.0065)

  // Shared center controls, with separate power, cycle and start keys.
  box(black, 0, 0.971, -0.155, 0.681, 0.12, 0.024, 0.007)
  face(0x464955, 0, 0.971, -0.142, 0.63, 0.0015)
  for (const y of [0.944, 0.998]) {
    arc(steel, -0.294, y, -0.142, 0.014, 0.016)
    arc(white, -0.294, y, -0.142, 0.007, 0.009, 2.21, 5.01)
    face(white, -0.294, y + 0.006, -0.142, 0.0025, 0.009)
    arc(steel, 0.294, y, -0.142, 0.014, 0.016)
    part(new THREE.CircleGeometry(0.009, 3), white, 0.292, y, -0.142)
    for (let i = 0; i < 5; i++) {
      const x = -0.222 + i * 0.049
      face(steel, x, y - 0.005, -0.142, i % 2 ? 0.022 : 0.031, 0.004)
      face(i ? slate : 0x9bd9e3, x, y + 0.006, -0.142, 0.005, 0.004)
    }
    face(0x30343c, 0.061, y, -0.142, 0.079, 0.031)
    for (const x of [0.138, 0.187, 0.236]) {
      face(steel, x, y - 0.005, -0.142, 0.03, 0.004)
      for (const dx of [-0.01, 0, 0.01]) face(slate, x + dx, y + 0.006, -0.142, 0.005, 0.004)
    }
  }
  // Pull-out detergent tray and pump filter access.
  for (const [x, y, w, h] of [[-0.181, 0.841, 0.284, 0.104], [-0.247, 0.122, 0.139, 0.105]]) {
    box(steel, x, y, front + 0.001, w, h, 0.005, 0.002)
    box(white, x, y, front + 0.004, w - 0.006, h - 0.006, 0.007, 0.003)
    face(slate, x, y + h * 0.34, front + 0.008, w * 0.54, 0.008)
  }

  // A linen shelf clear of the dryer, with bound edges on the folded towels.
  box(0xc69970, 0, 2.037, -0.504, 1.09, 0.032, 0.73, 0.004)
  for (const side of [-1, 1]) {
    box(0x967154, side * 0.528, 1.998, -0.515, 0.036, 0.046, 0.67)
    for (let i = 0; i < 3; i++) {
      const x = side * 0.23 + 0.006 * i, y = 2.084 + i * 0.062
      const fabric = [0x709189, 0xf0dcbb, 0xe6b28d][side > 0 ? i : 2 - i]
      box(fabric, x, y, -0.401, 0.389, 0.062, 0.436, 0.023)
      for (const dx of [-0.136, 0.136]) face(white, x + dx, y, -0.182, 0.009, 0.03)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingBox()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }))
  mesh.name = 'LG washer and dryer'
  stack.add(mesh)
  return stack
}
