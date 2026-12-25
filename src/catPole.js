// Use the same contact points for the upholstery and Loki's paws.
export const poleLanding = { x: 2.72, y: 1.08, z: 1.21 }
export const windowHammock = { x: 2.61, y: 1.39, z: 0.29 }

export function createCatPole({ box, cyl, rod, ball, shadow, block }) {
  const oak = 0xc48650, maple = 0xe5b77a, cream = 0xffe7bf
  const pine = 0x28544e, sage = 0x629487, brass = 0xd79751, bronze = 0x77503d
  const px = 3.065, pz = 1.36
  block(2.95, 1.37, 0.8, 1.3)
  shadow(px, pz, 0.47, 0.47, 0.002, 0.52, 0.09)
  // A compression post with a rubber foot, threaded adjuster and ceiling pad.
  const ring = (c, y, r, h) => cyl(c, px, y, pz, r, h, 1, null, false, 20)
  ring(bronze, 0.01, 0.267, 0.02)
  ring(oak, 0.04, 0.28, 0.044)
  ring(maple, 0.064, 0.274, 0.01)
  ring(0xdab379, 1.346, 0.072, 2.56)
  const collars = []
  function collar(y, radius, height) {
    ring(pine, y, radius, height)
    collars.push({ y, height })
  }
  for (const y of [0.107, 2.605]) {
    collar(y, 0.078, 0.069)
    ring(brass, y, 0.079, 0.009)
  }
  ring(bronze, 2.72, 0.033, 0.176)
  for (let i = 0; i < 10; i++) ring(brass, 2.65 + i * 0.014, 0.034, 0.005)
  ring(pine, 2.798, 0.072, 0.041)
  ring(oak, 2.821, 0.141, 0.035)
  ring(bronze, 2.844, 0.136, 0.012)

  // Cantilevered wood steps wrap around the pole, with a bolstered bed on top.
  function perch({ x, y, z }, radius, bed = false) {
    collar(y - 0.091, 0.081, 0.104)
    ring(brass, y - 0.129, 0.082, 0.008)
    const yaw = Math.atan2(x - px, z - pz)
    const distance = Math.hypot(x - px, z - pz)
    box(oak, (px + x) / 2, y - 0.075, (pz + z) / 2, 0.149, 0.051, distance, 0.009, [0, yaw, 0])
    rod(bronze, [px, y - 0.133, pz], [x, y - 0.08, z], 0.018)
    cyl(oak, x, y - 0.061, z, radius, 0.046, 1.025, null, false, 24)
    cyl(maple, x, y - 0.041, z, radius * 1.025, 0.009, 1, null, false, 24)
    cyl(cream, x, y - 0.018, z, radius * 0.95, 0.036, 0.975, null, false, 24)
    if (!bed) return
    for (let i = 0; i < 20; i++) {
      const a = i * Math.PI / 10
      const h = 0.055 + 0.042 * Math.cos(a)
      box(sage, x + 0.207 * Math.cos(a), y - 0.02 + h / 2, z + 0.207 * Math.sin(a),
        0.055, h + 0.044, 0.084, 0.016, [0, -a, 0])
      box(cream, x + 0.207 * Math.cos(a), y + h, z + 0.207 * Math.sin(a),
        0.053, 0.025, 0.079, 0.011, [0, -a, 0])
    }
  }
  perch({ x: 3.025, y: 0.515, z: 1.75 }, 0.23)
  perch(poleLanding, 0.225)
  perch({ x: 3.025, y: 1.665, z: 1.75 }, 0.23)
  perch({ x: 2.95, y: 2.24, z: 1.1 }, 0.235, true)
  // The post fills the rope bands. Skip turns hidden by hardware,
  // allowing 9 mm above and below the center for each tilted turn.
  for (let i = 0; i < 96; i++) {
    const y = 0.091 + i * 0.0264
    if (collars.some(c => Math.abs(y - c.y) + 0.009 < c.height / 2)) continue
    cyl(i % 3 ? 0xc69863 : 0xb48254, px, y, pz, 0.073, 0.006, 1, [0.05, 0, 0.05], false, 12, true)
  }
  // Hang the toy on the outer rim, clear of jumps to the lower cushion.
  rod(bronze, [3.16, 1.59, 1.86], [3.16, 1.31, 1.86], 0.004)
  ball(0xe06a40, 3.16, 1.271, 1.86, 0.048, 0.053, 0.048)
  cyl(cream, 3.16, 1.307, 1.86, 0.031, 0.015)

  // A separate canvas sling held by four suction cups on one window pane.
  const { x, y, z } = windowHammock
  block(x, 0.273, 0.7, 0.546)
  const front = z + 0.236, back = z - 0.236
  for (const side of [-1, 1]) {
    const sx = x + 0.31 * side
    for (const height of [y + 0.017, y + 0.571]) {
      const axis = [Math.PI / 2, 0, 0]
      cyl(0x9bbfbd, sx, height, 0.008, 0.054, 0.016, 0.93, axis, false, 20)
      cyl(0x689293, sx, height, 0.021, 0.047, 0.019, 0.5, axis, false, 20)
      cyl(pine, sx, height, 0.04, 0.022, 0.039, 1, axis)
      cyl(brass, sx, height, 0.06, 0.011, 0.01, 1, axis)
    }
    rod(pine, [sx, y + 0.017, back], [sx, y + 0.017, front], 0.014)
    rod(0x373344, [sx, y + 0.571, back], [sx, y + 0.017, front], 0.005)
    ball(brass, sx, y + 0.017, front, 0.021, 0.021, 0.021)
  }
  for (const edge of [back, front]) {
    rod(pine, [x - 0.309, y + 0.017, edge], [x + 0.309, y + 0.017, edge], 0.014)
  }
  // Keep the center level under the paws, then curve the canvas up to the rails.
  for (let i = -6; i <= 6; i++) {
    const offset = Math.max(0, Math.abs(i) - 2)
    const rise = 0.0022 * offset ** 2
    const tilt = -Math.sign(i) * offset * 0.108
    box(sage, x, y + rise - 0.023, z + 0.036 * i, 0.6, 0.024, 0.041, 0, [tilt, 0, 0])
    box(cream, x, y + rise - 0.006, z + 0.036 * i, 0.568, 0.012, 0.041, 0, [tilt, 0, 0])
  }
  box(pine, x, y + 0.004, front, 0.594, 0.049, 0.032, 0.012)
  for (let i = -12; i <= 12; i++) box(cream, x + 0.022 * i, y + 0.01, front + 0.016, 0.012, 0.003, 0.002)
  box(oak, x, y, front + 0.018, 0.062, 0.053, 0.007, 0.003)
  ball(bronze, x, y - 0.007, front + 0.023, 0.012, 0.009, 0.003)
  for (const i of [-1, 0, 1]) ball(bronze, x + i * 0.012, y + 0.011 - 0.005 * Math.abs(i), front + 0.023, 0.004, 0.005, 0.003)
}
