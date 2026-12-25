// The cabinet faces +Z on the plumbing return. Bake the shelves and their
// contents into the bathroom batch so only the mirrored door needs to move.
export function drawCabinet({ box, cyl, ball, rod }) {
  const ivory = 0xf9f6ef, nickel = 0xa6afb4, ink = 0x302e34
  const amber = 0x8b482b, sage = 0x7bada6, blush = 0xd89b90, brass = 0xc09257
  const center = 6.9795, depth = 5.241
  const low = 1.166, middle = 1.49, high = 1.81
  box(0xe4e4de, center, 1.645, 5.177, 0.453, 0.958, 0.014)
  for (const x of [6.745, 7.214]) box(ivory, x, 1.645, 5.236, 0.016, 0.99, 0.132)
  for (const y of [1.158, 2.132]) box(ivory, center, y, 5.236, 0.453, 0.016, 0.132)
  for (const y of [middle, high]) {
    box(0xd7eeec, center, y - 0.005, 5.236, 0.453, 0.01, 0.104)
    box(0x74b1ac, center, y - 0.005, 5.29, 0.453, 0.008, 0.004)
    for (const x of [6.762, 7.197]) box(nickel, x, y - 0.016, 5.232, 0.018, 0.012, 0.079)
  }

  // Cream paper labels with two fine rules on the front of each bottle.
  function bottle(x, y, color, height, radius, pump = true) {
    const shoulder = y + height
    const label = y + height * 0.52
    cyl(color, x, y + height / 2, depth, radius, height)
    cyl(color, x, shoulder + 0.01, depth, radius, 0.02, 0.46)
    cyl(ivory, x, label, depth, radius + 0.001, height * 0.52)
    box(ink, x, label + 0.008, depth + radius + 0.001, radius, 0.006, 0.002)
    box(brass, x, label - 0.006, depth + radius + 0.001, radius * 0.72, 0.003, 0.002)
    cyl(ink, x, shoulder + 0.032, depth, radius * 0.53, 0.024)
    if (pump) {
      cyl(nickel, x, shoulder + 0.055, depth, 0.006, 0.022)
      box(ink, x + 0.014, shoulder + 0.07, depth, 0.055, 0.01, 0.019)
    }
  }
  function jar(x, y, color, lid) {
    cyl(color, x, y + 0.031, depth, 0.044, 0.062)
    cyl(lid, x, y + 0.071, depth, 0.045, 0.018)
    box(ivory, x, y + 0.03, depth + 0.043, 0.036, 0.022, 0.004)
  }
  bottle(6.818, high, amber, 0.179, 0.041)
  bottle(6.917, high, 0x653627, 0.179, 0.041)
  jar(7.033, high, blush, brass)
  bottle(7.134, high, sage, 0.155, 0.036, false)

  // Tilt each brush outward from the same cup, with a small metal ferrule.
  const cup = 6.833
  cyl(0xe5c7b7, cup, middle + 0.061, depth, 0.039, 0.122, 1.13)
  cyl(0x695355, cup, middle + 0.122, depth, 0.04, 0.002)
  for (const [i, height, width] of [[-1, 0.219, 0.022], [0, 0.241, 0.017], [1, 0.202, 0.013]]) {
    const x = cup + i * 0.043
    const top = middle + height
    const neck = [x - i * 0.009, top - 0.033, depth]
    rod(i === 0 ? blush : ink, [cup + i * 0.018, middle + 0.117, depth], neck, 0.006)
    rod(brass, neck, [x, top, depth], 0.009)
    ball(0x6a4840, x + i * 0.004, top + 0.013, depth, width, 0.027, width, [0, 0, -i * 0.27])
  }
  for (const [x, color] of [[6.945, 0xf0cf92], [7.031, 0xecc4b2]]) {
    cyl(ink, x, middle + 0.016, depth, 0.026, 0.032)
    cyl(color, x, middle + 0.126, depth, 0.027, 0.188, 1.31)
    box(ink, x, middle + 0.178, depth + 0.033, 0.032, 0.008, 0.003)
    box(ivory, x, middle + 0.222, depth, 0.073, 0.006, 0.016)
  }
  bottle(7.134, middle, amber, 0.096, 0.029, false)

  jar(6.824, low, sage, ivory)
  jar(6.824, low + 0.08, 0xf3d0ab, brass)
  box(0x9dc8c5, 6.938, low + 0.045, depth, 0.078, 0.09, 0.071, 0.009)
  cyl(brass, 6.938, low + 0.099, depth, 0.021, 0.018)
  for (let i = -2; i <= 2; i++) {
    rod(0xa47853, [6.938, low + 0.105, depth],
      [6.938 + i * 0.034, low + 0.265 - i * i * 0.009, depth + i * 0.009], 0.002, 5)
  }
  bottle(7.056, low, amber, 0.128, 0.036)
  bottle(7.148, low, 0x603829, 0.128, 0.036)
  box(0xbb7b47, 6.947, low + 0.005, 5.29, 0.139, 0.01, 0.007)
  for (let i = 0; i < 17; i++) {
    box(0xe0a86b, 6.883 + 0.008 * i, low + 0.021, 5.29, 0.004, 0.022, 0.005)
  }
}
