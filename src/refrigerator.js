import * as THREE from 'three'
import { movePlayer } from './navigation.js'
import { finishAppliance } from './furnitureMaterial.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Keep the original French-door refrigerator footprint and lower freezer drawer.
export const fridge = { x: -2.824, z: 6.816, width: 1.042, bottom: 0.66, top: 2.06, reach: 2.2 }
const half = fridge.width / 2
const steel = 0xafb2bd, liner = 0xf4f2ed, charcoal = 0x414052, gasket = 0x424450
const material = new THREE.MeshLambertMaterial({ vertexColors: true })
const clearMaterial = new THREE.MeshPhongMaterial({
  vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false, shininess: 85, specular: 0xffffff,
})

// Reuse topology across all fruit, cans and shelf parts. Each batch writes
// straight into its final buffers instead of creating and merging a geometry,
// color buffer and several transformed copies for every grape.
const cube = new THREE.BoxGeometry()
const ball = new THREE.SphereGeometry(1, 12, 8)
const cylinders = new Map()

function batch() {
  const pieces = [], metals = []
  let vertexCount = 0, indexCount = 0
  function add(geo, color, x, y, z, angle = 0, sx = 1, sy = 1, sz = 1) {
    const count = geo.attributes.position.count
    if (color === steel || color === 0x999ba9 || color === charcoal || color === 0xc3c6c8) {
      metals.push([vertexCount, count, 5])
    }
    pieces.push({ geo, color, x, y, z, angle, sx, sy, sz })
    vertexCount += count
    indexCount += geo.index?.count ?? count
  }
  const box = (c, x, y, z, w, h, d, rz = 0) => {
    const radius = (c === steel || c === 0x999ba9) ? .008 : c === charcoal && z < 0 ? .005 : 0
    if (radius) add(new RoundedBoxGeometry(w,h,d,1,radius), c, x, y, z, rz)
    else add(cube, c, x, y, z, rz, w, h, d)
  }
  const sphere = (c, x, y, z, rx, ry = rx, rz = rx, a = 0) =>
    add(ball, c, x, y, z, a, rx, ry, rz)
  const cylinder = (c, x, y, z, rt, rb, h) => {
    const ratio = rt / rb
    if (!cylinders.has(ratio)) cylinders.set(ratio, new THREE.CylinderGeometry(ratio, 1, 1, 14))
    add(cylinders.get(ratio), c, x, y, z, 0, rb, h, rb)
  }
  function finish(name, mat = material) {
    const positions = new Float32Array(vertexCount * 3)
    const normals = new Float32Array(positions.length)
    const colors = new Float32Array(positions.length)
    const indices = vertexCount < 65535 ? new Uint16Array(indexCount) : new Uint32Array(indexCount)
    const rgb = new THREE.Color()
    let v = 0, i = 0
    for (const { geo, color, x, y, z, angle, sx, sy, sz } of pieces) {
      const p = geo.attributes.position.array, n = geo.attributes.normal.array
      const sin = Math.sin(angle), cos = Math.cos(angle)
      const index = geo.index?.array, count = index?.length ?? p.length / 3
      // Rounded panels are unindexed. Keep their identity indices in order
      // so the closed-door draw range still ends just before the first bin.
      for (let j = 0; j < count; j++) indices[i++] = v / 3 + (index ? index[j] : j)
      rgb.setHex(color)
      for (let j = 0; j < p.length; j += 3, v += 3) {
        const px = p[j] * sx, py = p[j+1] * sy
        positions[v] = x + px * cos - py * sin
        positions[v+1] = y + px * sin + py * cos
        positions[v+2] = z + p[j+2] * sz
        // Inverse-transpose for the nonuniform scales, then rotate about Z.
        const nx = n[j] / sx, ny = n[j+1] / sy, nz = n[j+2] / sz
        const length = Math.sqrt(nx*nx + ny*ny + nz*nz) || 1
        normals[v] = (nx * cos - ny * sin) / length
        normals[v+1] = (nx * sin + ny * cos) / length
        normals[v+2] = nz / length
        rgb.toArray(colors, v)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.setIndex(new THREE.BufferAttribute(indices, 1))
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = name
    if (metals.length && mat === material) finishAppliance(mesh,metals)
    return mesh
  }
  return { add, box, sphere, cylinder, finish, get indexCount() { return indexCount } }
}

function food(b) {
  const { box, sphere, cylinder, add } = b
  const fruit = (color, x, y, z, r, kind = 'round') => {
    const pear = kind === 'pear'
    sphere(color, x, y + r * 0.91, z, r, r * (pear ? 1.2 : 0.92), r * 0.93)
    if (pear) sphere(color, x, y + r * 1.69, z, r * 0.63, r * 0.66, r * 0.63)
    if (kind !== 'citrus') {
      cylinder(0x62412a, x, y + r * (pear ? 2.3 : 1.82), z, r * 0.085, r * 0.09, r * 0.3)
      if (kind === 'tomato') {
        sphere(0x47623d, x, y + r * 1.65, z, r * 0.34, r * 0.09, r * 0.22)
      }
    }
  }
  const jar = (x, y, z, r, h, color, lid = 0xbbafa0, label = 0xf0e7d6) => {
    cylinder(color, x, y + h / 2, z, r, r, h)
    cylinder(0xe5d3ba, x, y + h * 0.8, z, r * 0.94, r * 0.98, h * 0.10)
    cylinder(lid, x, y + h, z, r * 1.05, r * 1.05, 0.012)
    if (label !== null) box(label, x, y + h * 0.47, z - r * 0.99, r * 1.35, h * 0.35, 0.0025)
  }
  const bottle = (x, y, z, r, h, color, cap = 0xb9a793, label = 0xf1ddbb) => {
    cylinder(color, x, y + h * 0.33, z, r * 0.94, r, h * 0.66)
    cylinder(color, x, y + h * 0.72, z, r * 0.42, r * 0.94, h * 0.12)
    cylinder(color, x, y + h * 0.85, z, r * 0.42, r * 0.42, h * 0.16)
    cylinder(cap, x, y + h * 0.98, z, r * 0.47, r * 0.47, h * 0.09)
    if (label !== null) box(label, x, y + h * 0.39, z - r * 0.98, r * 1.28, h * 0.25, 0.003)
  }
  const bowl = (x, y, z, r, color = 0xd9d1c6) => {
    const points = [new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.45, 0), new THREE.Vector2(r * 0.69, r * 0.16),
      new THREE.Vector2(r * 0.97, r * 0.53), new THREE.Vector2(r, r * 0.62),
      new THREE.Vector2(r * 0.93, r * 0.62), new THREE.Vector2(r * 0.86, r * 0.49),
      new THREE.Vector2(r * 0.33, r * 0.09), new THREE.Vector2(0, r * 0.09)]
    add(new THREE.LatheGeometry(points, 20), color, x, y, z)
  }
  function bunch(x, y, z, color, scale = 1) {
    for (let i = 0; i < 18; i++) {
      const a = i * 2.39996, layer = i % 4
      const r = (0.059 - layer * 0.008) * scale
      const grape = 0.023 * scale
      sphere(color, x + Math.cos(a) * r, y + (0.026 + layer * 0.031) * scale,
        z + Math.sin(a) * r, grape, grape * 1.16, grape)
    }
    cylinder(0x70734c, x, y + 0.152 * scale, z, 0.004, 0.004, 0.05 * scale)
  }
  function banana(x, y, z, length = 0.17) {
    const points = [new THREE.Vector3(-length / 2, 0.024, 0), new THREE.Vector3(-length * 0.19, 0.002, -0.008),
      new THREE.Vector3(length * 0.19, 0.005, 0), new THREE.Vector3(length / 2, 0.04, 0.006)]
    const curve = new THREE.CatmullRomCurve3(points)
    add(new THREE.TubeGeometry(curve, 10, 0.015, 8), 0xe5c454, x, y + 0.025, z)
    sphere(0x695644, x - length / 2, y + 0.049, z, 0.009)
  }
  const cucumber = (x, y, z, angle = 0) => sphere(0x436b39, x, y + 0.045, z, 0.024, 0.108, 0.025, angle)
  return { fruit, jar, bottle, bowl, bunch, banana, cucumber }
}

function interior() {
  const opaque = batch(), glazing = batch()
  const { box, sphere, cylinder } = opaque
  const { fruit, jar, bottle, bowl, bunch, banana } = food(opaque)
  // Three adjustable glass shelves and one clear crisper drawer.
  for (const y of [1.06, 1.36, 1.66]) {
    glazing.box(0xc5d9d9, 0, y, 0.32, 0.89, 0.012, 0.52)
    box(0xc5c7c4, 0, y, 0.06, 0.91, 0.021, 0.025)
    for (const s of [-1, 1]) box(0xe2e2dc, s * 0.445, y, 0.32, 0.016, 0.028, 0.53)
  }
  box(0xf3f1e7, 0, 0.77, 0.33, 0.9, 0.025, 0.53)
  glazing.box(0xc8dae0, 0, 0.875, 0.076, 0.88, 0.19, 0.017)
  box(0xe7e9e6, 0, 0.973, 0.065, 0.9, 0.024, 0.026)
  box(0xa0acac, 0, 0.952, 0.053, 0.28, 0.012, 0.015)
  // Top shelf: citrus, melon and green grapes.
  const top = 1.671
  bowl(-0.29, top, 0.235, 0.135, 0xd2c3a0)
  for (let i = 0; i < 7; i++) fruit(i % 2 ? 0xf4bb32 : 0xff9d25, -0.34 + (i % 3) * 0.062,
    top + 0.048 + Math.floor(i / 5) * 0.07, 0.205 + (Math.floor(i / 3) % 2) * 0.073, 0.046, 'citrus')
  // Halved watermelon: rind, pale pith and red flesh.
  sphere(0x53704b, -0.04, top + 0.053, 0.26, 0.12, 0.06, 0.091)
  sphere(0xf2d5a4, -0.04, top + 0.085, 0.26, 0.114, 0.029, 0.084)
  sphere(0xda6947, -0.04, top + 0.099, 0.26, 0.104, 0.019, 0.075)
  for (let i = 0; i < 7; i++) sphere(0x49352b, -0.12 + i * 0.026, top + 0.116, 0.26 + Math.sin(i) * 0.035, 0.004, 0.003, 0.006)
  bunch(0.28, top + 0.01, 0.23, 0xa6c451, 1.17)
  bunch(0.35, top, 0.39, 0xb5c65d, 0.9)
  // Second shelf: tomatoes, bowl of leftovers, juice and produce container.
  const mid = 1.371
  bowl(-0.34, mid, 0.23, 0.104, 0xc18456)
  for (let i = 0; i < 8; i++) fruit(i % 2 ? 0xc9382a : 0xeb4837, -0.395 + (i % 4) * 0.037,
    mid + 0.038 + (i > 4 ? 0.026 : 0), 0.195 + (i % 3) * 0.038, 0.022, 'tomato')
  bowl(-0.10, mid, 0.27, 0.103, 0x615b51)
  sphere(0xe8d9bb, -0.10, mid + 0.08, 0.27, 0.091, 0.048, 0.089)
  for (let i = 0; i < 22; i++) sphere(0xddcdb0, -0.10 + Math.sin(i * 2.4) * 0.073,
    mid + 0.106 + Math.cos(i) * 0.015, 0.27 + Math.cos(i * 2.4) * 0.065, 0.011, 0.005, 0.006)
  jar(0.113, mid, 0.235, 0.065, 0.184, 0xf4b51f, 0xd9dadd, null)
  for (let i = 0; i < 6; i++) sphere(i % 2 ? 0xf19135 : 0x739748, 0.232 + (i % 3) * 0.06, mid + 0.05,
    0.19 + Math.floor(i / 3) * 0.061, 0.026, 0.041, 0.026)
  glazing.box(0xdbe2e4, 0.29, mid + 0.055, 0.24, 0.208, 0.104, 0.19)
  box(0xf2f0e6, 0.29, mid + 0.111, 0.24, 0.223, 0.014, 0.20)
  // Third shelf: deli foods, apple bowl and dark grapes.
  const low = 1.071
  sphere(0xeee5d4, -0.30, low + 0.012, 0.24, 0.128, 0.012, 0.11)
  sphere(0x8e3a26, -0.31, low + 0.10, 0.33, 0.104, 0.063, 0.071, -0.18)
  for (let i = 0; i < 4; i++) sphere(0xc68b50, -0.39 + i * 0.053, low + 0.045, 0.16 + i % 2 * 0.02, 0.031, 0.034, 0.035)
  bowl(-0.015, low, 0.26, 0.13, 0xf0ebe0)
  for (let i = 0; i < 7; i++) fruit(0x92ba44, -0.09 + i % 3 * 0.064, low + 0.04 + Math.floor(i / 5) * 0.04,
    0.205 + Math.floor(i / 3) * 0.063, 0.044)
  bunch(0.28, low + 0.012, 0.24, 0x4d375f, 1.18)
  fruit(0xdd6240, 0.14, low, 0.12, 0.046, 'tomato')
  // Crisper: apples, pears, citrus and a small bunch of bananas.
  const crisp = 0.793
  for (let i = 0; i < 10; i++) fruit([0xd34b35, 0xeaa420, 0xb3c35c, 0xb24a39, 0xefaf32][i % 5],
    -0.36 + i % 5 * 0.174, crisp, 0.16 + Math.floor(i / 5) * 0.133, 0.06, i % 4 === 1 ? 'pear' : 'round')
  for (let i = 0; i < 3; i++) banana(-0.07 + i * 0.045, crisp + 0.043, 0.43 + i * 0.024)
  // A cool-white fixture above the top shelf.
  box(0xd7ddd8, 0, 2.012, 0.34, 0.43, 0.018, 0.21)
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.009, 0.16),
    new THREE.MeshBasicMaterial({ color: 0xfff2ce }))
  lamp.position.set(0, 2.001, 0.34)
  lamp.name = 'Refrigerator interior lamp'
  const group = new THREE.Group()
  group.name = 'Refrigerator stocked shelves'
  group.scale.x = -1
  group.add(opaque.finish('Modeled groceries'), glazing.finish('Glass shelves and crisper', clearMaterial), lamp)
  return group
}

