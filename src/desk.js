import * as THREE from 'three'
import { finishCode, finishFurniture } from './furnitureMaterial.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { halfCanvas } from './textureBudget.js'
import { texture } from './displays.js'
import { hammocks, hammockPost } from './hammocks.js'
import { addMacBook } from './macbook.js'
import { addGamingPC } from './pc.js'
import { createDeskPower } from './deskPower.js'
import { reduceMotion } from './settings.js'
import { deskChair } from './navigation.js'

// Curve the shell, glass and trim about the same axis. The middle of the panel
// stays at z=0 and the sides wrap towards the player.
function curve(geometry, radius) {
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const angle = p.getX(i) / radius
    const r = radius - p.getZ(i)
    p.setXYZ(i, Math.sin(angle) * r, p.getY(i), radius - Math.cos(angle) * r)
  }
  geometry.computeVertexNormals()
  return geometry
}

function workbench(scene, area, contactMaterial) {
  const batches = new Map()
  const lights = []
  const groups = []
  function zone(name) {
    area = name
  }
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true })
  const led = new THREE.MeshBasicMaterial({ vertexColors: true })
  const mesh = (parent, g, m, x, y, z) => {
    const obj = new THREE.Mesh(g, m)
    obj.position.set(x, y, z)
    parent.add(obj)
    return obj
  }
  const put = (parent, g, c, x, y, z, lit = false) => {
    if (c.isMaterial) return mesh(parent, g, c, x, y, z)
    const obj = mesh(parent, g, lit ? led : solid, x, y, z)
    const color = new THREE.Color(c)
    const attr = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
    for (let i = 0; i < attr.count; i++) attr.setXYZ(i, color.r, color.g, color.b)
    g.setAttribute('color', attr)
    if (!lit) obj.userData.finish = finishCode(area, c)
    const name = lit ? 'Desk LEDs' : area
    if (!batches.has(name)) batches.set(name, [])
    batches.get(name).push(obj)
    return obj
  }
  // A bevel has the same directions and topology at every scale. Weld
  // the untextured template once (56 vertices instead of 324 per box).
  const bevel = mergeVertices(new THREE.BufferGeometry().copy(
    new RoundedBoxGeometry(1, 1, 1, 1, 0.125).deleteAttribute('uv'),
  ))
  const box = (p, x, y, z, w, h, d, c, r = 0, lit = false) => {
    if (!r) return put(p, new THREE.BoxGeometry(w, h, d), c, x, y, z, lit)
    if (c.isMaterial) return put(p, new RoundedBoxGeometry(w, h, d, 1, r), c, x, y, z)
    const g = bevel.clone()
    const { position, normal } = g.attributes
    r = Math.min(r, w / 2, h / 2, d / 2)
    for (let i = 0; i < position.count; i++) {
      position.setXYZ(i,
        Math.sign(position.getX(i)) * (w / 2 - r) + normal.getX(i) * r,
        Math.sign(position.getY(i)) * (h / 2 - r) + normal.getY(i) * r,
        Math.sign(position.getZ(i)) * (d / 2 - r) + normal.getZ(i) * r)
    }
    return put(p, g, c, x, y, z, lit)
  }
  const cylinders = new Map()
  const cyl = (p, x, y, z, top, bottom, h, c, n = 20, lit = false) => {
    if (top !== bottom || c.isMaterial) {
      return put(p, new THREE.CylinderGeometry(top, bottom, h, n), c, x, y, z, lit)
    }
    // Share the seam and cap centers without merging the sharp rim normals.
    if (!cylinders.has(n)) cylinders.set(n, mergeVertices(new THREE.BufferGeometry().copy(
      new THREE.CylinderGeometry(1, 1, 1, n).deleteAttribute('uv'),
    )))
    return put(p, cylinders.get(n).clone().scale(top, h, top), c, x, y, z, lit)
  }
  const pipe = (p, c, r, ...points) => {
    const path = new THREE.CatmullRomCurve3(points.map((pt) => new THREE.Vector3(...pt)))
    return put(p, new THREE.TubeGeometry(path, points.length * 4, r, 6, false), c, 0, 0, 0)
  }
  const group = (x, y, z, yaw = 0, parent = scene) => {
    const p = new THREE.Group()
    groups.push(p)
    p.position.set(x, y, z)
    p.rotation.y = yaw
    parent.add(p)
    return p
  }
  const label = (p, x, y, z, w, h, map) => {
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
    return put(p, new THREE.PlaneGeometry(w, h), mat, x, y, z)
  }
  const shadows = []
  const shadow = (p, x, y, z, w, d) => {
    const o = mesh(p, new THREE.PlaneGeometry(w, d), contactMaterial, x, y, z)
    o.rotation.x = -Math.PI / 2
    o.raycast = () => {}
    shadows.push(o)
  }
  function bake() {
    // Keep the screen, animated textures and labels separate. A single
    // bounding box spanning the laptop and desk would defeat culling.
    scene.updateMatrixWorld(true)
    if (shadows.length > 1) {
      // The keyboard, mouse, speakers, cup and legs all use one radial
      // mask. Bake their separate footprints into a single transparent draw.
      const masks = shadows.map(o => {
        o.removeFromParent()
        return o.geometry.applyMatrix4(o.matrixWorld)
      })
      const contacts = new THREE.Mesh(mergeGeometries(masks), contactMaterial)
      contacts.name = 'Desk shadows'
      contacts.raycast = () => {}
      contacts.matrixAutoUpdate = false
      scene.add(contacts)
      for (const mask of masks) mask.dispose()
    }
    const solids = []
    for (const [name, batch] of batches) {
      const finishes = []
      let first = 0
      const geometries = batch.map((obj) => {
        // Keep reusable vertices on curved screens, tubes and fabric.
        const g = obj.geometry
        if (obj.userData.finish) finishes.push([first, g.attributes.position.count, obj.userData.finish])
        first += g.attributes.position.count
        if (!g.index) {
          const index = new Uint16Array(g.attributes.position.count)
          for (let i = 0; i < index.length; i++) index[i] = i
          g.setIndex(new THREE.BufferAttribute(index, 1))
        }
        // The textured pieces aren't in the solid/LED batches.
        g.deleteAttribute('uv')
        if (obj.material === led) g.deleteAttribute('normal')
        g.applyMatrix4(obj.matrixWorld)
        obj.removeFromParent()
        return g
      })
      const merged = new THREE.Mesh(mergeGeometries(geometries), batch[0].material)
      const geometry = merged.geometry
      const { normal, color } = geometry.attributes
      // Keep the full dynamic range of the LED gradients and hammock folds.
      if (normal) {
        const signed = new Int16Array(normal.array.length)
        for (let i = 0; i < signed.length; i++) signed[i] = Math.round(normal.array[i] * 32767)
        geometry.setAttribute('normal', new THREE.BufferAttribute(signed, 3, true))
      }
      if (color.array.every(v => v >= 0 && v <= 1)) {
        const rgb = new Uint16Array(color.array.length)
        for (let i = 0; i < rgb.length; i++) rgb[i] = Math.round(color.array[i] * 65535)
        geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3, true))
      }
      merged.name = name
      merged.geometry.computeBoundingBox()
      merged.matrixAutoUpdate = false
      merged.castShadow = merged.receiveShadow = merged.material === solid
      if (merged.castShadow) solids.push(merged)
      else lights.push(merged)
      finishFurniture(merged, finishes)
      scene.add(merged)
      for (const g of geometries) g.dispose()
    }
    // A group's children may themselves have been temporary frames. Only
    // prune the builder's own nodes, from leaves to roots.
    for (let i = groups.length - 1; i >= 0; i--) {
      if (!groups[i].children.length) groups[i].removeFromParent()
      // The remaining displays, fans and keys animate through uniforms
      // and texture offsets. The swiveling seat is a separate root.
      else if (groups[i].parent === scene) groups[i].userData.reusePose = true
    }
    return solids
  }
  return { box, cyl, pipe, put, group, label, shadow, zone, bake, lights }
}

