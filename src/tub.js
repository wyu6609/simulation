const chrome = 0xadb5bd, edge = 0xe6ecf1, steel = 0x66707d
const enamel = 0xfffdf6, alongX = [0, 0, Math.PI / 2]

// Separate tracks keep the overlapping glass and the moving stile apart.
function panel(box, quad, left, right, z) {
  for (const x of [left, right]) {
    box(steel, x, 1.34, z, 0.015, 1.59, 0.02)
    box(edge, x - 0.002, 1.34, z + 0.011, 0.008, 1.59, 0.003)
  }
  const p = (x, y) => [x, y, z]
  quad(0x91cbd2, p(left, 0.55), p(right, 0.55), p(right, 2.13), p(left, 2.13), 0.2, 0.12, 0.065, 0.13)
  // The highlights travel with the pane. Keep the tile band visible through it.
  for (const [offset, width] of [[0.03, 0.16], [0.23, 0.036]]) {
    const x = left + offset
    quad(0xf5ffff, p(x, 0.56), p(x + width, 0.56), p(x + width + 0.71, 2.12), p(x + 0.71, 2.12),
      0.015, 0.035, 0.18, 0.105)
  }
}

// Closed coordinates. Translate the entire pane along +X to open the bath.
export function slidingPane({ box, rod, quad }) {
  panel(box, quad, 4.66, 5.813, 5.137)
  for (const y of [1.09, 1.43]) {
    rod(steel, [4.765, y, 5.129], [4.765, y, 5.152], 0.024)
    rod(chrome, [4.765, y, 5.15], [4.765, y, 5.2], 0.01)
  }
  rod(edge, [4.765, 1.073, 5.2], [4.765, 1.447, 5.2], 0.012)
}

export function createTub({ box, cyl, rod, quad, block, shadow }) {
  block(5.785, 4.76, 2.33, 0.82)
  shadow(5.78, 5.066, 2.17, 0.2, 0.016, 0.47, 0.115)
  // One-piece white enamel surround with a recessed foot and inner basin.
  box(0xd5d6d4, 5.775, 0.058, 5.103, 2.27, 0.087, 0.1)
  box(enamel, 5.775, 0.303, 5.106, 2.27, 0.42, 0.123, 0.012)
  box(enamel, 5.775, 0.263, 4.422, 2.27, 0.50, 0.103)
  for (const x of [4.757, 6.793]) box(enamel, x, 0.263, 4.759, 0.236, 0.5, 0.582, 0.012)
  box(0xe1e2df, 5.775, 0.119, 4.759, 1.847, 0.112, 0.603, 0.046)
  cyl(steel, 6.511, 0.178, 4.76, 0.038, 0.006)
  cyl(chrome, 6.511, 0.182, 4.76, 0.03, 0.004)
  cyl(chrome, 6.671, 0.416, 4.76, 0.033, 0.012, 1, alongX)

  // Double-channel sill, wall jambs and brushed header.
  for (const x of [4.646, 6.902]) box(chrome, x, 1.337, 5.119, 0.022, 1.648, 0.078)
  for (const y of [0.529, 2.149]) {
    box(chrome, 5.774, y, 5.119, 2.272, 0.032, 0.079)
    box(edge, 5.774, y + 0.01, 5.16, 2.272, 0.006, 0.004)
    box(steel, 5.774, y - 0.012, 5.16, 2.272, 0.006, 0.004)
  }
  panel(box, quad, 5.754, 6.89, 5.103)

  // Chrome tub filler, mixer and handheld shower with a hanging hose.
  for (const [y, radius] of [[0.635, 0.043], [0.945, 0.078], [2.014, 0.038]])
    cyl(chrome, 6.895, y, 4.76, radius, 0.043, 1, alongX)
  rod(edge, [6.879, 0.635, 4.76], [6.708, 0.635, 4.76], 0.026)
  cyl(chrome, 6.723, 0.613, 4.76, 0.022, 0.038)
  cyl(steel, 6.847, 0.945, 4.76, 0.036, 0.061, 1, alongX)
  rod(edge, [6.816, 0.945, 4.76], [6.79, 0.932, 4.86], 0.012)
  rod(chrome, [6.881, 2.014, 4.76], [6.762, 1.955, 4.76], 0.014)
  rod(edge, [6.8, 1.904, 4.76], [6.635, 2.076, 4.76], 0.016)
  rod(chrome, [6.645, 2.092, 4.76], [6.614, 2.062, 4.76], 0.074, 16)
  rod(steel, [6.614, 2.062, 4.76], [6.609, 2.057, 4.76], 0.066, 16)
  for (let n = 0; n < 8; n++) {
    const a = n * Math.PI / 4
    const dx = Math.cos(a) * 0.032
    cyl(edge, 6.606 + dx, 2.054 - dx, 4.76 + Math.sin(a) * 0.046, 0.004, 0.007, 1, [0, 0, -Math.PI / 4], false, 5)
  }
  let last = [6.767, 1.962, 4.76]
  for (let i = 1; i <= 12; i++) {
    const a = i * Math.PI / 12
    const point = [6.767 + 0.033 * i / 12 - 0.084 * Math.sin(a), 1.962 - 0.058 * i / 12 - 0.697 * Math.sin(a),
      4.76 - 0.103 * Math.sin(2 * a)]
    rod(steel, last, point, 0.007, 5)
    last = point
  }

  box(enamel, 6.468, 1.208, 4.446, 0.421, 0.027, 0.151)
  for (const [i, color] of [0xa4beba, 0xf4ece1, 0xe3a398].entries()) {
    const x = 6.36 + 0.105 * i, h = 0.2 - i * 0.034
    cyl(color, x, 1.222 + h / 2, 4.45, 0.036, h, 0.93, null, false, 8)
    cyl(enamel, x, 1.222 + h * 0.45, 4.45, 0.037, h * 0.41, 1, null, false, 8)
    cyl(steel, x, 1.236 + h, 4.45, 0.017, 0.028, 1, null, false, 8)
  }
  box(chrome, 6.345, 1.458, 4.45, 0.068, 0.016, 0.021)
}
