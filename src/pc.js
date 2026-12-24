import * as THREE from 'three'
import { texture } from './displays.js'

// All six rotors share one circular texture. Rotating the UVs keeps both
// the curved blades and their RGB highlights moving in a single draw call.
function fanBank(b, pc) {
  const map = texture(256, 256, (ctx) => {
    ctx.translate(128, 128)
    const disk = (r, color) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()
    }
    const ring = ctx.createConicGradient?.(0, 0, 0) ?? ctx.createLinearGradient(-128, 0, 128, 0)
    for (const [i, color] of ['#70fff3', '#63baff', '#8e6cff', '#ff73e4', '#ffa27e', '#70fff3'].entries())
      ring.addColorStop(i / 5, color)
    disk(128, '#191729')
    disk(121, ring)
    disk(101, '#181633')
    for (let i = 0; i < 9; i++) {
      ctx.rotate((Math.PI * 2) / 9)
      const blade = ctx.createLinearGradient(24, 0, 101, 0)
      blade.addColorStop(0, '#b5fbff')
      blade.addColorStop(0.48, '#7064da')
      blade.addColorStop(1, '#454185')
      ctx.fillStyle = blade
      ctx.beginPath()
      ctx.moveTo(23, -8)
      ctx.quadraticCurveTo(57, -49, 96, -31)
      ctx.arc(0, 0, 101, -0.31, 0.27)
      ctx.quadraticCurveTo(67, 3, 26, 9)
      ctx.fill()
    }
    disk(33, ring)
    disk(29, '#282840')
    disk(10, '#cbfffb')
  })
  map.center.set(0.5, 0.5)
  const fans = new THREE.InstancedMesh(new THREE.CircleGeometry(0.059, 32), new THREE.MeshBasicMaterial({ map }), 6)
  const mount = new THREE.Object3D()
  b.box(pc, 0.125, 0.28, 0.053, 0.115, 0.384, 0.03, 0x202338)
  b.box(pc, 0.186, 0.28, 0, 0.003, 0.384, 0.126, 0x202338)
  for (let i = 0; i < 6; i++) {
    const side = i < 3
    const y = 0.161 + (i % 3) * 0.121
    mount.position.set(side ? 0.125 : 0.207, y, side ? 0.086 : 0)
    mount.rotation.set(0, side ? 0 : Math.PI / 2, i * 1.26)
    mount.updateMatrix()
    fans.setMatrixAt(i, mount.matrix)
    if (side) b.box(pc, 0.125, y, 0.076, 0.12, 0.12, 0.019, 0x171729)
    else b.box(pc, 0.197, y, 0, 0.019, 0.12, 0.12, 0x171729)
  }
  fans.name = 'PC fans'
  pc.add(fans)
  const reduced = document.getElementById('reduce')
  return (time) => {
    if (!reduced.checked) map.rotation = time * 1.24
  }
}