function balcony(b) {
  const p = b.group(0, 0, 0)
  const metal = 0x373246
  for (const x of [-3.375, -2.17, -1.045, 1.045, 2.17, 3.375]) {
    b.box(p, x, 1.425, 0, 0.055, 2.85, 0.1, metal)
    b.box(p, x, 1.425, 0.052, 0.026, 2.85, 0.012, 0x584f5c)
    b.box(p, x - 0.025, 1.425, -0.038, 0.005, 2.85, 0.01, 0xeaa184)
  }
  for (const y of [0.11, 2.785]) b.box(p, 0, y, -0.01, 6.8, 0.105, 0.095, metal)
  b.box(p, 0, 0.07, 0, 6.8, 0.14, 0.19, 0xc99d86)
  b.box(p, 0, 0.152, 0, 6.8, 0.028, 0.26, 0xf0c8aa)
  b.box(p, 0, 2.78, 0.067, 6.8, 0.125, 0.16, 0xf0c3a2)
  // Cambered aluminium slats gathered inside the existing headrail.
  // Keep the seven identical profiles in one narrow, cullable draw.
  const slat = new THREE.BoxGeometry(6.75, .005, .074, 1, 1, 3)
  const corners = slat.attributes.position
  for (let i = 0; i < corners.count; i++) {
    const u = corners.getZ(i) / .037
    corners.setY(i, corners.getY(i) + .003 - .005 * u * u - .002 * u)
  }
  slat.computeVertexNormals()
  const blinds = new THREE.InstancedMesh(slat, new THREE.MeshLambertMaterial({color: 0xe5b599}), 7)
  blinds.name = 'Gathered window blinds'
  for (let i = 0; i < blinds.count; i++) {
    blinds.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 2.704 - i * .019, .098))
    blinds.setColorAt(i, new THREE.Color().setScalar(.78 + .036 * i))
  }
  blinds.castShadow = blinds.receiveShadow = true
  p.add(blinds)
  b.box(p, 0, 2.576, .098, 6.75, .014, .082, 0xc48e73)
  for (const x of [-2.82, -.91, .91, 2.82]) {
    b.box(p, x, 2.654, .14, .009, .141, .005, 0xd6ab86)
  }
  for (const x of [-3.24, -3.11, 3.11, 3.24]) {
    for (let i = 0; i < 7; i++) {
      const offset = Math.sin(i * 0.56) * 0.034
      b.cyl(p, x + offset, 1.375, 0.13 + i * 0.031, 0.073, 0.107, 2.75, i % 2 ? 0xb67e69 : 0xddab87, 8)
    }
  }
}

