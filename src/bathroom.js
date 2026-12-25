import { addBathVent, addToiletAccessories } from './bathAccessories.js'
import { createTub } from './tub.js'
import { drawCabinet } from './cabinet.js'
import { layout } from './entryLayout.js'
import { ExtrudeGeometry, LatheGeometry, Path, PlaneGeometry, Shape, ShapeGeometry, Vector2 } from 'three'

// Cut a continuous opening through the counter down to an oval ceramic basin.
function sink(add, box, cyl, stone, chrome) {
  const surface = new Shape()
  surface.moveTo(-0.257, -0.63)
  surface.lineTo(0.363, -0.63)
  surface.lineTo(0.363, 0.7)
  surface.lineTo(-0.257, 0.7)
  surface.closePath()
  const hole = new Path()
  hole.absellipse(0, 0, 0.185, 0.27, 0, Math.PI * 2, true)
  surface.holes.push(hole)
  add(new ShapeGeometry(surface, 16).rotateX(-Math.PI / 2), stone, 6.987, 0.899, 5.87, 1, 1, 1)
  box(stone, 6.744, 0.875, 5.835, 0.028, 0.048, 1.33)
  for (const z of [5.184, 6.486]) box(stone, 7.054, 0.875, z, 0.592, 0.048, 0.028)
  const bowl = new LatheGeometry([
    new Vector2(1, 0), new Vector2(0.99, -0.03), new Vector2(0.92, -0.067),
    new Vector2(0.78, -0.089), new Vector2(0.4, -0.102), new Vector2(0, -0.104),
  ], 32)
  add(bowl, 0xfdfdfa, 6.987, 0.899, 5.87, 0.185, 1, 0.27)
  cyl(chrome, 7.003, 0.798, 5.87, 0.029, 0.005)
}

// Both ends of the folded towel hang over the clear floor between the
// toilet and the litter trays. The return at the back hangs a little lower.
function towelBar({ add, box, rod, quad }, wall, chrome, steel) {
  const x = 6.32, y = 1.36, z = wall - 0.082
  for (const end of [x - 0.38, x + 0.38]) {
    box(steel, end, y + 0.015, wall - 0.003, 0.069, 0.092, 0.006)
    box(0xcdd6db, end, y + 0.015, wall - 0.009, 0.065, 0.088, 0.012, 0.003)
    box(chrome, end, y, wall - 0.053, 0.023, 0.023, 0.084, 0.003)
  }
  rod(chrome, [x - 0.38, y, z], [x + 0.38, y, z], 0.011, 12)
  box(0xe4eaed, x, y + 0.005, z - 0.01, 0.738, 0.0025, 0.001)

  // A continuous U-shaped section wraps the tube. Let the folds deepen
  // below it so the crown stays seated against the metal.
  const cloth = new Shape()
  cloth.moveTo(-0.022, -0.574)
  cloth.lineTo(-0.022, 0)
  cloth.absarc(0, 0, 0.022, Math.PI, 0, true)
  cloth.lineTo(0.022, -0.614)
  cloth.lineTo(0.012, -0.614)
  cloth.lineTo(0.012, 0)
  cloth.absarc(0, 0, 0.012, 0, Math.PI, false)
  cloth.lineTo(-0.012, -0.574)
  cloth.closePath()
  const fabric = new ExtrudeGeometry(cloth, { depth: 0.302, steps: 16, curveSegments: 3, bevelEnabled: false })
  fabric.translate(0, 0, -0.151).rotateY(-Math.PI / 2)
  function drape(mesh, color) {
    const p = mesh.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), drop = Math.max(0, -p.getY(i))
      p.setZ(i, p.getZ(i) + drop * (0.021 * Math.sin(56 * u) + 0.008 * Math.cos(94 * u)))
      p.setY(i, p.getY(i) + drop * (0.008 * Math.cos(31 * u) + 0.05 * u))
    }
    mesh.computeVertexNormals()
    add(mesh, color, x, y, z, 1, 1, 1)
  }
  drape(fabric, 0x7194af)
  for (const [height, width] of [[-0.531, 0.011], [-0.547, 0.004]]) {
    const hem = new PlaneGeometry(0.302, width, 16).rotateY(Math.PI).translate(0, height, -0.023)
    drape(hem, 0xa2becf)
  }

  // A soft contact shadow on the wall, in the shared transparent batch.
  const corner = (a, b, pad) => [x + a * (0.143 + pad), y - 0.33 + b * (0.29 + pad), wall - 0.001]
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  const inner = corners.map(([a, b]) => corner(a, b, 0))
  const outer = corners.map(([a, b]) => corner(a, b, 0.062))
  quad(0x26152d, ...inner, 0.22)
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4
    quad(0x26152d, inner[i], inner[next], outer[next], outer[i], 0.22, 0.22, 0, 0)
  }
}