function door(side) {
  const pivot = new THREE.Group()
  pivot.name = side < 0 ? 'Refrigerator left door' : 'Refrigerator right door'
  pivot.position.x = side * (half - 0.012)
  const b = batch(), glass = batch(), { box } = b
  const { bottle, jar, cucumber } = food(b)
  const center = -side * 0.255
  box(steel, center, 1.36, 0, 0.50, 1.399, 0.116)
  box(gasket, center, 1.36, 0.065, 0.48, 1.37, 0.018)
  box(liner, center, 1.36, 0.079, 0.451, 1.33, 0.032)
  box(charcoal, -side * 0.445, 1.313, -0.090, 0.026, 0.677, 0.052)
  for (const y of [1.03, 1.60]) box(0xc3c6c8, -side * 0.445, y, -0.075, 0.029, 0.035, 0.058)
  // Photo prints and magnets move with their original doors.
  const prints = side < 0 ? [[-3.161, 1.61, 0.135]] : [[-2.561, 1.235, -0.184], [-2.663, 1.667, 0.069]]
  for (const [x, y, rotation] of prints) {
    const local = x - fridge.x - pivot.position.x
    box(0xfff2d7, local, y, -0.061, 0.162, 0.197, 0.008, rotation)
    // Tiny waterfront snapshots and enamel paw magnets are part of the
    // opaque door batch. Rotate the ink and magnet about the paper centre.
    const print = (shape, color, dx, dy, z) => b.add(shape, color,
      local + dx*Math.cos(rotation) - dy*Math.sin(rotation),
      y + dy*Math.cos(rotation) + dx*Math.sin(rotation), z, rotation)
    const band = (paint, dx, dy, z, w, h) =>
      print(new THREE.PlaneGeometry(w,h).rotateY(Math.PI),paint,dx,dy,z)
    const spot = (paint, dx, dy, z, r) =>
      print(new THREE.CircleGeometry(r,10).rotateY(Math.PI),paint,dx,dy,z)
    const dusk = rotation < 0
    band(dusk ? 0x43517c : side<0 ? 0xea9773 : 0x89abbc,0,.012,-.067,.136,.136)
    spot(dusk ? 0xfaf1ca : 0xffdc96,side*.031,.041,-.068,.013)
    for (let i=-4;i<=4;i++) {
      const h = .018 + .032 * Math.abs(Math.sin(i*1.93 + y*5))
      band(dusk ? 0x272c4d : 0x424558,i*.015,-.019+h/2,-.069,.0145,h)
    }
    band(dusk ? 0x364266 : 0x527d95,0,-.037,-.07,.136,.038)
    for (const dy of [-.028,-.037,-.044]) band(0xf6c691,side*.031,dy,-.071,-.023-dy,.002)
    const disc = new THREE.CylinderGeometry(.023,.023,.02,14).rotateX(Math.PI/2)
    print(disc,side<0 ? 0xc85635 : dusk ? 0x23625d : 0xc79053,0,.078,-.077)
    spot(0xffebc7,0,.073,-.088,.0075)
    for (const s of [-1,0,1]) spot(0xffebc7,.009*s,.086-.004*Math.abs(s),-.088,.0035)
  }
  // The exterior comes first, so closing a door can skip its groceries
  // without splitting the opaque batch or changing its buffers.
  const closedIndexCount = b.indexCount
  // Four door racks, with clear retaining lips and opaque shelf bases.
  const levels = [0.78, 1.065, 1.38, 1.715]
  for (const y of levels) {
    box(liner, center, y, 0.157, 0.414, 0.022, 0.137)
    glass.box(0xc8d8df, center, y + 0.048, 0.224, 0.414, 0.095, 0.012)
    for (const sign of [-1, 1]) glass.box(0xd5e0e4, center + sign * 0.202, y + 0.048, 0.158, 0.012, 0.095, 0.14)
    box(0xe9eae5, center, y + 0.091, 0.224, 0.417, 0.009, 0.014)
  }
  const row = (y, colors, tall = false) => colors.forEach((color, i) => {
    const x = center + (i - (colors.length - 1) / 2) * 0.103
    if (tall) bottle(x, y + 0.013, 0.155, 0.039, 0.215, color, i % 2 ? 0xb9a68a : 0x9c5f46, null)
    else jar(x, y + 0.013, 0.155, 0.037, 0.105 + (i % 3) * 0.018, color, [0xc6b47e, 0x668b63, 0xad6f48, 0xc5c1bd][i], null)
  })
  if (side > 0) {
    row(levels[3], [0xe38f30, 0x373a45, 0x392c35, 0xb68b48])
    for (let i = 0; i < 6; i++) cucumber(center - 0.15 + i * 0.06, levels[2] + 0.06, 0.147, -0.32 + i * 0.11)
    row(levels[1], [0xe6d9b6, 0xc6ad51, 0xc8b25c, 0xc74f38])
    row(levels[0], [0xb3422c, 0xf3a32c, 0xeac249], true)
  } else {
    row(levels[3], [0xcb432a, 0x6f975c, 0xb8a27a, 0x476f89])
    row(levels[2], [0xe6d3ae, 0xd8c56d, 0xd0aa69])
    row(levels[1], [0xdcb14b, 0xbc5041, 0xd1bab2, 0x962f32])
    row(levels[0], [0xb33c2a, 0x87945a, 0xe3ae45, 0xeabb32], true)
  }
  const panel = b.finish('Door panel and stocked bins')
  panel.userData.closedIndexCount = closedIndexCount
  pivot.add(panel, glass.finish('Clear door bin fronts', clearMaterial))
  return pivot
}