// The local +Z axis points onto the desktop, from either the rear or the right edge.
function clamp(b, x, z, yaw) {
  const p = b.group(x, 0.76, z, yaw)
  b.box(p, 0, 0.009, 0.022, 0.123, 0.018, 0.16, 0x242330, 0.004)
  b.box(p, 0, -0.052, -0.012, 0.092, 0.119, 0.022, 0x171621, 0.003)
  b.box(p, 0, -0.106, 0.033, 0.092, 0.015, 0.109, 0x242330, 0.003)
  b.cyl(p, 0, -0.073, 0.051, 0.03, 0.028, 0.012, 0x3f3b4b, 12)
  b.cyl(p, 0, -0.115, 0.051, 0.008, 0.008, 0.078, 0x7a7584, 10)
  b.cyl(p, 0, -0.154, 0.051, 0.022, 0.027, 0.026, 0x171621, 8)
}

function link(b, from, to) {
  const delta = to.clone().sub(from)
  const p = b.group(...from.clone().lerp(to, 0.5).toArray())
  p.lookAt(to)
  return [p, delta.length()]
}

function monitorArm(b, display, anchorX, bendX, bendY, port, trackY) {
  clamp(b, anchorX, 0.18, 0)
  const base = new THREE.Vector3(anchorX, 0.827, 0.23)
  const elbow = new THREE.Vector3(bendX, bendY, 0.269)
  const wrist = display.localToWorld(new THREE.Vector3(0, 0, -0.115))
  const hardware = b.group(0, 0, 0)
  b.cyl(hardware, base.x, 0.789, base.z, 0.04, 0.048, 0.023, 0x14141e)
  for (const { x, y, z } of [base, elbow]) {
    b.cyl(hardware, x, y, z, 0.034, 0.034, 0.072, 0x191923)
    b.cyl(hardware, x, y + 0.036, z, 0.029, 0.03, 0.004, 0x595769)
    b.cyl(hardware, x, y + 0.039, z, 0.025, 0.025, 0.004, 0x242431)
    b.cyl(hardware, x, y + 0.041, z, 0.007, 0.007, 0.002, 0x12121b, 6)
  }
  const [lower, reach] = link(b, base, elbow)
  b.box(lower, 0, 0, 0, 0.052, 0.045, reach, 0x232432, 0.008)
  b.box(lower, 0, -0.023, 0, 0.035, 0.012, reach - 0.069, 0x10111a, 0.004)
  // The top link and its gas spring share a hinge at the back of the VESA plate.
  const [upper, length] = link(b, elbow, wrist)
  b.box(upper, 0, 0.014, 0, 0.05, 0.033, length, 0x292937, 0.008)
  b.cyl(upper, 0, -0.013, 0, 0.008, 0.008, length, 0x88889a, 10).rotation.x = Math.PI / 2
  b.cyl(upper, 0, -0.013, -length * 0.17, 0.017, 0.017, length * 0.65, 0x11121c, 12).rotation.x = Math.PI / 2
  b.box(display, 0, 0, -0.055, 0.116, 0.116, 0.018, 0x222230, 0.006)
  b.box(display, 0, 0, -0.084, 0.055, 0.061, 0.058, 0x171822, 0.006)
  b.cyl(display, 0, 0, -0.115, 0.032, 0.032, 0.078, 0x191923).rotation.z = Math.PI / 2
  for (const side of [-1, 1]) {
    b.cyl(display, side * 0.04, 0, -0.115, 0.013, 0.013, 0.004, 0x565665, 8).rotation.z = Math.PI / 2
    for (const y of [-0.05, 0.05]) {
      b.cyl(display, side * 0.05, y, -0.065, 0.004, 0.004, 0.003, 0x88889a, 6).rotation.x = Math.PI / 2
    }
  }
  // Follow the arm past its clamp, then the clips under the back edge.
  // The two leads stay on separate tracks until they turn down to the GPU.
  const guide = anchorX + 0.067
  b.box(display, 0, -0.074, -0.057, 0.021, 0.014, 0.024, 0x141420, 0.002)
  b.pipe(
    hardware,
    0x242333,
    0.004,
    display.localToWorld(new THREE.Vector3(0, -0.074, -0.067)).toArray(),
    [wrist.x, wrist.y - 0.079, wrist.z],
    [elbow.x, elbow.y - 0.04, elbow.z],
    [base.x - 0.042, 0.805, 0.223],
    [base.x, 0.796, 0.178],
    [guide - 0.012, 0.779, 0.131],
    [guide, 0.742, 0.128],
    [guide, trackY + 0.032, 0.148],
    [guide + 0.031, trackY, 0.188],
    [guide + 0.081, trackY, 0.192],
    [port.x - 0.112, trackY, 0.192],
    [port.x - 0.052, trackY, 0.19],
    [port.x - 0.012, trackY - 0.02, 0.163],
    [port.x, trackY - 0.071, 0.145],
    [port.x, port.y + 0.068, 0.145],
    [port.x, port.y + 0.013, port.z - 0.029],
    [port.x, port.y, port.z - 0.014],
    port.toArray(),
  )
}

