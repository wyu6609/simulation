import { PlaneGeometry } from 'three'
import { bedroom, bed, bedside, bedroomDesk } from './bedroomLayout.js'
import { createBedroomDeskBase } from './bedroomDesk.js'

const oak = 0xba895f, walnut = 0x774b35, brass = 0xc99450, ink = 0x342c38
const ivory = 0xf8f2e5, flax = 0xdac5a4, moss = 0x53766b, clay = 0xd47b4f
const sides = [-1, 1]

function windowWall({ box, cyl, plant, shadow, block }) {
  const { left, right } = bedroom
  const center = (left + right) / 2, width = right - left
  // Keep the widest pane directly across from the pillows.
  for (const x of [left + 0.04, bedroomDesk.x + 0.86, bed.x - 1.04, bed.x + 1.04, right - 0.04])
    box(ink, x, 1.425, 0.037, 0.071, 2.85, 0.075)
  for (const y of [0.175, 2.76]) box(ink, center, y, 0.043, width, y < 1 ? 0.35 : 0.18, 0.09)
  box(flax, center, 0.36, 0.075, width, 0.055, 0.16)
  box(walnut, center, 2.717, 0.148, width, 0.09, 0.153, 0.01)
  for (const side of sides) {
    for (let j = 0; j < 9; j++) {
      const x = center + side * (width / 2 - 0.07 - j * 0.059)
      box([0xe6d5bb, 0xf5e8d1, 0xcfbca0][j % 3], x, 1.35, 0.144 + 0.045 * (j % 2),
        0.097, 2.66, 0.087, 0.036)
    }
  }

  // A low window seat keeps the view open. Books and baskets sit in the cubbies.
  const x = bed.x, z = 0.43
  block(x, z, 1.92, 0.54)
  shadow(x, z, 1.89, 0.5, 0.002, 0.48, 0.08)
  box(walnut, x, 0.213, 0.206, 1.89, 0.356, 0.034)
  for (const dx of [-0.94, -0.33, 0.33, 0.94]) box(oak, x + dx, 0.202, z, 0.04, 0.404, 0.514)
  for (const y of [0.059, 0.373]) box(oak, x, y, z, 1.92, 0.049, 0.54, 0.011)
  box(flax, x, 0.438, z, 1.91, 0.094, 0.536, 0.042)
  box(0xb8c1ac, x + 0.63, 0.62, z - 0.059, 0.415, 0.397, 0.18, 0.083, [-0.24, -0.34, 0.19])
  box(clay, x + 0.38, 0.588, z + 0.063, 0.36, 0.263, 0.155, 0.072, [-0.2, -0.15, -0.16])
  for (const side of sides) {
    const bx = x + side * 0.64
    box(0xbb8f60, bx, 0.192, 0.45, 0.49, 0.216, 0.409, 0.018)
    for (let i = 0; i < 6; i++) box(0xd3aa77, bx, 0.106 + i * 0.035, 0.655, 0.483, 0.012, 0.01)
    box(walnut, bx, 0.232, 0.661, 0.138, 0.045, 0.014, 0.006)
  }
  for (const [i, color] of [moss, flax, clay, ivory, walnut, moss].entries()) {
    const h = 0.18 + 0.025 * (i % 3)
    box(color, x - 0.28 + i * 0.049, 0.084 + h / 2, 0.54, 0.047, h, 0.25)
  }
  for (let i = 0; i < 3; i++) box([clay, ivory, moss][i], x + 0.151, 0.107 + i * 0.046, 0.54, 0.258, 0.046, 0.24)

  const potX = right - 0.42
  block(potX, 0.7, 0.46, 0.46)
  shadow(potX, 0.7, 0.36, 0.36)
  cyl(walnut, potX, 0.043, 0.7, 0.21, 0.086)
  plant(potX, 0.086, 0.7, 1.88, ivory)
}

