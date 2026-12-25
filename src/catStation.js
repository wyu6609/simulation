import * as THREE from 'three'
import { addFountain } from './catFountain.js'
import { layout } from './entryLayout.js'

const sage = 0x83a699, deep = 0x426660, ivory = 0xfffaed, ink = 0x293739
const steel = 0xacbcc1, bright = 0xe8f1ee, mint = 0xa6fff3
const kibble = [0x995533, 0xc48349, 0xb56a38, 0x89472b]
const matX = layout.landingLeft + 0.31, matZ = layout.kitchenBack + 0.88
const feederZ = matZ + 0.233, waterZ = matZ - 0.239
const matTop = 0.012
const face = [0, 0, Math.PI / 2]

// Thin moulded silicone with a rounded raised lip and a small debossed paw.
function mat({ add, cyl, shadow }) {
  function pad(color, w, d, h, y, r) {
    const x = w / 2, z = d / 2
    const outline = new THREE.Shape()
    outline.moveTo(-x + r, -z)
    outline.lineTo(x - r, -z).quadraticCurveTo(x, -z, x, -z + r)
    outline.lineTo(x, z - r).quadraticCurveTo(x, z, x - r, z)
    outline.lineTo(-x + r, z).quadraticCurveTo(-x, z, -x, z - r)
    outline.lineTo(-x, -z + r).quadraticCurveTo(-x, -z, -x + r, -z)
    const pad = new THREE.ExtrudeGeometry(outline, { depth: h, bevelEnabled: false, curveSegments: 6 })
    add(pad, color, matX, y, matZ, 1, 1, 1, [-Math.PI / 2, 0, 0])
  }
  shadow(matX, matZ, 0.5, 1.047, 0.001, 0.46, 0.047)
  pad(deep, 0.544, 1.088, 0.006, 0, 0.078)
  pad(sage, 0.54, 1.084, 0.004, 0.006, 0.076)
  pad(0xb2cabb, 0.511, 1.055, 0.002, 0.01, 0.063)
  for (const [x, z, r] of [[0.196, 0, 0.017], [0.19, -0.012, 0.013], [0.19, 0.012, 0.013],
    [0.175, -0.026, 0.007], [0.163, -0.009, 0.008], [0.163, 0.009, 0.008], [0.175, 0.026, 0.007]]) {
    cyl(0x729789, matX + x, matTop + 0.0004, matZ + z, r, 0.001, 1, null, false, 16)
  }
}