function monitors(b, maps, [mainPort, leftPort], powerPort) {
  const primary = b.group(0.015, 1.114, 0.473)
  const left = b.group(-0.625, 1.156, 0.638, 0.49)
  monitorArm(b, primary, 0.22, -0.09, 0.887, mainPort, 0.641)
  monitorArm(b, left, -0.389, -0.651, 0.919, leftPort, 0.624)
  createDeskPower(b, powerPort, primary, left)
  const clips = b.group(0, 0, 0)
  for (const x of [-0.135, 0.102, 0.407, 0.531]) {
    b.box(clips, x, 0.659, 0.201, 0.018, 0.094, 0.007, 0x191924)
    b.box(clips, x, 0.632, 0.192, 0.019, 0.035, 0.019, 0x3a3947, 0.004)
  }
  for (const y of [0.302, 0.482]) {
    b.box(clips, (mainPort.x + leftPort.x) / 2, y, 0.145, 0.048, 0.014, 0.015, 0x353342, 0.003)
  }
  // 38-inch, 24:10 G-SYNC screen with a 1.8 m curve, and a portrait 4K screen.
  const w = 0.898,
    h = 0.374
  b.put(primary, curve(new THREE.BoxGeometry(w + 0.027, h + 0.038, 0.048, 48), 1.8), 0x12121c, 0, -0.004, -0.024)
  b.put(primary, curve(new THREE.BoxGeometry(w + 0.029, h + 0.04, 0.009, 48), 1.8), 0x35313f, 0, -0.004, -0.04)
  const glass = new THREE.MeshBasicMaterial({ map: maps.main })
  const screen = b.put(primary, curve(new THREE.PlaneGeometry(w, h, 48), 1.8), glass, 0, 0, 0.002)
  screen.name = 'Portfolio'
  const stripe = texture(1024, 32, (ctx) => {
    ctx.font = '700 22px "IBM Plex Mono"'
    ctx.fillStyle = '#b9b8c2'
    ctx.textAlign = 'center'
    ctx.fillText('L G', 512, 23)
    ctx.fillStyle = '#a3df65'
    ctx.fillRect(14, 7, 16, 16)
    ctx.fillStyle = '#cacbd7'
    ctx.textAlign = 'left'
    ctx.font = '700 16px "IBM Plex Mono"'
    ctx.fillText('G-SYNC', 36, 21)
  })
  b.put(
    primary,
    curve(new THREE.PlaneGeometry(0.863, 0.024, 48), 1.8),
    new THREE.MeshBasicMaterial({ map: stripe, transparent: true, depthWrite: false }),
    0,
    -0.198,
    0.004,
  )
  b.box(primary, 0.427, -0.198, 0.056, 0.007, 0.002, 0.002, 0x9efcff, 0, true)
  b.box(left, 0, 0, -0.023, 0.365, 0.638, 0.048, 0x181727, 0.006)
  b.box(left, 0, 0, -0.04, 0.366, 0.639, 0.01, 0x484352, 0.003)
  const portrait = b.put(
    left,
    new THREE.PlaneGeometry(0.339, 0.603),
    maps.portrait,
    0.002,
    0,
    0.002,
  )
  b.box(left, -0.165, -0.306, 0.002, 0.003, 0.004, 0.002, 0xa8ffff, 0, true)
  return { screen, portrait }
}

// Taper an octagonal skirt into a flat legend pad. Split the normals at
// each bevel and close the underside, using 36 triangles per key.
export function keycapGeometry(width) {
  const positions = [], indices = []
  function face(...points) {
    const start = positions.length / 3
    for (const point of points) positions.push(...point)
    for (let i = 2; i < points.length; i++) indices.push(start, start + i - 1, start + i)
  }
  function skirt(x, y, z) {
    const a = x - 0.002, b = z - 0.002
    return [
      [-x, y, b], [-a, y, z], [a, y, z], [x, y, b],
      [x, y, -b], [a, y, -z], [-a, y, -z], [-x, y, -b],
    ]
  }
  const base = skirt(width / 2 - 0.0019, -0.0075, 0.0115)
  const rim = skirt(width / 2 - 0.003, 0.0052, 0.0104)
  const x = width / 2 - 0.0052, y = 0.0075, z = 0.0082
  const top = [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]
  for (let i = 0; i < 8; i++) {
    const next = (i + 1) % 8
    face(base[i], base[next], rim[next], rim[i])
  }
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4
    face(rim[i * 2], rim[i * 2 + 1], top[i])
    face(rim[i * 2 + 1], rim[next * 2], top[next], top[i])
  }
  face(...top)
  face(...base.reverse())
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// A 65% wireless keyboard. The diffuser, legends and switch plate share
// one moving color texture. Only the texture offset changes each frame.
function mechanicalKeyboard(b, p) {
  const board = b.group(-0.048, 0.008, 0.822, 0, p)
  b.shadow(p, -0.055, 0.0068, 0.839, 0.61, 0.269)
  b.box(board, 0, 0.013, 0, 0.418, 0.026, 0.158, 0x10111c, 0.006)
  b.box(board, 0, 0.027, 0, 0.419, 0.006, 0.158, 0x252737, 0.002)
  const rgb = texture(512, 4, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, w, 0)
    const colors = ['#ff5378', '#ffad44', '#cbfa4d', '#48ffba', '#44dbff', '#6875ff', '#c477ff', '#ff52db', '#ff5378']
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
  })
  rgb.wrapS = THREE.RepeatWrapping
  rgb.repeat.x = 0.82
  const plate = b.label(board, 0, 0.0302, 0, 0.406, 0.14, rgb)
  plate.rotation.x = -Math.PI / 2
  plate.material.opacity = 0.84
  b.label(board, 0, 0.021, 0.0792, 0.403, 0.003, rgb)

  const rows = [
    [['Esc', 1], ...'1234567890-=', ['Back', 2], 'Del'],
    [['Tab', 1.5], ...'QWERTYUIOP[]', ['\\', 1.5], 'PgUp'],
    [['Caps', 1.75], ..."ASDFGHJKL;'", ['Enter', 2.25], 'PgDn'],
    [['Shift', 2.25], ...'ZXCVBNM,./', ['Shift', 1.75], '↑', 'End'],
    [['Ctrl', 1.25], ['Win', 1.25], ['Alt', 1.25], ['━', 6.25], 'Alt', 'Fn', 'Ctrl', '←', '↓', '→'],
  ]
  const caps = new Map()
  const mask = texture(1600, 560, (ctx, w, h) => {
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'white'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    rows.forEach((row, i) => {
      let edge = -0.2
      const z = (i - 2) * 0.027
      for (const key of row) {
        const [text, units] = Array.isArray(key) ? key : [key, 1]
        const width = units * 0.025, x = edge + width / 2
        const color = ['Esc', 'Enter', '━'].includes(text) ? 0x414356 : text.length > 1 ? 0x1b1d2a : 0x292c3a
        if (!caps.has(units)) caps.set(units, keycapGeometry(width))
        b.box(board, x, 0.032, z, width - 0.008, 0.005, 0.017, 0x161620)
        b.put(board, caps.get(units).clone(), color, x, 0.0395, z)
        ctx.font = '700 ' + (text.length > 1 ? 20 : 34) + 'px "IBM Plex Mono", monospace'
        ctx.shadowColor = 'white'
        ctx.shadowBlur = 7
        ctx.fillText(text, w * (0.5 + x / 0.406), h * (0.5 + z / 0.14), (width - 0.008) * w / 0.406)
        edge += width
      }
    })
  })
  // All antialiasing samples in the legend mask are grayscale. Keep the
  // full mip chain in R8 and sample red instead of the default green.
  mask.format = THREE.RedFormat
  mask.colorSpace = THREE.NoColorSpace
  const legends = b.label(board, 0, 0.0473, 0, 0.406, 0.14, rgb)
  legends.rotation.x = -Math.PI / 2
  legends.material.alphaMap = mask
  legends.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>',
      'diffuseColor.a *= texture2D(alphaMap, vAlphaMapUv).r;')
  }
  return {
    legendBudget: halfCanvas(mask),
    updateKeys(time) {
      if (!reduceMotion) rgb.offset.x = (0.35 - time * 0.0625) % 1
    },
  }
}

