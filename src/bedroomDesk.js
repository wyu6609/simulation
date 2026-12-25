import { Box3, MathUtils, PlaneGeometry, Vector3 } from 'three'
import { bedroomDesk } from './bedroomLayout.js'

const white = 0xf9faf7, pearl = 0xe2e5e4, silver = 0xb7bfc1, ink = 0x323a40
const { x, z, w, d } = bedroomDesk
const top = 1.1, front = z + d / 2 - 0.01

// A sunset over the lake. Each horizontal run is one quad in the existing
// light batch, so the screen stays luminous with both bedside lamps off.
function wallpaper(add, glow, x, y, z) {
  const plane = new PlaneGeometry()
  const sky = [0xe78d75, 0xf39e79, 0xffb57f, 0xffca8b, 0xffd997]
  const sun = 0xfff4ca, pine = 0x233f40
  function pixel(i, j) {
    const edge = Math.min(i, 95 - i)
    if (j >= 45 + edge * 0.43 + Math.sin(i * 0.46)) return pine
    if (j >= 34) {
      const reflection = i - 62 + 4 * Math.sin(j * 7)
      if (Math.abs(reflection) < 15 - (j - 34) * 0.56 && j % 3 !== 0)
        return j % 3 === 1 ? sun : 0xfabe7a
      return j < 37 || j === 40 ? 0xefae77 : j < 44 ? 0xc8b47e : 0x83a598
    }
    if (j > 25 + edge * 0.24 - Math.sin(i * 0.19) * 2) return 0x40685a
    if (j > 24 + Math.cos(i * 0.11) * 4 + Math.sin(i * 0.32)) return 0x839276
    if (j > 20 + Math.sin(i * 0.16) * 4 - Math.abs(i - 59) * 0.07) return 0xc88560
    if ((i - 62) ** 2 + (j - 15) ** 2 < 81) return sun
    if ((j === 10 && i > 9 && i < 35) || (j === 9 && i > 15 && i < 26) ||
      (j === 6 && i > 75 && i < 88)) return 0xffd79f
    return sky[Math.min(4, Math.floor(j / 5))]
  }
  const unit = 0.0075
  for (let j = 0; j < 54; j++) {
    for (let start = 0; start < 96;) {
      const color = pixel(start, j)
      let end = start + 1
      while (end < 96 && pixel(end, j) === color) end++
      add(plane, color, x + ((start + end) / 2 - 48) * unit, y + (26.5 - j) * unit, z,
        (end - start) * unit + 0.0001, unit + 0.0001, 1, null, glow)
      start = end
    }
  }
}

export function createBedroomDeskBase({ box, cyl, shadow, block }) {
  block(x, z, w, d)
  shadow(x, z, w - 0.2, d - 0.14, 0.002, 0.15, 0.21)
  for (const side of [-1, 1]) {
    const leg = x + side * (w / 2 - 0.14)
    shadow(leg, z, 0.08, d - 0.13, 0.003, 0.47, 0.055)
    for (const end of [-1, 1]) cyl(ink, leg, 0.009, z + end * 0.265, 0.031, 0.018)
    box(white, leg, 0.039, z, 0.099, 0.044, d - 0.09, 0.015)
    box(white, leg, 0.345, z, 0.087, 0.574, 0.097, 0.006)
    box(silver, leg, 0.636, z, 0.086, 0.008, 0.096)
  }
}