// A scene SpotLight toggled by the doors changes the light count for every
// lit shader in the apartment. Keep the same cone, falloff and Three.js BRDF
// local to the fridge. The only changing input is the lamp power uniform.
function cabinetLighting(power) {
  const materials = new Map()
  const tint = new THREE.Color(0xffe8be)
  const angle = Math.PI * 0.43
  return mesh => {
    if (!mesh.isMesh || mesh.material.isMeshBasicMaterial) return
    const source = mesh.material
    if (!materials.has(source)) {
      const lit = source.clone()
      lit.customProgramCacheKey = () => source.customProgramCacheKey() + ':refrigerator'
      lit.onBeforeCompile = (shader, renderer) => {
        source.onBeforeCompile(shader, renderer)
        shader.uniforms.fridgePower = power
        shader.fragmentShader = 'uniform float fridgePower;\n' + shader.fragmentShader.replace(
          '#include <lights_fragment_end>', `
          #include <lights_fragment_end>
          if (fridgePower > 0.) {
            vec3 lamp = (viewMatrix * vec4(${fridge.x}, 1.96, ${fridge.z + 0.36}, 1.)).xyz;
            vec3 axis = normalize(mat3(viewMatrix) * vec3(0., 1.19, .08));
            vec3 incident = lamp - geometryPosition;
            directLight.direction = normalize(incident);
            float cone = getSpotAttenuation(${Math.cos(angle)}, ${Math.cos(angle * 0.62)}, dot(axis, directLight.direction));
            directLight.color = vec3(${tint.r.toFixed(6)}, ${tint.g}, ${tint.b})
              * (fridgePower * cone * getDistanceAttenuation(length(incident), 1.36, 2.));
            directLight.visible = cone > 0.;
            RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          }
        `)
      }
      materials.set(source, lit)
    }
    mesh.material = materials.get(source)
  }
}