function peripherals(b, speakerPorts) {
  const p = b.group(0, 0.76, 0)
  b.box(p, 0.006, 0.003, 0.796, 0.963, 0.006, 0.412, 0x433e5a, 0.002)
  const mat = texture(1024, 432, (ctx, w, h) => {
    ctx.fillStyle = '#232137'
    ctx.fillRect(0, 0, w, h)
    for (let j = 0; j < 23; j++) {
      ctx.beginPath()
      for (let x = 0; x <= w; x += 4) {
        const y = -164 + j * 33 + 48 * Math.sin(x * 0.01 + j * 0.24) + 28 * Math.cos(x * 0.018 - j * 0.27)
        ctx.lineTo(x, y)
      }
      ctx.strokeStyle = j % 5 ? '#322f46' : '#443c58'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    // Fade the contour lines to plain fabric where the wireless board sits.
    const fabric = ctx.createRadialGradient(454, 226, 64, 454, 226, 185)
    fabric.addColorStop(0, '#232137')
    fabric.addColorStop(1, '#23213700')
    ctx.scale(2, 1)
    ctx.translate(-227, 0)
    ctx.fillStyle = fabric
    ctx.fillRect(227, 0, w / 2, h)
  })
  // Keep the contour fabric in the same lighting space as the keyboard.
  const cloth = b.put(p, new THREE.PlaneGeometry(0.955, 0.403),
    new THREE.MeshLambertMaterial({ map: mat, emissive: 0x070819 }),
    0.006, 0.0061, 0.796)
  cloth.rotation.x = -Math.PI / 2
  cloth.receiveShadow = true
  const keyboard = mechanicalKeyboard(b, p)
  const mouse = b.group(0.275, 0.007, 0.821, -0.145, p)
  b.shadow(mouse, 0, 0.0003, 0, 0.168, 0.2)
  b.put(
    mouse,
    new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    0x111218,
    0,
    0.005,
    0,
  ).scale.set(0.044, 0.045, 0.072)
  b.box(mouse, 0, 0.035, -0.035, 0.002, 0.014, 0.049, 0x030406)
  b.box(mouse, 0, 0.045, -0.025, 0.011, 0.013, 0.027, 0x313340, 0.004)
  b.box(mouse, 0, 0.051, -0.025, 0.004, 0.002, 0.015, 0xb4ffff, 0, true)
  // Ceramic mug with a coffee surface, on a cork coaster.
  const cup = b.group(-0.375, 0.007, 0.805, 0.32, p)
  b.shadow(cup, 0, 0.0001, 0, 0.242, 0.225)
  b.cyl(cup, 0, 0.005, 0, 0.084, 0.084, 0.01, 0xb07454)
  b.cyl(cup, 0, 0.074, 0, 0.066, 0.055, 0.132, 0xe6c6a2)
  b.cyl(cup, 0, 0.14, 0, 0.066, 0.066, 0.005, 0xffebc2)
  b.cyl(cup, 0, 0.143, 0, 0.058, 0.058, 0.002, 0x432237)
  b.cyl(cup, 0, 0.1441, 0, 0.053, 0.053, 0.001, 0x623632)
  // Broken glints along the coffee rim facing the portrait monitor.
  for (const [a, span] of [[2.14, 0.64], [2.93, 0.26]]) {
    const highlight = new THREE.RingGeometry(0.048, 0.051, 10, 1, a, span)
    b.put(cup, highlight, 0xe7ae7c, 0, 0.1448, 0).rotation.x = -Math.PI / 2
  }
  b.pipe(cup, 0xf0cea7, 0.01, [-0.054, 0.114, 0], [-0.098, 0.104, 0], [-0.101, 0.059, 0], [-0.053, 0.041, 0])
  for (const sign of [-1, 1]) {
    b.box(cup, 0.022 * sign, 0.081, 0.058, 0.009, 0.014, 0.005, 0x402438)
    b.box(cup, 0.03 * sign, 0.068, 0.055, 0.014, 0.005, 0.005, 0xe58a69)
  }
  b.box(cup, 0, 0.071, 0.063, 0.019, 0.005, 0.003, 0x442238)
  // Aim both speakers at the chair, with the left behind the portrait panel.
  const left = speaker(b, p, -0.908, 0.346, 0.6)
  const right = speaker(b, p, 0.552, 0.426, -0.32)
  speakerWiring(b, left, right, speakerPorts)
  return { accessories: p, matBudget: halfCanvas(mat), ...keyboard }
}

function speaker(b, p, x, z, yaw) {
  const spk = b.group(x, 0, z, yaw, p)
  b.shadow(spk, 0, 0.0004, 0, 0.235, 0.226)
  b.box(spk, 0, 0.11, 0, 0.135, 0.22, 0.129, 0x292639, 0.009)
  for (const [y, r] of [
    [0.08, 0.054],
    [0.166, 0.027],
  ]) {
    b.cyl(spk, 0, y, 0.066, r, r, 0.007, 0x100f21).rotation.x = Math.PI / 2
    b.cyl(spk, 0, y, 0.072, r * 0.78, r * 0.85, 0.006, 0x4a4159).rotation.x = Math.PI / 2
    b.cyl(spk, 0, y, 0.076, r * 0.46, r * 0.38, 0.01, 0x1b1925).rotation.x = Math.PI / 2
  }
  b.cyl(spk, 0.047, 0.018, 0.065, 0.002, 0.002, 0.003, 0x9efcff, 8, true).rotation.x = Math.PI / 2
  return spk
}

function speakerWiring(b, left, right, ports) {
  const rack = b.group(0, 0, 0)
  const jacket = 0x171925, clip = 0x46495a
  // The right cabinet houses the amplifier. Measure each molded plug in
  // cabinet space, then follow its actual exit direction into the bend.
  function plug(spk, x, ring) {
    b.cyl(spk, x, .032, -.067, .007, .007, .005, ring, 10).rotation.x = Math.PI / 2
    b.cyl(spk, x, .032, -.076, .0058, .0058, .013, jacket, 8).rotation.x = Math.PI / 2
    b.cyl(spk, x, .032, -.087, .004, .004, .009, clip, 8).rotation.x = Math.PI / 2
    const at = z => spk.localToWorld(new THREE.Vector3(x, .032, z)).toArray()
    return [at(-.091), at(-.107)]
  }
  // Link the left satellite on its own track below the display leads.
  // Use a straight section between bends rather than tessellating 1.3 m
  // of taut wire. The retainers share the display clip mounting strips.
  const y = .598, z = .192
  const start = -.84, end = .452
  b.cyl(rack, (start+end)/2, y, z, .003, .003, end-start, jacket, 6).rotation.z = Math.PI / 2
  for (const x of [-.755, -.516, -.135, .102, .407]) {
    const top = x < -.4 ? .704 : .612
    b.box(rack, x, (top+y)/2, .201, .018, top-y, .007, jacket)
    b.box(rack, x, y, z, .019, .014, .014, clip)
  }
  for (const [spk, jack, x, sign, join] of [
    [left, .027, -.948, 1, start], [right, -.033, .542, -1, end],
  ]) {
    b.pipe(rack, jacket, .003, ...plug(spk, jack, 0xd7dce7),
      [x, .766, .203], [x, .759, .17], [x, .737, .155],
      [x, .644, .155], [x+sign*.013, .611, .174],
      [x+sign*.045, y, z], [join, y, z])
  }
  // Power and signal drop as a parallel pair behind the desktop. They
  // split below the last tie, clear of the GPU plugs and power strip.
  for (const [port, jack, offset, color] of [
    [ports.line, .005, -.006, 0x8bc85c], [ports.usb, .031, .006, 0x88889a],
  ]) {
    const x = .622+offset
    b.pipe(rack, jacket, .0025, ...plug(right, jack, color),
      [x, .764, .236], [x, .763, .193], [x, .754, .168],
      [x, .727, .155], [x, .686, .155], [x, .472, .155], [x, port.y+.077, .16],
      [x+.01, port.y+.035, .199], [port.x-.009, port.y+.004, .35],
      [port.x, port.y, port.z-.034], port.toArray())
  }
  b.box(rack, .622, .724, .17, .024, .014, .02, jacket)
  for (const height of [.724, .574, .438]) {
    b.box(rack, .622, height, .155, .022, .012, .01, clip)
  }
}

function sling(b, bed, canvas, shade) {
  // Cross-section of the fabric, from the underside through the rolled fleece
  // cuff to the sleeping surface. Keep the middle flat for the cat's paws.
  const profile = [
    [0, -0.064, shade],
    [0.085, -0.06, shade],
    [0.143, -0.05, canvas],
    [0.178, -0.029, canvas],
    [0.193, -0.02, shade],
    [0.198, -0.013, canvas],
    [0.198, 0.007, canvas],
    [0.197, 0.009, shade],
    [0.197, 0.01, 0xe1b180],
    [0.2, 0.02, 0xffe7b7],
    [0.195, 0.033, 0xfff3d4],
    [0.182, 0.038, 0xffeed0],
    [0.171, 0.031, 0xffeac3],
    [0.163, 0.008, 0xd4a881],
    [0.147, 0.001, 0xe9c9a5],
    [0.107, 0, 0xffead2],
    [0, 0, 0xffead2],
  ]
  const shape = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    64,
  )
  shape.scale(1.5, 1, 1)
  b.put(bed, shape, canvas, 0, 0, 0)
  const { position, color } = shape.attributes
  const tint = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    const [radius, y, dye] = profile[i % profile.length]
    const angle = (Math.floor(i / profile.length) * Math.PI) / 32
    const fold = Math.cos(16 * angle) * 0.7 + Math.sin(23 * angle) * 0.3
    const padding = radius > 0.16 && y > 0.01
    const gather = y < -0.02 ? fold * radius * 0.08 : 0
    position.setX(i, position.getX(i) * (1 + gather))
    position.setZ(i, position.getZ(i) * (1 + gather))
    if (padding) position.setY(i, y + fold * 0.002)
    tint.set(dye).multiplyScalar(1 + fold * (padding ? 0.07 : 0.15))
    color.setXYZ(i, tint.r, tint.g, tint.b)
  }
  shape.computeVertexNormals()
  const frame = new THREE.TorusGeometry(0.192, 0.009, 8, 48).rotateX(-Math.PI / 2).scale(1.5, 1, 1)
  b.put(bed, frame, 0x272431, 0, -0.024, 0)
  // Cream stitching and a small leather paw tab on the front seam.
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24
    const x = Math.sin(a),
      z = Math.cos(a)
    const stitch = b.box(bed, 0.297 * x, 0.001, 0.198 * z, 0.013, 0.002, 0.002, 0xffd8aa)
    stitch.rotation.y = Math.atan2(x, 1.5 * z)
  }
  const tab = b.group(-0.141, -0.002, 0.176, -0.345, bed)
  b.box(tab, 0, 0, 0, 0.054, 0.036, 0.006, 0xa2603c, 0.003)
  b.cyl(tab, 0, -0.004, 0.003, 0.007, 0.007, 0.002, 0xffda99, 8).rotation.x = Math.PI / 2
  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    b.cyl(tab, i * 0.007, 0.008 - i * i * 0.002, 0.003, 0.003, 0.003, 0.002, 0xffda99, 6).rotation.x = Math.PI / 2
  }
}