// Overlapping ridgelines and a setting sun. All the ink shares the bedroom
// batch, including the silhouettes, with no new texture or render pass.
function panorama({ add, box, cyl }) {
  const x = bed.x, y = 1.907, z = bedroom.back - 0.064
  box(walnut, x, y, z, 1.79, 0.857, 0.052, 0.009)
  box(ivory, x, y, z - 0.026, 1.748, 0.815, 0.007)
  box(0xf5d9ad, x, y, z - 0.031, 1.59, 0.664, 0.005)
  cyl(0xe0824c, x + 0.307, y + 0.091, z - 0.035, 0.15, 0.002, 1, [Math.PI / 2, 0, 0], false, 48)
  const colors = [0xdeab78, 0xb79771, 0x7e9682, 0x4a7065, 0x254c4c]
  for (const [i, color] of colors.entries()) {
    const ridge = new PlaneGeometry(1.59, 1, 64, 1)
    const points = ridge.attributes.position
    for (let j = 0; j < points.count; j++) {
      const u = points.getX(j)
      const h = 0.007 * Math.sin(u * 87 + i) + 0.028 * Math.cos(u * 19 - i)
        + 0.076 * Math.cos(6 * u + 1.4 * i) + 0.144 * Math.abs(u) - i * 0.076
      points.setY(j, points.getY(j) < 0 ? -0.332 : Math.max(-0.332, h))
    }
    add(ridge, color, x, y, z - 0.038 - i * 0.002, 1, 1, 1, [0, Math.PI, 0])
  }
  for (const [dx, dy, size] of [[-0.25, 0.156, 0.042], [-0.358, 0.208, 0.031], [-0.423, 0.159, 0.022]]) {
    for (const side of sides)
      box(ink, x + dx + side * size / 2, y + dy, z - 0.048, size * 1.1, 0.006, 0.003, 0, [0, 0, side * 0.36])
  }
}

function nightstand({ box, cyl, block, shadow, quad }, side) {
  const x = bed.x + side * bedside.offset, { z, height } = bedside
  const lamp = side < 0 ? 'bedLeft' : 'bedRight'
  block(x, z, 0.56, 0.48)
  shadow(x, z, 0.53, 0.43, 0.002, 0.46, 0.087)
  box(walnut, x, 0.096, z, 0.471, 0.19, 0.392, 0.012)
  box(walnut, x, 0.348, z, 0.54, 0.39, 0.44, 0.02)
  box(oak, x, 0.553, z, 0.56, 0.055, 0.48, 0.012)
  for (const y of [0.259, 0.437]) {
    box(oak, x, y, z - 0.221, 0.51, 0.167, 0.025, 0.008)
    box(brass, x, y, z - 0.248, 0.119, 0.019, 0.029, 0.006)
  }
  shadow(x, z, 0.18, 0.18, 0.582, 0.32, 0.06)
  cyl(brass, x, 0.598, z, 0.129, 0.035)
  cyl(0x39645f, x, 0.699, z, 0.108, 0.17, 0.54)
  cyl(brass, x, 0.8, z, 0.027, 0.05)
  cyl(0xffe0a8, x, height, z, 0.185, 0.31, 0.79, null, lamp, 24)
  for (const edge of sides)
    cyl(brass, x, height + edge * 0.155, z, edge < 0 ? 0.186 : 0.147, 0.011, 1, null, false, 24)
  const center = [x, height, bedroom.back - 0.067]
  const point = t => [x + 0.49 * Math.cos(t), height + 0.68 * Math.sin(t), center[2]]
  for (let i = 0; i < 24; i++)
    quad(0xffac39, center, point(i * Math.PI / 12), point((i + 1) * Math.PI / 12), center, 0.48, 0, 0, 0.48, lamp)
}