// The entry looks along +X. The bath is on the left, with a recessed vanity
// alongside its plumbing wall. The two trays share the wall opposite the toilet.
export function createBathroom({ add, box, ball, cyl, rod, shadow, quad, block, zone }) {
  const porcelain = 0xfffdf7, rim = 0xe7e6e2, stone = 0xb3b2af
  const chrome = 0xa9b2b8, steel = 0x58616c, highlight = 0xe7edf1
  const alongX = [0, 0, Math.PI / 2]
  const floor = 0.014
  const { bathBack, toiletZ } = layout
  const bathFront = 4.35, bathDepth = bathBack - bathFront
  const midpoint = bathFront + bathDepth / 2
  const tileWidth = 2.33 / 4
  const rows = Math.round(bathDepth / tileWidth)
  const tileDepth = bathDepth / rows
  box(0xa79f96, 6.185, 0.004, midpoint, 2.33, 0.008, bathDepth)
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < rows; j++) {
      const color = [0xe3ded6, 0xe7e2da, 0xe0ddd7][(i * 7 + j * 5 + i * j) % 3]
      box(color, 5.02 + (i + 0.5) * tileWidth, 0.011, bathFront + (j + 0.5) * tileDepth,
        tileWidth - 0.005, 0.006, tileDepth - 0.005)
    }
  // Wrap the stone and staggered mosaic around all three shower walls.
  const mosaic = [0x454b53, 0xd7d1c8, 0xf8f7ef, 0x888984, 0x333840, 0xada698, 0xf4f2ed]
  function tileWall(x, z, width, side) {
    const strip = (c, u, y, w, h, depth = 0.018) => side
      ? box(c, x, y, z + u, depth, h, w)
      : box(c, x + u, y, z, w, h, depth)
    strip(0xaea9a3, width / 2, 1.425, width, 2.85, 0.009)
    const columns = side ? 2 : 4
    for (let j = 0; j < 9; j++) {
      for (let i = 0; i < columns; i++) {
        const w = width / columns
        strip([0xe7e4de, 0xe2dfd9, 0xeae6df][(i + j * 2) % 3], (i + 0.5) * w, (j + 0.5) * 0.316, w - 0.004, 0.312)
      }
    }
    strip(0xb3aea7, width / 2, 1.66, width, 0.167, 0.022)
    for (let row = 0; row < 4; row++) {
      for (let n = 0, start = 0; start < width - 0.004; n++) {
        const length = Math.min(width - start, n === 0 && row % 2 ? 0.046 : 0.092)
        strip(mosaic[(n * 3 + row * 2 + (n % 5) * row) % 7], start + length / 2, 1.6 + row * 0.04, length - 0.003, 0.037, 0.025)
        start += length
      }
    }
  }
  tileWall(5.03, 4.36, 1.67, false)
  // The return is the plumbing wall at the end of the tub. The quartz
  // starts 3 cm behind its face and butts against its side at z=5.17.
  box(0xf6f5ee, 7.025, 1.425, 4.76, 0.65, 2.85, 0.82)
  for (const x of [5.03, 6.70]) tileWall(x, 4.36, 0.81, true)
  box(porcelain, 6.707, 1.425, 5.166, 0.031, 2.85, 0.018)
  box(stone, 7.041, 0.928, 5.183, 0.62, 0.074, 0.026)
  cyl(chrome, 5.97, 2.832, midpoint, 0.16, 0.031)
  cyl(0xfff9e9, 5.97, 2.811, midpoint, 0.142, 0.02, 1, null, 'bath', 24)
  createTub({ box, cyl, rod, quad, block, shadow })

  // White inset doors, drawer stack, satin nickel pulls and a quartz top.
  block(7.04, 5.835, 0.62, 1.33)
  shadow(7.02, 5.835, 0.45, 1.26, 0.016, 0.51, 0.12)
  box(0x908b86, 7.087, 0.082, 5.835, 0.49, 0.135, 1.28)
  box(0xb4b0ac, 7.06, 0.45, 5.835, 0.566, 0.654, 1.31)
  for (const z of [5.19, 6.48]) box(porcelain, 7.06, 0.817, z, 0.566, 0.082, 0.018)
  for (const z of [5.686, 6.037]) {
    box(porcelain, 6.765, 0.49, z, 0.031, 0.716, 0.344, 0.005)
    const pullZ = z < 5.87 ? z + 0.126 : z - 0.126
    for (const y of [0.61, 0.757]) rod(chrome, [6.75, y, pullZ], [6.719, y, pullZ], 0.007)
    cyl(chrome, 6.719, 0.686, pullZ, 0.008, 0.18)
  }
  for (const [z, depth] of [[5.345, 0.323], [6.353, 0.27]]) {
    for (const y of [0.247, 0.49, 0.733]) {
      box(porcelain, 6.765, y, z, 0.031, 0.235, depth, 0.004)
      for (const dz of [-0.067, 0.067]) rod(steel, [6.75, y, z + dz], [6.717, y, z + dz], 0.006)
      rod(chrome, [6.717, y, z - 0.085], [6.717, y, z + 0.085], 0.009)
    }
  }
  box(0xe0dcd7, 6.701, 0.526, 5.802, 0.023, 0.4, 0.184, 0.009)
  for (const z of [5.755, 5.84]) box(0xbdb4ad, 6.688, 0.52, z, 0.004, 0.39, 0.01)
  for (const y of [0.36, 0.387]) box(0xbdb4ad, 6.687, y, 5.802, 0.005, 0.01, 0.18)
  sink(add, box, cyl, stone, chrome)
  box(stone, 7.326, 0.929, 5.846, 0.032, 0.075, 1.302)
  cyl(chrome, 7.218, 0.994, 5.87, 0.024, 0.201)
  box(chrome, 7.139, 1.087, 5.87, 0.198, 0.032, 0.052, 0.006)
  cyl(steel, 7.063, 1.065, 5.87, 0.018, 0.016)
  box(highlight, 7.186, 1.129, 5.87, 0.102, 0.014, 0.034, 0, [0, 0, -0.19])
  for (const [z, color, h] of [[5.32, 0xbdd2ce, 0.176], [5.42, 0xf3c3b3, 0.12], [6.281, 0xe0ac7e, 0.15]]) {
    cyl(color, 7.122, 0.899 + h / 2, z, 0.04, h)
    cyl(porcelain, 7.122, 0.899 + h * 0.53, z, 0.041, h * 0.35)
    cyl(steel, 7.122, 0.91 + h, z, 0.021, 0.024)
  }
  cyl(chrome, 7.122, 1.09, 6.281, 0.008, 0.039)
  box(chrome, 7.09, 1.109, 6.281, 0.078, 0.011, 0.018)
  cyl(0x9dacae, 7.104, 0.96, 6.396, 0.041, 0.135, 1.1)
  for (const side of [-1, 1]) {
    rod(side < 0 ? 0xe88e8e : 0x317678, [7.104, 0.983, 6.396], [7.104, 1.128, 6.396 + side * 0.051], 0.007)
    box(porcelain, 7.099, 1.121, 6.396 + side * 0.049, 0.021, 0.036, 0.011, 0, [side * 0.34, 0, 0])
  }

  drawCabinet({ box, cyl, ball, rod })
  box(chrome, 7.279, 1.635, 5.87, 0.06, 1.126, 1.24)
  box(0xa5b9c6, 7.248, 1.635, 5.87, 0.002, 1.10, 1.21)
  box(steel, 7.315, 2.331, 5.87, 0.061, 0.069, 1.035)
  for (const z of [5.47, 5.87, 6.27]) {
    rod(chrome, [7.3, 2.334, z], [7.165, 2.334, z], 0.016)
    cyl(steel, 7.165, 2.299, z, 0.036, 0.075)
    cyl(0xfff6de, 7.165, 2.218, z, 0.086, 0.118, 0.53, null, 'bath', 12, true)
    cyl(0xfffbec, 7.165, 2.162, z, 0.078, 0.01, 1, null, 'bath')
  }

  // Keep the toilet, foot clearance and sitting pose aligned as a unit.
  block(6.965, toiletZ, 0.77, 0.48)
  shadow(7.028, toiletZ, 0.382, 0.272, 0.016, 0.54, 0.127)
  box(rim, 7.041, 0.171, toiletZ, 0.43, 0.318, 0.276, 0.064)
  ball(porcelain, 6.903, 0.315, toiletZ, 0.29, 0.159, 0.195)
  box(porcelain, 7.214, 0.572, toiletZ, 0.181, 0.484, 0.415, 0.029)
  box(rim, 7.214, 0.819, toiletZ, 0.197, 0.041, 0.431, 0.012)
  cyl(chrome, 7.203, 0.844, toiletZ, 0.031, 0.013)
  ball(stone, 6.859, 0.43, toiletZ, 0.263, 0.047, 0.202)
  ball(porcelain, 6.854, 0.461, toiletZ, 0.266, 0.044, 0.206)
  addToiletAccessories({ add, box, cyl, block, quad }, floor, toiletZ, chrome, steel)
  addBathVent({ box }, toiletZ)

  // Chrome paper holder on the plumbing wall and towel bar on the return.
  const paper = toiletZ - 0.51
  for (const z of [paper - 0.09, paper + 0.09]) rod(chrome, [7.35, 0.704, z], [7.211, 0.704, z], 0.01)
  rod(steel, [7.211, 0.704, paper - 0.11], [7.211, 0.704, paper + 0.11], 0.014)
  cyl(porcelain, 7.211, 0.704, paper, 0.065, 0.128, 1, [Math.PI / 2, 0, 0])
  towelBar({ add, box, rod, quad }, bathBack, chrome, steel)
  box(porcelain, 5.035, 1.174, 5.319, 0.025, 0.134, 0.122)
  for (const z of [5.29, 5.347]) box(stone, 5.054, 1.175, z, 0.016, 0.072, 0.028)

  // Both sand rims touch, with the rear tray flush against the corner.
  zone('Litter trays')
  const trayDepth = 0.57
  const pellets = [0xc49465, 0xdeb380, 0xbb8758, 0xd8aa77, 0xa57148, 0xe4bc88]
  let seed = 320
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const sand = 0xd5b690, trim = 0xe9cfaa
  for (const z of [bathBack - 1.5 * trayDepth, bathBack - 0.5 * trayDepth]) {
    const x = 5.32
    block(x, z, 0.6, trayDepth)
    shadow(x, z, 0.55, 0.518, floor + 0.001, 0.5, 0.06)
    box(0x423b38, x, 0.057, z, 0.559, 0.086, 0.518, 0.03)
    box(sand, x, 0.097, z, 0.58, 0.063, 0.535, 0.023)
    box(sand, x - 0.276, 0.186, z, 0.034, 0.215, 0.533, 0.015)
    box(trim, x - 0.276, 0.293, z, 0.044, 0.028, 0.554, 0.012)
    for (const s of [-1, 1]) {
      box(sand, x, 0.182, z + s * 0.259, 0.58, 0.221, 0.036, 0.016)
      box(trim, x, 0.293, z + s * 0.262, 0.59, 0.028, 0.046, 0.012)
      box(sand, x + 0.275, 0.183, z + s * 0.207, 0.036, 0.22, 0.135, 0.013)
      box(trim, x + 0.275, 0.293, z + s * 0.207, 0.046, 0.028, 0.143, 0.012)
      box(trim, x + 0.275, 0.23, z + s * 0.14, 0.045, 0.134, 0.024, 0.011)
    }
    box(sand, x + 0.275, 0.13, z, 0.036, 0.096, 0.296, 0.01)
    box(trim, x + 0.275, 0.178, z, 0.046, 0.024, 0.3, 0.011)
    box(0x9d734d, x, 0.132, z, 0.523, 0.024, 0.487)
    for (let j = 0; j < 17; j++) {
      for (let i = 0; i < 18; i++) {
        const px = x + (i - 8.5) * 0.028 + (random() - 0.5) * 0.014
        const pz = z + (j - 8) * 0.027 + (random() - 0.5) * 0.012
        const angle = [Math.PI / 2 + (random() - 0.5) * 0.42, random() * Math.PI, 0, 'YXZ']
        const color = pellets[Math.floor(random() * pellets.length)]
        cyl(color, px, 0.146 + random() * 0.008, pz, 0.009, 0.022 + random() * 0.019, 1, angle, false, 5)
      }
    }
  }
}