function hammockMount(b) {
  const x = 1.08,
    z = 0.605
  clamp(b, 1.05, z, -Math.PI / 2)
  const mast = b.group(x, 0, z)
  const top = hammocks[1].y + 0.034
  b.cyl(mast, 0, (0.778 + top) / 2, 0, 0.021, 0.021, top - 0.778, 0x22212f)
  b.cyl(mast, 0, 0.792, 0, 0.025, 0.032, 0.028, 0x141420)
  b.cyl(mast, 0, top, 0, 0.016, 0.023, 0.008, 0x151621)
  hammocks.forEach((h, index) => {
    const bed = b.group(h.x, h.y, h.z, h.yaw + Math.PI / 2)
    if (index === 0) sling(b, bed, 0xc96d43, 0x89402e)
    else sling(b, bed, 0x588b91, 0x395668)
    const y = h.y - 0.024
    b.cyl(mast, 0, y, 0, 0.033, 0.033, 0.057, 0x171824)
    b.cyl(mast, 0, y + 0.028, 0, 0.032, 0.032, 0.005, 0xca965b)
    b.cyl(mast, 0.037, y, 0, 0.013, 0.013, 0.023, 0x323341, 8).rotation.z = Math.PI / 2
    // A split yoke supports the hoop from below without crossing the cushion.
    const pivot = new THREE.Vector3(x, y, z)
    const local = bed.worldToLocal(pivot.clone())
    const angle = Math.atan2(local.x, 1.5 * local.z)
    for (const a of [angle - 0.48, angle + 0.48]) {
      const point = new THREE.Vector3(0.288 * Math.sin(a), -0.024, 0.192 * Math.cos(a))
      b.cyl(bed, point.x, point.y, point.z, 0.017, 0.017, 0.028, 0x343340, 12)
      const [brace, length] = link(b, pivot, bed.localToWorld(point))
      b.box(brace, 0, 0, 0, 0.025, 0.023, length, 0x282734, 0.004)
    }
  })
}