function addFeeder({ box, cyl, ball, add, shadow }, x, z) {
  // Sealed hopper, twist-off lid and two smoked food-level windows.
  const dish = x + 0.233
  shadow(x + 0.117, z, 0.36, 0.197, matTop + 0.001, 0.5, 0.049)
  box(deep, x + 0.112, 0.027, z, 0.449, 0.028, 0.23, 0.014)
  box(ivory, x, 0.201, z, 0.236, 0.345, 0.259, 0.044)
  box(deep, x, 0.367, z, 0.23, 0.021, 0.254, 0.009)
  box(sage, x, 0.383, z, 0.24, 0.023, 0.264, 0.011)
  box(ivory, x, 0.407, z, 0.249, 0.041, 0.271, 0.019)
  box(0xb6c6b9, x, 0.428, z, 0.056, 0.005, 0.105, 0.002)
  box(0x647571, x, 0.431, z, 0.031, 0.003, 0.08)
  for (const side of [-1, 1]) {
    box(ink, x, 0.245, z + side * 0.129, 0.06, 0.17, 0.004)
    box(0xb47c4e, x, 0.214, z + side * 0.132, 0.046, 0.094, 0.003)
    for (let i = 0; i < 5; i++) box(steel, x + 0.017, 0.18 + i * 0.031, z + side * 0.134, 0.012, 0.002, 0.001)
  }
  // Recessed clock display and portion controls.
  box(ink, x + 0.118, 0.279, z, 0.009, 0.075, 0.139, 0.004)
  for (const side of [-1, 1]) {
    cyl(deep, x + 0.118, 0.213, z + side * 0.029, 0.011, 0.004, 1, face, false, 16)
    box(bright, x + 0.121, 0.213, z + side * 0.029, 0.002, 0.002, 0.011)
    cyl(mint, x + 0.123, 0.28 + side * 0.006, z, 0.002, 0.001, 1, face, true)
  }
  box(bright, x + 0.121, 0.213, z - 0.029, 0.002, 0.012, 0.002)
  for (const [i, segments] of ['abcdef', 'abc', 'abcdg', 'abcdef'].entries()) {
    const center = z + [0.042, 0.017, -0.017, -0.042][i]
    for (const s of segments) {
      const vertical = 'bcef'.includes(s)
      const dy = 'abcdefg'.indexOf(s)
      const dz = 'bc'.includes(s) ? -0.008 : 'ef'.includes(s) ? 0.008 : 0
      box(mint, x + 0.123, 0.28 + [2, 1, -1, -2, -1, 1, 0][dy] * 0.009, center + dz,
        0.002, vertical ? 0.015 : 0.003, vertical ? 0.003 : 0.015, 0, null, true)
    }
  }

  // Stainless insert seats in a low sage foot directly under the chute.
  box(ink, x + 0.119, 0.149, z, 0.012, 0.062, 0.094)
  box(steel, x + 0.148, 0.13, z, 0.061, 0.006, 0.083, 0, [0, 0, -0.31])
  for (const side of [-1, 1]) box(sage, x + 0.15, 0.139, z + side * 0.042, 0.062, 0.022, 0.006, 0, [0, 0, -0.31])
  cyl(sage, dish, 0.061, z, 0.09, 0.044, 1.12, null, false, 32)
  const lip = [[0.092, 0.073], [0.102, 0.085], [0.104, 0.091], [0.102, 0.094], [0.094, 0.094], [0.083, 0.074]]
  add(new THREE.LatheGeometry(lip.map(p => new THREE.Vector2(...p)), 32), steel, dish, 0, z, 1, 1, 1)
  cyl(0x76412c, dish, 0.079, z, 0.086, 0.005, 1, null, false, 28)
  for (let i = 0; i < 68; i++) {
    const r = Math.sqrt(i) * 0.0097, angle = 2.4 * i
    ball(kibble[i % 4], dish + Math.sin(angle) * r, 0.099 - 0.2 * r, z + Math.cos(angle) * r,
      0.011, 0.008, 0.01, null, true)
  }
}

export function addCatStation(draw, block) {
  mat(draw)
  addFeeder(draw, matX - 0.103, feederZ)
  addFountain(draw, matX, waterZ, matTop)
  block(matX, matZ, 0.51, 1.01)
}

// One instanced draw carries both the glints on the stream and a short
// burst of pellets. Only animate in the hall, with no timer or backlog.
export function createStationFlow(scene) {
  const station = scene.getObjectByName('Cat feeding station')
  const drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial(), 8)
  drops.name = 'Fountain and automatic feeder'
  drops.boundingSphere = new THREE.Sphere(new THREE.Vector3(matX, 0.17, matZ), 0.42)
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < 8; i++) drops.setColorAt(i, new THREE.Color(i < 3 ? 0xd4ffff : kibble[i % 4]))
  station.add(drops)
  const m = new THREE.Matrix4()
  return function update(time, eye) {
    drops.visible = eye.z > layout.kitchenBack - 0.5 && eye.x < layout.landingRight
    if (!drops.visible || !station.visible) return
    for (let i = 0; i < 3; i++) {
      const t = (time * 2.4 + i / 3) % 1
      drops.setMatrixAt(i, m.makeScale(0.0066, 0.008, 0.0066)
        .setPosition(matX + 0.022, matTop + 0.216 - t * 0.062, waterZ))
    }
    let count = 3
    for (let i = 0; i < 5; i++) {
      const t = ((time % 18) - i * 0.16) / 0.19
      if (t < 0 || t > 1) continue
      drops.setMatrixAt(count++, m.makeScale(0.009, 0.007, 0.008)
        .setPosition(matX + 0.019 + 0.094 * t, 0.153 - 0.055 * t * t, feederZ + 0.012 * Math.sin(i)))
    }
    drops.count = count
    drops.instanceMatrix.needsUpdate = true
  }
}