// Everything above the fixed sleeves moves on a single vertical carriage.
export function createDesktop(draw, plant) {
  const { box, ball, cyl, rod, shadow, add, glow } = draw
  box(white, x, top - 0.018, z, w, 0.036, d, 0.012)
  box(pearl, x, top - 0.079, z, w - 0.26, 0.075, 0.1, 0.006)
  for (const side of [-1, 1]) {
    const leg = x + side * (w / 2 - 0.14)
    box(pearl, leg, 0.823, z, 0.074, 0.438, 0.084, 0.005)
    box(white, leg, top - 0.049, z, 0.109, 0.026, d - 0.21, 0.005)
  }
  // Inset height pad with a pair of rocker arrows and memory buttons.
  const pad = x + 0.6
  box(pearl, pad, top - 0.057, front - 0.023, 0.173, 0.046, 0.052, 0.009)
  box(ink, pad, top - 0.057, front + 0.004, 0.155, 0.032, 0.004)
  for (const side of [-1, 1]) {
    const cx = pad - 0.045 + side * 0.015
    for (const end of [-1, 1])
      box(white, cx + end * 0.004, top - 0.057, front + 0.007, 0.011, 0.003, 0.002, 0, [0, 0, side * end * 0.74])
    cyl(silver, pad + 0.049 + side * 0.014, top - 0.057, front + 0.007, 0.007, 0.004, 1, [Math.PI / 2, 0, 0])
  }
  box(0x82cfb7, pad + 0.002, top - 0.057, front + 0.006, 0.03, 0.005, 0.002, 0, null, true)

  // White 32-inch display on a brushed metal pedestal.
  const screen = z - 0.179
  shadow(x, screen, 0.21, 0.173, top + 0.001, 0.29, 0.023)
  box(silver, x, top + 0.006, screen, 0.231, 0.012, 0.193, 0.006)
  box(pearl, x, top + 0.173, screen - 0.052, 0.104, 0.327, 0.021, 0.006)
  box(silver, x, top + 0.375, screen - 0.032, 0.166, 0.134, 0.041, 0.012)
  box(white, x, top + 0.375, screen, 0.75, 0.435, 0.032, 0.012)
  box(ink, x, top + 0.375, screen + 0.017, 0.729, 0.414, 0.003)
  wallpaper(add, glow, x, top + 0.375, screen + 0.02)

  // Compact desktop with front ports, a status light and a tucked display lead.
  const pc = x + 0.57
  shadow(pc, screen, 0.14, 0.14, top + 0.001, 0.32, 0.02)
  cyl(ink, pc, top + 0.005, screen, 0.069, 0.01)
  box(pearl, pc, top + 0.036, screen, 0.153, 0.054, 0.153, 0.013)
  for (const dx of [-0.043, -0.023]) box(ink, pc + dx, top + 0.036, screen + 0.077, 0.01, 0.004, 0.002)
  box(0xb8ffe4, pc + 0.048, top + 0.036, screen + 0.077, 0.004, 0.004, 0.002, 0, null, true)
  rod(silver, [pc, top + 0.025, screen - 0.075], [pc, top + 0.005, screen - 0.117], 0.004)
  rod(silver, [pc, top + 0.005, screen - 0.117], [x, top + 0.005, screen - 0.117], 0.004)
  rod(silver, [x, top + 0.005, screen - 0.117], [x, top + 0.38, screen - 0.05], 0.004)
  plant(x - 0.592, top, screen + 0.016, 0.57, 0xc87c59, draw)

  // Felt desk mat and compact keyboard with staggered rows.
  const keys = x - 0.044, row = z + 0.15
  box(0x83968c, x, top + 0.002, row, 0.78, 0.004, 0.327, 0.002)
  shadow(keys, row, 0.313, 0.108, top + 0.005, 0.3, 0.017)
  box(silver, keys, top + 0.011, row, 0.328, 0.014, 0.118, 0.006)
  for (let j = 0; j < 5; j++) {
    const widths = j === 4 ? [1.5, 1.5, 1.5, 6, 1.5, 1.5, 1.5] :
      [1 + j * 0.25, ...Array(12).fill(1), 2 - j * 0.25]
    let left = keys - 0.1575
    for (const width of widths) {
      const size = width * 0.021
      box(j === 0 && left < keys - 0.15 ? 0xe19871 : white, left + size / 2, top + 0.022,
        row + (j - 2) * 0.021, size - 0.002, 0.008, 0.019)
      left += size
    }
  }
  shadow(x + 0.239, row, 0.05, 0.092, top + 0.005, 0.28, 0.015)
  ball(white, x + 0.239, top + 0.012, row, 0.036, 0.024, 0.058)
  ball(silver, x + 0.239, top + 0.034, row - 0.021, 0.004, 0.006, 0.011)
}

// Operate the lift from the aisle, by facing the workstation or tapping
// the desktop and its controls. The footprint never changes with height.
export function createDeskLift(desktop, refreshShadow) {
  const lower = { id: 'lift', label: 'Lower desk' }
  const raise = { id: 'lift', label: 'Raise desk' }
  const panel = new Box3(new Vector3(x - w / 2, 0, z - d / 2), new Vector3(x + w / 2, 0, front + 0.04))
  let lowered = false, progress = 0
  function nearby(player, ray) {
    const dx = player.x - x, dz = player.z - z
    if (Math.abs(dx) > w / 2 + 0.12 || dz < d / 2 || dz > 1.53) return null
    if (ray) {
      panel.min.y = top + desktop.position.y - 0.115
      panel.max.y = top + desktop.position.y + 0.035
      if (!ray.intersectsBox(panel)) return null
    } else {
      const forward = Math.cos(player.yaw)
      if (forward < 0.58 || player.pitch > 0.34 ||
          Math.abs(dx - dz * Math.sin(player.yaw) / forward) > w / 2) return null
    }
    return lowered ? raise : lower
  }
  function update(dt, instant) {
    if (progress === Number(lowered)) return
    progress = instant ? Number(lowered) : MathUtils.clamp(progress + (lowered ? dt : -dt) / 1.2, 0, 1)
    desktop.position.y = -0.36 * MathUtils.smoothstep(progress, 0, 1)
    desktop.updateMatrixWorld()
    // The sun uses a cached shadow map. Only rebake when the lift stops.
    if (progress === Number(lowered)) refreshShadow()
  }
  return { nearby, update, toggle() { lowered = !lowered } }
}