function chairBase(b) {
  const p = b.group(0, 0, 0)
  b.shadow(p, 0, 0.003, 0, 1, 0.94)
  b.cyl(p, 0, 0.234, 0, 0.043, 0.052, 0.394, 0x232234)
  for (let i = 0; i < 5; i++) {
    const leg = b.group(0, 0, 0, i * Math.PI * 0.4, p)
    b.box(leg, 0, 0.087, 0.147, 0.044, 0.045, 0.315, 0x252537, 0.008)
    b.cyl(leg, 0, 0.042, 0.279, 0.04, 0.04, 0.045, 0x181926, 10).rotation.z = Math.PI / 2
  }
}

function chairSeat(b) {
  const p = b.group(0, 0, 0)
  b.box(p, 0, 0.455, 0, 0.546, 0.083, 0.502, 0x282638, 0.036)
  b.box(p, 0, 0.476, -0.018, 0.52, 0.071, 0.478, 0x5f596d, 0.035)
  for (const s of [-1, 1]) {
    b.box(p, s * 0.265, 0.543, 0, 0.029, 0.273, 0.036, 0x262538)
    b.box(p, s * 0.265, 0.674, -0.035, 0.076, 0.04, 0.305, 0x201e30, 0.019)
    b.box(p, s * 0.265, 0.688, -0.035, 0.072, 0.025, 0.298, 0x434054, 0.012)
  }
  const back = b.group(0, 0.84, 0.227, 0, p)
  back.rotation.x = 0.15
  b.box(back, 0, 0, 0, 0.508, 0.758, 0.079, 0x272337, 0.037)
  b.box(back, 0, 0, -0.028, 0.444, 0.683, 0.094, 0x443e53, 0.042)
  b.box(back, 0, 0.31, -0.054, 0.414, 0.148, 0.114, 0x353444, 0.04)
  b.box(back, 0, -0.08, 0.038, 0.063, 0.54, 0.04, 0x15162a, 0.01)
  b.box(back, 0, -0.125, 0.044, 0.415, 0.065, 0.043, 0x15162a, 0.015)
}

