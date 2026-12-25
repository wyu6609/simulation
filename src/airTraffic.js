import * as THREE from 'three'

const { sin, cos, PI } = Math
const { smoothstep } = THREE.MathUtils

// Each aircraft is one indexed mesh. Local +X points toward the nose.
// Paint the lit and shaded facets once, leaving only the small rotor and
// beacon ranges to update during flight.
function airframe(name, build) {
  const positions = [], colors = [], indices = []
  const tint = new THREE.Color()
  function vertex(color, x, y, z, light = 1) {
    tint.set(color).multiplyScalar(light).toArray(colors, colors.length)
    positions.push(x, y, z)
    return positions.length / 3 - 1
  }
  function quad(color, a, b, c, d) {
    const i = vertex(color, ...a)
    vertex(color, ...b)
    vertex(color, ...c)
    vertex(color, ...d)
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  // Consecutive elliptical sections, including the engine nacelles and tail boom.
  function hull(color, rings, z = 0) {
    let previous
    for (const [x, y, h, w = h] of rings) {
      const start = positions.length / 3
      for (let i = 0; i < 8; i++) {
        const angle = i * PI / 4
        vertex(color, x, y + h * cos(angle), z + w * sin(angle), 0.67 + 0.33 * cos(angle))
        if (previous === undefined) continue
        const j = (i + 1) % 8
        indices.push(previous + i, start + i, start + j, previous + i, start + j, previous + j)
      }
      previous = start
    }
  }
  function lamp(color, x, y, z, r) {
    const p = vertex(color, x + r, y, z)
    vertex(color, x - r, y, z)
    for (const [dy, dz] of [[r, 0], [0, r], [-r, 0], [0, -r]]) vertex(color, x, y + dy, z + dz)
    for (let i = 0; i < 4; i++) {
      const j = p + 2 + (i + 1) % 4
      indices.push(p, p + 2 + i, j, p + 1, j, p + 2 + i)
    }
    return p
  }
  const beacon = build({ hull, quad, lamp })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true, forceSinglePass: true,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.visible = false
  return { mesh, beacon }
}

function jet({ hull, quad, lamp }) {
  const teal = 0x217285, navy = 0x1c3251
  hull(0xfff1e4, [[-20, 1, 0], [-15, 0.4, 1.25], [-11, 0, 2], [13.5, 0, 2],
    [16.5, -0.18, 1.73], [18.8, -0.45, 0.97], [20, -0.57, 0]])
  quad(teal, [-12, 1, 0], [-17.4, 8.4, 0], [-20, 8.4, 0], [-18.5, 0.7, 0])
  quad(0xffad5a, [-16.6, 7.3, 0.05], [-17.3, 8.35, 0.05], [-20, 8.35, 0.05], [-19.8, 7.3, 0.05])
  for (const side of [-1, 1]) {
    const tip = side * 18
    quad(navy, [4.5, -0.6, 0], [-5.6, 0.65, tip], [-7.2, 0.65, tip], [-4.2, -0.6, 0])
    quad(teal, [-5.6, 0.65, tip], [-6.5, 2.65, tip], [-7.2, 2.65, tip], [-7.2, 0.65, tip])
    quad(teal, [-14, 0.9, 0], [-18, 1.85, side * 7], [-19.5, 1.85, side * 7], [-18, 0.9, 0])
    quad(navy, [-11, 0.14, side * 2.02], [13.5, 0.14, side * 2.02],
      [13.5, 0.61, side * 1.82], [-11, 0.61, side * 1.82])
    quad(navy, [15.8, 0.24, side * 1.68], [18.7, 0.09, side * 0.84],
      [17.8, 0.95, side * 0.51], [15.8, 1, side * 1.35])
    const z = side * 6
    hull(teal, [[-0.6, -1.94, 0], [0.5, -1.94, 1.12], [3.4, -1.94, 1.32], [3.5, -1.94, 0]], z)
    hull(navy, [[3.48, -1.94, 1.04], [3.64, -1.94, 0]], z)
    lamp(side > 0 ? 0x4cffac : 0xff4935, -6.6, 2.65, tip, 0.76)
  }
  lamp(0xffe7ae, 17, -1.6, 0, 0.89)
  return lamp(0xff4833, 1, 2.13, 0, 0.9)
}

function helicopter({ hull, quad, lamp }) {
  const glass = 0x1b3856, body = 0xff854a
  hull(body, [[-7.1, 1, 0], [-6.8, 1, 0.17], [-2.2, 0.4, 0.46],
    [-1.1, 0.05, 1.14], [1.55, 0, 1.19], [3.15, -0.18, 0.86], [3.92, -0.51, 0]])
  hull(glass, [[-1.6, 1, 0], [-0.9, 1, 0.59], [0.86, 1, 0.57], [1.65, 1, 0]])
  quad(body, [-5.9, 0.42, 0], [-6.7, 2.28, 0], [-7.28, 2.28, 0], [-7.05, 0.3, 0])
  quad(glass, [-0.22, 1.2, 0], [0.19, 1.2, 0], [0.19, 2, 0], [-0.22, 2, 0])
  for (const s of [-1, 1]) {
    quad(glass, [-0.84, -0.2, s * 1.2], [-0.84, 0.78, s * 0.95],
      [1.13, 0.8, s * 1.02], [1.13, -0.2, s * 1.25])
    quad(glass, [1.45, -0.31, s * 1.23], [1.45, 1, s * 0.85],
      [2.92, 0.68, s * 0.66], [3.78, -0.32, s * 0.25])
    quad(glass, [-1.82, -1.91, s], [3, -1.91, s], [3.4, -1.7, s], [-1.82, -1.7, s])
    for (const x of [-0.85, 1.65])
      quad(glass, [x, -0.7, s * 0.56], [x + 0.2, -0.7, s * 0.56], [x + 0.2, -1.82, s], [x, -1.82, s])
  }
  lamp(0xffecb6, 3.05, -1, 0, 0.34)
  const beacon = lamp(0xff4635, -6.98, 2.3, 0, 0.36)
  // The pitch gives the blades a silhouette even when the rotor is nearly
  // edge-on. Append them last so only this range needs a position upload.
  quad(glass, [-6, 1.8, -0.29], [6, 1.8, -0.29], [6, 2.2, 0.29], [-6, 2.2, 0.29])
  quad(glass, [-0.29, 2.2, -6], [0.29, 1.8, -6], [0.29, 1.8, 6], [-0.29, 2.2, 6])
  quad(glass, [-8, 0.95, -0.22], [-6, 0.95, -0.22], [-6, 1.17, -0.22], [-8, 1.17, -0.22])
  return beacon
}

function rotors(geometry) {
  const p = geometry.attributes.position
  const first = p.count - 12
  const rest = p.array.slice(first * 3)
  p.setUsage(THREE.DynamicDrawUsage)
  // Bound both blade discs even when the tail blade sweeps vertically.
  geometry.boundingSphere.radius += 1
  return time => {
    const angle = time * 31.4
    const c = cos(angle), s = sin(angle), ct = cos(angle * 4.6), st = sin(angle * 4.6)
    for (let i = 0; i < 12; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2]
      if (i < 8) p.setXYZ(first + i, x * c - z * s, y, z * c + x * s)
      else p.setXYZ(first + i, -7 + (x + 7) * ct - (y - 1.06) * st, 1.06 + (y - 1.06) * ct + (x + 7) * st, z)
    }
    p.clearUpdateRanges()
    p.addUpdateRange(first * 3, rest.length)
    p.needsUpdate = true
  }
}