// Local +Z is the glass side and +X is the intake. Facing the intake
// into the room puts the glass on the left, toward the chair.
export function addGamingPC(b) {
  // The rear panel sits 8.5 cm in front of the window sill for the plugs.
  const pc = b.group(0.646, 0, 0.44, -Math.PI / 2)
  const black = 0x141422,
    steel = 0x36384d,
    blue = 0x70eaff,
    pink = 0xf892f2
  const panel = (x, y, z, w, h, d, c = black) => b.box(pc, x, y, z, w, h, d, c)
  const strip = (x, y, z, w, h, d, c) => b.box(pc, x, y, z, w, h, d, c, 0, true)
  const light = texture(128, 128, (ctx) => {
    const halo = ctx.createRadialGradient(64, 64, 17, 64, 64, 63)
    halo.addColorStop(0, '#110c28e0')
    halo.addColorStop(0.44, '#362359bb')
    halo.addColorStop(0.68, '#7b4ff34a')
    halo.addColorStop(1, '#6137d800')
    ctx.fillStyle = halo
    ctx.fillRect(0, 0, 128, 128)
  })
  b.label(pc, 0, 0.002, 0, 0.88, 0.62, light).rotation.x = -Math.PI / 2
  for (const x of [-0.173, 0.173]) panel(x, 0.011, 0, 0.061, 0.022, 0.248)
  panel(0, 0.055, 0, 0.45, 0.067, 0.29)
  panel(0, 0.48, 0, 0.45, 0.02, 0.29)
  panel(-0.219, 0.28, 0, 0.012, 0.39, 0.29)
  panel(0, 0.28, -0.138, 0.436, 0.39, 0.014)
  for (let i = 0; i < 21; i++) panel(-0.18 + i * 0.018, 0.491, 0, 0.007, 0.002, 0.21, steel)
  for (let i = 0; i < 8; i++) panel(-0.161 + i * 0.014, 0.054, 0.146, 0.006, 0.029, 0.002, steel)
  strip(-0.009, 0.083, 0.146, 0.41, 0.004, 0.002, 0x957aff)
  strip(0.226, 0.083, 0, 0.002, 0.004, 0.266, blue)
  strip(0.16, 0.055, 0.146, 0.035, 0.006, 0.002, blue)

  // Motherboard, liquid cooler, light bars and a full-length graphics card.
  panel(-0.083, 0.288, -0.092, 0.25, 0.326, 0.02, steel)
  panel(-0.077, 0.457, 0.016, 0.265, 0.026, 0.17, steel)
  for (const x of [-0.183, -0.167, -0.151]) panel(x, 0.348, -0.041, 0.011, 0.143, 0.087)
  for (const x of [-0.011, 0.013]) {
    panel(x, 0.336, -0.031, 0.016, 0.145, 0.11)
    strip(x, 0.336, 0.025, 0.009, 0.127, 0.006, x < 0 ? pink : blue)
  }
  for (const [r, z, c] of [
    [0.055, -0.023, black],
    [0.049, 0.039, blue],
    [0.04, 0.042, black],
    [0.023, 0.046, pink],
  ]) {
    b.cyl(pc, -0.087, 0.338, z, r, r, z < 0 ? 0.12 : 0.004, c, 24, c !== black).rotation.x = Math.PI / 2
  }
  for (const z of [0.005, 0.028])
    b.pipe(
      pc, black, 0.008,
      [-0.087, 0.372, z],
      [-0.057, 0.402, z + 0.048],
      [-0.038, 0.417, z + 0.035],
      [-0.038, 0.45, z],
    )
  panel(-0.076, 0.2, 0.004, 0.274, 0.068, 0.17, steel)
  panel(-0.076, 0.202, 0.092, 0.275, 0.049, 0.009)
  for (let i = 0; i < 10; i++) panel(-0.19 + i * 0.01, 0.199, 0.097, 0.004, 0.026, 0.003, steel)
  strip(-0.073, 0.222, 0.098, 0.246, 0.004, 0.003, blue)
  for (let i = 0; i < 3; i++) strip(0.013 + i * 0.017, 0.198, 0.098, 0.009, 0.021, 0.002, pink).rotation.z = -0.48
  for (const x of [-0.072, -0.06, -0.048])
    b.pipe(pc, black, 0.005, [x, 0.19, 0.092], [x, 0.177, 0.118], [x, 0.133, 0.102], [x, 0.08, 0.042])

  // Smoky tempered glass with a pair of soft window reflections.
  const glass = texture(256, 256, (ctx) => {
    ctx.fillStyle = '#5678ad2e'
    ctx.fillRect(0, 0, 256, 256)
    ctx.transform(1, 0, -0.54, 1, 0, 0)
    ctx.fillStyle = '#e0f9ff1f'
    ctx.fillRect(116, 0, 46, 256)
    ctx.fillRect(174, 0, 9, 256)
  })
  b.label(pc, 0, 0.28, 0.144, 0.445, 0.382, glass)
  b.label(pc, 0.224, 0.28, 0, 0.288, 0.382, glass).rotation.y = Math.PI / 2
  panel(0.222, 0.28, 0.142, 0.006, 0.382, 0.006, steel)
  for (const x of [-0.216, 0.216])
    for (const y of [0.098, 0.462])
      b.cyl(pc, x, y, 0.146, 0.005, 0.005, 0.005, steel, 8).rotation.x = Math.PI / 2

  // Terminate the two monitor leads at the actual GPU plugs, even when the
  // tower moves. Return the strain reliefs in the desk's coordinate system.
  panel(-0.226, 0.2, 0.004, 0.003, 0.051, 0.169, steel)
  const displayPorts = [-0.052, -0.021].map((z) => {
    panel(-0.238, 0.2, z, 0.024, 0.014, 0.021)
    panel(-0.249, 0.2, z, 0.004, 0.015, 0.022, 0x58596a)
    panel(-0.255, 0.2, z, 0.01, 0.011, 0.013)
    return pc.localToWorld(new THREE.Vector3(-0.259, 0.2, z))
  })
  // Separate mains lead to the power strip under the rear edge.
  panel(-0.239, 0.062, -0.102, 0.03, 0.025, 0.031)
  panel(-0.19, 0.67, -0.121, 0.078, 0.044, 0.131)
  panel(-0.19, 0.64, -0.102, 0.028, 0.028, 0.032, steel)
  b.pipe(
    pc, black, 0.005,
    [-0.252, 0.062, -0.102],
    [-0.279, 0.073, -0.102],
    [-0.286, 0.13, -0.102],
    [-0.286, 0.49, -0.102],
    [-0.274, 0.548, -0.102],
    [-0.196, 0.595, -0.102],
    [-0.19, 0.63, -0.102],
  )
  return { displayPorts, updateFans: fanBank(b, pc) }
}