export function createDesk(scene, maps, touch = false) {
  const contact = texture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 32)
    g.addColorStop(0, '#100921bc')
    g.addColorStop(0.55, '#1a112c78')
    g.addColorStop(1, '#19122500')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
  })
  const contactMaterial = new THREE.MeshBasicMaterial({ map: contact, transparent: true, depthWrite: false })
  const b = workbench(scene, 'Window frame', contactMaterial)
  balcony(b)
  b.zone('Desk')
  b.box(scene, 0, 0.732, 0.6, 2.1, 0.056, 0.84, 0x252434, 0.008)
  b.box(scene, 0, 0.7, 0.6, 2.05, 0.015, 0.78, 0x141522)
  for (const s of [-1, 1]) {
    const x = s * 0.862
    b.box(scene, x, 0.357, 0.58, 0.107, 0.664, 0.108, 0x21212e, 0.005)
    b.box(scene, x, 0.481, 0.58, 0.096, 0.43, 0.094, 0x292937)
    b.box(scene, x, 0.032, 0.58, 0.128, 0.064, 0.726, 0x181727, 0.012)
    b.shadow(scene, x, 0.002, 0.58, 0.33, 0.954)
  }
  b.box(scene, 0, 0.646, 0.459, 1.78, 0.091, 0.086, 0x1c1b2a)
  b.box(scene, 0.702, 0.696, 1, 0.187, 0.034, 0.048, 0x181826, 0.006)
  const ctrl = texture(320, 58, (ctx) => {
    ctx.font = '700 41px "IBM Plex Mono"'
    ctx.fillStyle = '#94f6ff'
    ctx.fillText('76.0', 4, 44)
    ctx.fillStyle = '#ddd9e8'
    ctx.fillText('  - +  M', 103, 44)
  })
  const heightLabel = b.label(scene, 0.702, 0.696, 1.025, 0.169, 0.026, ctrl)
  b.zone('Gaming PC')
  const { displayPorts, speakerPorts, powerPort, updateFans, glass } = addGamingPC(b)
  b.zone('Desk')
  const { screen, portrait } = monitors(b, maps, displayPorts, powerPort)
  const { accessories, updateKeys, matBudget, legendBudget } = peripherals(b, speakerPorts)
  let reduced = false
  b.zone('Desk hammocks')
  hammockMount(b)
  b.zone('MacBook')
  addMacBook(b)
  const solids = b.bake()
  const seat = new THREE.Group()
  const seatBuilder = workbench(seat, 'Chair base', contactMaterial)
  chairBase(seatBuilder)
  seatBuilder.zone('Desk chair')
  chairSeat(seatBuilder)
  // Keep the wheels and contact shadow fixed while the upper section swivels.
  const [base, cushion] = seatBuilder.bake()
  base.castShadow = cushion.castShadow = false
  cushion.matrixAutoUpdate = true
  seat.position.set(deskChair.x, 0, deskChair.z)
  scene.add(seat)
  return {
    touch,
    screen,
    glass,
    portrait,
    seat,
    base, cushion,
    solids, lights: b.lights,
    // The laptop and shared contact shadows extend into the kitchen.
    // Only these independent draws belong entirely to the window desk.
    details: [screen.parent, portrait.parent, glass.parent, seat, heightLabel, accessories],
    update(time, safe = false) {
      if (safe !== reduced) {
        reduced = safe
        matBudget(safe)
        legendBudget(safe)
      }
      if (glass.parent.visible) updateFans(time)
      if (accessories.visible) updateKeys(time)
    },
    releaseCanvases() {
      matBudget.dispose()
      legendBudget.dispose()
    },
    obstacles: [{ x: 0, z: 0.6, w: 2.1, d: 0.84 }, hammockPost, deskChair],
  }
}