function sleepingArea(draw) {
  const { box, block, shadow } = draw
  const { x, z, w, d } = bed
  const back = bedroom.back
  // A recessed sage panel, flanked by oak battens behind the lamps.
  box(0x83988b, x, 1.45, back - 0.017, 3.72, 2.68, 0.034)
  for (const side of sides) {
    box(walnut, x + side * 1.461, 1.45, back - 0.038, 0.79, 2.68, 0.01)
    for (let j = 0; j < 11; j++) {
      const bx = x + side * (1.105 + j * 0.071)
      box(j % 3 === 0 ? 0xaa7959 : oak, bx, 1.45, back - 0.052, 0.053, 2.68, 0.021, 0.004)
    }
    nightstand(draw, side)
  }
  panorama(draw)

  // Low-pile wool rug, woven borders and tassels at the foot.
  const rugZ = z - 0.6
  shadow(x, rugZ, 3.14, 2.08, 0.001, 0.28, 0.055)
  box(0xcaa57b, x, 0.004, rugZ, 3.16, 0.008, 2.1)
  box(0xe5d5b7, x, 0.008, rugZ, 3.087, 0.003, 2.035)
  for (const side of sides) for (const inset of [0.095, 0.133]) {
    box(0xb18a64, x + side * (1.58 - inset), 0.01, rugZ, 0.012, 0.002, 2.1 - 2 * inset)
    box(0xb18a64, x, 0.01, rugZ + side * (1.05 - inset), 3.16 - 2 * inset, 0.002, 0.012)
  }
  for (let i = -31; i <= 31; i++)
    box(flax, x + 0.049 * i, 0.003, rugZ - 1.072, 0.029, 0.006, 0.052)

  block(x, z, w, d)
  shadow(x, z, 1.78, 2.075, 0.013, 0.59, 0.162)
  box(walnut, x, 0.184, z, 1.67, 0.304, 1.937, 0.027)
  box(oak, x, 0.287, z, 1.9, 0.188, 2.174, 0.049)
  box(walnut, x, 0.629, z + 1.027, 2.02, 1.221, 0.138, 0.035)
  for (let j = -3; j <= 3; j++)
    box(0xd1b695, x + j * 0.272, 0.88, z + 0.963, 0.273, 0.633, 0.126, 0.051)
  box(flax, x, 0.466, z - 0.035, 1.793, 0.263, 2.05, 0.084)
  box(ivory, x, 0.56, z - 0.299, 1.867, 0.215, 1.59, 0.099)
  box(0xe5d9c1, x, 0.656, z + 0.359, 1.865, 0.125, 0.21, 0.058)
  box(moss, x, 0.659, z - 0.699, 1.917, 0.09, 0.613, 0.04)
  for (const side of sides) {
    const px = x + side * 0.437
    box(ivory, px, 0.794, z + 0.727, 0.837, 0.49, 0.312, 0.14, [-0.35, 0, 0])
    box(0x97afa0, px, 0.792, z + 0.519, 0.561, 0.38, 0.208, 0.091, [-0.34, side * 0.055, 0])
    box(moss, x + side * 0.935, 0.536, z - 0.699, 0.049, 0.274, 0.612, 0.022)
  }
  box(clay, x, 0.78, z + 0.278, 0.679, 0.243, 0.216, 0.092, [-0.199, 0, 0])
  for (const dz of [-0.923, -0.885, -0.512, -0.474]) {
    box(flax, x, 0.704, z + dz, 1.873, 0.004, 0.014)
    for (const side of sides) box(flax, x + side * 0.96, 0.541, z + dz, 0.005, 0.241, 0.014)
  }
}

function wardrobe({ box, block, shadow }) {
  const x = 4.59, z = bedroom.back - 0.24
  block(x, z, 1.64, 0.48)
  shadow(x, z, 1.61, 0.46, 0.002, 0.36, 0.086)
  box(walnut, x, 1.21, z, 1.64, 2.42, 0.439, 0.02)
  for (let i = 0; i < 4; i++) {
    const panel = x + (i - 1.5) * 0.401
    box(ivory, panel, 1.239, z - 0.22, 0.395, 2.298, 0.036, 0.008)
    for (const [y, h] of [[1.609, 1.426], [0.491, 0.626]]) {
      box(0xc8b99e, panel, y, z - 0.239, 0.316, h, 0.009)
      box(0xeee4cf, panel, y, z - 0.244, 0.299, h - 0.018, 0.006)
    }
    box(brass, panel + (i % 2 ? -0.137 : 0.137), 1.062, z - 0.261, 0.018, 0.252, 0.033, 0.006)
  }
}

export function createBedroom(draw) {
  windowWall(draw)
  createBedroomDeskBase(draw)
  wardrobe(draw)
  sleepingArea(draw)
  draw.print(bedroom.right - 0.035, 1.598, 1.9, 0.78, 0.889, -1, 2)
}
