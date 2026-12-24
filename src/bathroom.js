// The foyer looks along +X at the vanity. The tub occupies the full rear wall.
// Use the apartment's existing batches, including for glass and mirror highlights.
export function createBathroom({ box, ball, cyl, rod, quad, shadow, glowing, plant, block }) {
  const porcelain = 0xfffdf2,
    rim = 0xe9e5de,
    stone = 0xd4d2cc,
    brass = 0xd5a364,
    bronze = 0x855532,
    ink = 0x313348,
    teal = 0x27635f,
    mist = 0x98c6b7,
    peach = 0xe48c6a
  const alongX = [0, 0, Math.PI / 2]
  const floor = 0.014

  // Limestone floor, porcelain field tile and a glazed green shower wall.
  box(0x98928d, 5.785, 0.004, 6.11, 2.33, 0.008, 2.98)
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 5; j++) {
      const color = [0xe3dacb, 0xe7dfd6, 0xddd6d0][(i * 7 + j * 5 + i * j) % 3]
      box(color, 4.62 + (i + 0.5) * 0.5825, 0.011, 4.62 + (j + 0.5) * 0.596, 0.578, 0.006, 0.591)
    }
  box(0xbcb8b4, 6.94, 1.415, 6.11, 0.019, 2.83, 2.98)
  box(0xacc8ba, 5.785, 1.415, 7.59, 2.33, 2.83, 0.019)
  for (let j = 0; j < 9; j++) {
    const y = 0.16 + j * 0.314
    for (let i = 0; i < 5; i++)
      box((i + j) % 3 ? 0xfffaf0 : 0xf7f3ec, 6.924, y, 4.918 + i * 0.596, 0.018, 0.309, 0.591)
    if (!j) continue
    for (let i = 0; i < 18; i++) {
      const color = [0x52827e, 0x608f85, 0x548886, 0x4a7975][(i * 5 + j * 3 + ((i * j) % 7)) % 4]
      box(color, 4.62 + ((i + 0.5) * 2.33) / 18, y, 7.574, 0.125, 0.309, 0.018)
    }
  }
  cyl(brass, 5.57, 2.832, 6.18, 0.16, 0.031)
  cyl(0xfff3d1, 5.57, 2.811, 6.18, 0.142, 0.02, 1, null, true, 24)

  // Floating fluted oak vanity with a recessed basin and a lit toe space.
  block(6.64, 5.35, 0.62, 1.27)
  shadow(6.6, 5.35, 0.42, 1.08, floor + 0.001, 0.41, 0.12)
  box(0x71412c, 6.644, 0.51, 5.35, 0.54, 0.62, 1.24, 0.015)
  for (const y of [0.352, 0.66]) {
    box(0xaf6b43, 6.368, y, 5.35, 0.035, 0.294, 1.225)
    for (let n = 0; n < 30; n++) box(0xd0915b, 6.349, y, 4.77 + n * 0.04, 0.012, 0.277, 0.027)
    box(ink, 6.324, y + 0.068, 5.35, 0.044, 0.019, 0.295)
    box(brass, 6.303, y + 0.071, 5.35, 0.009, 0.016, 0.298)
  }
  glowing(6.403, 0.201, 5.35, 0.022, 0.014, 1.176)
  quad(0xffc168, [6.52, 0.017, 4.78], [6.52, 0.017, 5.92], [6.02, 0.017, 6], [6.02, 0.017, 4.7], 0.46, 0.46, 0, 0)
  for (const z of [4.89, 5.81]) box(porcelain, 6.625, 0.857, z, 0.59, 0.078, 0.35, 0.009)
  box(porcelain, 6.37, 0.857, 5.35, 0.08, 0.078, 0.57, 0.006)
  box(porcelain, 6.835, 0.857, 5.35, 0.17, 0.078, 0.57, 0.006)
  box(stone, 6.58, 0.819, 5.35, 0.346, 0.01, 0.576)
  cyl(ink, 6.616, 0.826, 5.35, 0.033, 0.005)
  cyl(brass, 6.616, 0.83, 5.35, 0.027, 0.005)
  cyl(brass, 6.818, 0.994, 5.35, 0.024, 0.201)
  box(brass, 6.739, 1.087, 5.35, 0.198, 0.032, 0.052, 0.006)
  cyl(bronze, 6.663, 1.065, 5.35, 0.018, 0.016)
  box(brass, 6.786, 1.129, 5.35, 0.102, 0.014, 0.034, 0, [0, 0, -0.19])
  plant(6.72, 0.896, 4.89, 0.57, teal)
  function bottle(x, y, z, color, h) {
    cyl(color, x, y + h / 2, z, 0.038, h)
    cyl(porcelain, x, y + h * 0.52, z, 0.039, h * 0.38)
    cyl(ink, x, y + h + 0.012, z, 0.022, 0.025)
  }
  bottle(6.698, 0.896, 5.764, 0x9d4b24, 0.14)
  cyl(brass, 6.698, 1.075, 5.764, 0.008, 0.039)
  box(brass, 6.67, 1.092, 5.764, 0.078, 0.011, 0.018)
  cyl(mist, 6.704, 0.96, 5.876, 0.041, 0.135, 1.1)
  for (const side of [-1, 1]) {
    rod(side < 0 ? peach : teal, [6.704, 0.983, 5.876], [6.704, 1.128, 5.876 + side * 0.051], 0.007)
    box(porcelain, 6.699, 1.121, 5.876 + side * 0.049, 0.021, 0.036, 0.011, 0, [side * 0.34, 0, 0])
  }

  // Backlit brass mirror. Graphic reflections avoid another render pass.
  const mirrorY = 1.635
  cyl(0xffe7b2, 6.902, mirrorY, 5.35, 0.492, 0.021, 1, alongX, true, 40)
  cyl(brass, 6.878, mirrorY, 5.35, 0.472, 0.038, 1, alongX, false, 40)
  cyl(0x95b9c9, 6.855, mirrorY, 5.35, 0.455, 0.014, 1, alongX, false, 40)
  const glass = (dy, dz) => [6.846, mirrorY + dy, 5.35 + dz]
  quad(
    0xfff7e2,
    glass(0.448, 0),
    glass(0.31, -0.325),
    glass(-0.412, 0.167),
    glass(-0.286, 0.341),
    0.54,
    0.3,
    0.04,
    0.13,
  )
  quad(
    0xdafaff,
    glass(0.43, 0.104),
    glass(0.41, 0.17),
    glass(-0.13, 0.427),
    glass(-0.175, 0.402),
    0.39,
    0.34,
    0.13,
    0.15,
  )
  for (const z of [4.79, 5.91]) {
    cyl(bronze, 6.888, 1.65, z, 0.055, 0.054, 1, alongX)
    cyl(brass, 6.836, 1.65, z, 0.031, 0.334)
    cyl(0xfff4d3, 6.836, 1.65, z, 0.032, 0.293, 1, null, true)
  }

  // Soft-close toilet and paper holder alongside the cabinet.
  block(6.565, 6.35, 0.77, 0.48)
  shadow(6.628, 6.35, 0.382, 0.272, 0.016, 0.54, 0.127)
  box(rim, 6.641, 0.171, 6.35, 0.43, 0.318, 0.276, 0.064)
  ball(porcelain, 6.503, 0.315, 6.35, 0.29, 0.159, 0.195)
  box(porcelain, 6.814, 0.572, 6.35, 0.181, 0.484, 0.415, 0.029)
  box(rim, 6.814, 0.819, 6.35, 0.197, 0.041, 0.431, 0.012)
  cyl(brass, 6.803, 0.844, 6.35, 0.031, 0.013)
  ball(stone, 6.459, 0.43, 6.35, 0.263, 0.047, 0.202)
  ball(porcelain, 6.454, 0.461, 6.35, 0.266, 0.044, 0.206)
  rod(brass, [6.468, 0.667, 5.966], [6.468, 0.667, 6.054], 0.011)
  cyl(porcelain, 6.549, 0.667, 6.054, 0.057, 0.125, 1, alongX)
  cyl(bronze, 6.549, 0.667, 6.054, 0.015, 0.17, 1, alongX)

  // Deep soaking tub with a half-height zone of clear shower glass.
  block(5.785, 7.19, 2.33, 0.82)
  shadow(5.785, 6.9, 2.06, 0.23, 0.016, 0.45, 0.13)
  box(porcelain, 5.78, 0.267, 6.831, 2.297, 0.514, 0.101, 0.019)
  box(porcelain, 5.78, 0.267, 7.509, 2.297, 0.514, 0.123, 0.014)
  box(porcelain, 4.846, 0.267, 7.164, 0.418, 0.514, 0.577, 0.01)
  box(porcelain, 6.846, 0.267, 7.164, 0.149, 0.514, 0.577, 0.01)
  box(rim, 5.91, 0.123, 7.164, 1.748, 0.125, 0.603, 0.042)
  cyl(bronze, 6.596, 0.188, 7.17, 0.04, 0.005)
  for (const y of [0.63, 1.027, 2.214]) cyl(brass, 6.889, y, 7.17, 0.062, 0.057, 1, alongX)
  rod(brass, [6.888, 0.63, 7.17], [6.663, 0.63, 7.17], 0.025)
  cyl(brass, 6.668, 0.604, 7.17, 0.024, 0.054)
  cyl(ink, 6.849, 1.027, 7.17, 0.034, 0.047, 1, alongX)
  box(brass, 6.815, 1.027, 7.21, 0.023, 0.027, 0.13)
  rod(brass, [6.875, 2.214, 7.17], [6.496, 2.214, 7.17], 0.014)
  cyl(brass, 6.496, 2.159, 7.17, 0.016, 0.12)
  cyl(brass, 6.496, 2.1, 7.17, 0.134, 0.027, 1, null, false, 20)
  cyl(ink, 6.496, 2.083, 7.17, 0.122, 0.009, 1, null, false, 20)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    cyl(stone, 6.496 + 0.093 * Math.cos(a), 2.078, 7.17 + 0.093 * Math.sin(a), 0.005, 0.005)
  }
  for (const y of [0.535, 2.139]) box(brass, 6.479, y, 6.827, 0.872, 0.022, 0.027)
  for (const x of [6.047, 6.904]) box(brass, x, 1.337, 6.827, 0.019, 1.607, 0.027)
  const pane = (x, y) => [x, y, 6.827]
  quad(0x94dedc, pane(6.05, 0.54), pane(6.9, 0.54), pane(6.9, 2.13), pane(6.05, 2.13), 0.26, 0.17, 0.09, 0.14)
  quad(0xe8ffff, pane(6.06, 0.87), pane(6.06, 1.06), pane(6.78, 2.13), pane(6.9, 2.13), 0.03, 0.06, 0.22, 0.16)
  box(brass, 5.644, 1.205, 7.479, 0.696, 0.028, 0.165)
  for (const [n, color] of [teal, peach, porcelain].entries())
    bottle(5.48 + n * 0.133, 1.219, 7.47, color, 0.21 - n * 0.033)
  for (let i = 0; i < 3; i++)
    box([mist, rim, porcelain][i], 4.84, 0.562 + i * 0.074, 7.316, 0.315, 0.075, 0.359, 0.023)
  // Rubber duck on the ledge.
  ball(0xffbd25, 4.917, 0.579, 6.955, 0.076, 0.053, 0.053)
  ball(0xffca2f, 4.959, 0.631, 6.955, 0.046, 0.047, 0.046)
  ball(0xfb721f, 5.004, 0.621, 6.955, 0.027, 0.012, 0.032)
  for (const z of [6.915, 6.995]) ball(ink, 4.975, 0.64, z, 0.007, 0.007, 0.007, null, true)

  // Stripe towels and a woven bath mat.
  for (const x of [5.014, 5.939]) rod(brass, [x, 1.401, 4.62], [x, 1.401, 4.726], 0.016)
  rod(brass, [5.014, 1.401, 4.726], [5.939, 1.401, 4.726], 0.012)
  for (const [x, color] of [
    [5.27, teal],
    [5.68, mist],
  ]) {
    box(color, x, 1.049, 4.737, 0.363, 0.743, 0.062, 0.018)
    for (const y of [0.738, 0.766, 1.334]) box(rim, x, y, 4.769, 0.36, 0.012, 0.004)
  }
  shadow(5.62, 6.262, 1.157, 0.562, 0.015, 0.28, 0.061)
  box(teal, 5.62, 0.024, 6.262, 1.18, 0.02, 0.589, 0.009)
  box(mist, 5.62, 0.035, 6.262, 1.107, 0.004, 0.515)
  box(teal, 5.62, 0.039, 6.262, 1.067, 0.005, 0.475)
  for (let i = -2; i <= 2; i++)
    box(i % 2 ? mist : peach, 5.62 + i * 0.194, 0.043, 6.262, 0.112, 0.004, 0.112, 0, [0, Math.PI / 4, 0])
}