export function createRefrigerator(scene) {
  const root = new THREE.Group()
  root.name = 'Refrigerator'
  root.position.set(fridge.x, 0, fridge.z)
  const cabinet = batch(), { box } = cabinet
  // Hollow shell. Keep a real opening behind the moving doors.
  box(charcoal, 0, 1.035, 0.749, 1.042, 2.07, 0.055)
  box(liner, 0, 1.357, 0.705, 0.92, 1.40, 0.027)
  for (const side of [-1, 1]) {
    box(charcoal, side * 0.495, 1.035, 0.405, 0.052, 2.07, 0.75)
    box(liner, side * 0.455, 1.36, 0.393, 0.026, 1.40, 0.658)
  }
  box(charcoal, 0, 2.04, 0.406, 1.042, 0.06, 0.75)
  box(liner, 0, 1.995, 0.392, 0.92, 0.027, 0.655)
  box(charcoal, 0, 0.332, 0.406, 1.042, 0.664, 0.75)
  box(0x999ba9, 0, 0.35, -0.004, 1.038, 0.557, 0.116)
  box(charcoal, 0, 0.545, -0.086, 0.744, 0.023, 0.052)
  const body = cabinet.finish('Refrigerator shell and freezer')
  body.castShadow = true
  const doors = [-1, 1].map(door)
  // Keep the cabinet, prompts and collision planes live while closed.
  // Stock the hidden shelves in idle time or on demand if opened sooner.
  const light = new THREE.Uniform(0)
  const illuminate = cabinetLighting(light)
  let shelves
  function stock() {
    if (!shelves) {
      shelves = interior()
      shelves.traverse(illuminate)
      shelves.visible = false
      root.add(shelves)
    }
    return shelves
  }
  root.add(body, ...doors)
  root.traverse(illuminate)
  scene.add(root)
  // Door sweep follows the player's collision solver. When closed these
  // narrow bounds stay within the existing refrigerator footprint.
  const obstacles = doors.map(() => ({ x: fridge.x, z: fridge.z + 0.1, w: 0, d: 0 }))
  const caseBounds = new THREE.Box3(new THREE.Vector3(fridge.x - half, fridge.bottom, fridge.z - 0.12),
    new THREE.Vector3(fridge.x + half, fridge.top, fridge.z + 0.71))
  // Make the HUD forgiving at oblique angles and when aiming at the freezer.
  // Direct clicks still need to hit the actual appliance.
  const promptBounds = new THREE.Box3(new THREE.Vector3(fridge.x - half - 0.20, 0.12, fridge.z - 0.12),
    new THREE.Vector3(fridge.x + half + 0.20, fridge.top + 0.13, fridge.z + 0.30))
  caseBounds.min.y = 0.12
  const hitBoxes = [
    new THREE.Box3(new THREE.Vector3(0, fridge.bottom, -0.12), new THREE.Vector3(0.51, fridge.top, 0.23)),
    new THREE.Box3(new THREE.Vector3(-0.51, fridge.bottom, -0.12), new THREE.Vector3(0, fridge.top, 0.23)),
  ]
  const target = new THREE.Ray(), local = new THREE.Ray(), inverse = new THREE.Matrix4()
  const point = new THREE.Vector3()
  const openPrompt = { id: 'fridge', label: 'Open refrigerator' }
  const closePrompt = { id: 'fridge', label: 'Close refrigerator' }
  let open = false, progress = 0
  const distance = player => Math.hypot(player.x - fridge.x, player.z - fridge.z)
  // Require space for the French-door sweep before opening or manually closing.
  const clear = player => player.z < fridge.z - 0.69 || Math.abs(player.x - fridge.x) > half + 0.23
  function pose() {
    const angle = Math.PI * 0.5 * THREE.MathUtils.smoothstep(progress, 0, 1)
    const inside = progress > 0.001
    if (inside || shelves) stock().visible = inside
    const sin = Math.sin(angle), cos = Math.cos(angle)
    for (let i = 0; i < doors.length; i++) {
      const pivot = doors[i], obstacle = obstacles[i]
      const panel = pivot.children[0], bins = pivot.children[1]
      bins.visible = inside
      panel.geometry.setDrawRange(0, bins.visible ? Infinity : panel.userData.closedIndexCount)
      const side = i * 2 - 1
      pivot.rotation.y = -side * angle
      obstacle.x = fridge.x + pivot.position.x - side * (0.25 * cos + 0.065 * sin)
      obstacle.z = fridge.z - 0.25 * sin
      obstacle.w = cos * 0.50 + 0.12 + 0.13 * sin
      obstacle.d = sin * 0.50 + 0.12
    }
    light.value = 0.22 * THREE.MathUtils.smoothstep(progress, 0, 0.42)
    root.updateMatrixWorld(true)
  }
  pose()
  function nearby(player, ray) {
    if (player.z >= fridge.z - 0.15 || distance(player) > fridge.reach) return null
    const direct = !!ray
    if (!ray) {
      target.origin.set(player.x, player.y, player.z)
      target.direction.set(-Math.sin(player.yaw) * Math.cos(player.pitch), Math.sin(player.pitch), -Math.cos(player.yaw) * Math.cos(player.pitch))
      ray = target
    }
    if (!ray.intersectsBox(direct ? caseBounds : promptBounds)) {
      if (!progress) return null
      let hit = false
      for (let i = 0; !hit && i < doors.length; i++) {
        inverse.copy(doors[i].matrixWorld).invert()
        local.copy(ray).applyMatrix4(inverse)
        hit = !!local.intersectBox(hitBoxes[i], point)
      }
      if (!hit) return null
    }
    return open ? closePrompt : openPrompt
  }
  function toggle(player) {
    if (distance(player) > fridge.reach || !clear(player)) return false
    open = !open
    return true
  }
  // An explicit interaction at close range takes a short collision-checked
  // step away from the door sweep. Never move the player through furniture.
  function activate(player, blockers) {
    if (distance(player) > fridge.reach) return false
    if (!clear(player)) movePlayer(player, 0, fridge.z - 0.84 - player.z, blockers)
    return toggle(player)
  }
  function update(dt, player, instant = false) {
    if (open && distance(player) > fridge.reach + 0.18) open = false
    // Do not swing a door into the viewer while they are peeking inside.
    if (!clear(player)) return
    const next = instant ? Number(open) : THREE.MathUtils.clamp(progress + (open ? 1 : -1) * dt / 0.55, 0, 1)
    if (next !== progress) { progress = next; pose() }
  }
  return { root, doors, prepare: stock, get shelves() { return stock() }, light, obstacles, nearby, toggle, activate, update, get open() { return open }, get progress() { return progress } }
}