export function createAirTraffic(scene, riverY) {
  const plane = airframe('Hudson airliner', jet)
  const heli = airframe('Hudson helicopter', helicopter)
  const spin = rotors(heli.mesh.geometry)
  scene.add(plane.mesh, heli.mesh)

  function fly(craft, time, weather, elapsed, speed, depth, height, slope, climb) {
    const { mesh, beacon } = craft
    const x = elapsed * speed
    const { dusk, night, rain, snow, fog, clouds } = weather
    const distance = Math.abs(x) / depth
    const haze = Math.max(fog, rain * 0.45, snow * 0.7)
    // Fade through the peripheral haze before wrapping the route. The two
    // paths occupy separate heights and stay well clear of the waterfront.
    const opacity = (1 - smoothstep(distance, 0.94, 1.55)) * (1 - haze * (craft === plane ? 1 : 0.86))
    mesh.visible = opacity > 0.005
    if (!mesh.visible) return
    mesh.position.set(x, riverY + height + x * climb, -depth + x * slope)
    mesh.rotation.set(craft === plane ? 0.065 : -0.03, (speed < 0 ? PI : 0) - Math.atan(slope),
      Math.sign(speed) * Math.atan(climb), 'YZX')
    mesh.material.opacity = opacity
    const shade = 1 - 0.64 * night - 0.16 * dusk - clouds * 0.14
    mesh.material.color.setRGB(shade, shade - 0.19 * dusk, shade + 0.22 * night - 0.34 * dusk)
    const flash = (time * (craft === plane ? 0.85 : 1.13)) % 1 < 0.13
    if (craft.flash !== flash) {
      craft.flash = flash
      const color = mesh.geometry.attributes.color
      for (let i = beacon; i < beacon + 6; i++) color.setXYZ(i, flash ? 4 : 0.38, flash ? 0.44 : 0.04, 0.03)
      color.clearUpdateRanges()
      color.addUpdateRange(beacon * 3, 18)
      color.needsUpdate = true
    }
  }

  return function update(time, weather) {
    // A climbing jet and a lower, opposing river flight. Absolute seconds
    // keep their speeds and long, quiet intervals independent of frame rate.
    fly(plane, time, weather, (time + 20) % 50 - 25, 76, 610, 298, 0.14, 0.038)
    fly(heli, time, weather, (time + 12) % 66 - 33, -29, 202, 164, -0.13, 0.012)
    if (heli.mesh.visible) spin(time)
  }
}
