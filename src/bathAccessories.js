import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Path, Shape, Vector2 } from 'three'

const white = 0xfaf9f5, charcoal = 0x393d42, rubber = 0x36383d
const binBody = 0xeeeae3, binLid = white

function turned(profile, sides = 16) {
  return new LatheGeometry(profile.map(([r, h]) => new Vector2(r, h)), sides)
}

// Fade from the rounded footprint into the floor's existing shadow batch.
function contact(quad, x, y, z, radius, length = 0, angle = 0) {
  function point(i, r) {
    const a = Math.PI * i / 10
    const dx = r * Math.cos(a), dz = (r + length) * Math.sin(a)
    return [x + dx * Math.cos(angle) + dz * Math.sin(angle), y + 0.001,
      z + dz * Math.cos(angle) - dx * Math.sin(angle)]
  }
  const edge = radius * 0.92, fade = radius + 0.064
  for (let i = 0; i < 20; i++) {
    quad(0x26152d, point(i, edge), point(i + 1, edge), point(i + 1, fade), point(i, fade), 0.48, 0.48, 0, 0)
  }
}

function pedalBin({ add, box, cyl, block, quad }, floor, toiletZ, chrome, steel) {
  // Small pedal bin in the corner formed by the vanity end and the wall.
  const bin = 7.157, left = toiletZ - 1.04
  block(bin - 0.012, left, 0.30, 0.246)
  contact(quad, bin, floor, left, 0.108)
  add(turned([
    [0.106, 0], [0.112, 0.006], [0.112, 0.023], [0.109, 0.028],
    [0.119, 0.282], [0.12, 0.287], [0.12, 0.293], [0.115, 0.295],
  ], 24), binBody, bin, floor, left, 1, 1, 1)
  cyl(0x878584, bin, floor + 0.298, left, 0.116, 0.008, 1, null, false, 24, true)
  add(turned([
    [0.115, 0.301], [0.123, 0.303], [0.123, 0.311], [0.118, 0.317],
    [0.101, 0.319], [0, 0.32],
  ], 24), binLid, bin, floor, left, 1, 1, 1)
  box(binBody, bin + 0.12, floor + 0.285, left, 0.032, 0.058, 0.061)
  box(chrome, bin - 0.129, floor + 0.021, left, 0.066, 0.015, 0.091, 0.006)
  for (const dx of [0.125, 0.137, 0.149])
    box(steel, bin - dx, floor + 0.029, left, 0.004, 0.002, 0.065)
}

// A round back and two straight sides run into a curved front. Varying
// the front arc from ring to ring scoops out the opening around the bell.
function moldedShell(rings) {
  const xyz = [], indices = [], steps = 10, count = (steps + 1) * 2
  for (const [height, radius, sideEnd, front] of rings) {
    const start = xyz.length / 3
    for (const back of [true, false]) {
      for (let i = 0; i <= steps; i++) {
        const a = Math.PI * i / steps
        const x = radius * Math.cos(a), depth = Math.sin(a)
        if (back) xyz.push(x, height, -radius * depth)
        else xyz.push(-x, height, sideEnd + (front - sideEnd) * depth)
      }
    }
    if (!start) continue
    for (let i = 0; i < count; i++) {
      const a = start + i, b = start + (i + 1) % count
      indices.push(a - count, b - count, a, a, b - count, b)
    }
  }
  // The last ring is always convex. Cap the tray floor or brush socket.
  const rim = xyz.length / 3 - count
  for (let i = 1; i < count - 1; i++) indices.push(rim, rim + i, rim + i + 1)
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  return mesh
}

// Each grip has a white inset with a through-hole for hanging.
function hangingEye() {
  const end = new Shape()
  end.moveTo(0, -0.05)
  end.quadraticCurveTo(-0.012, -0.038, -0.012, -0.012)
  end.quadraticCurveTo(-0.012, 0, 0, 0)
  end.quadraticCurveTo(0.012, 0, 0.012, -0.012)
  end.quadraticCurveTo(0.012, -0.038, 0, -0.05)
  const hole = new Path()
  hole.absarc(0, -0.011, 0.006, 0, 2 * Math.PI)
  end.holes.push(hole)
  return new ExtrudeGeometry(end, { depth: 0.032, bevelEnabled: false, curveSegments: 5 })
    .translate(0, 0, -0.016).rotateY(-Math.PI / 2)
}

function cleaningSet({ add, cyl, block, quad }, floor, toiletZ) {
  // Turn the open end toward the aisle, keeping both handles visible.
  const x = 7.217, z = toiletZ + 0.422, angle = -Math.PI / 4
  const spacing = 0.14, px = x + spacing * Math.sin(angle), pz = z + spacing * Math.cos(angle)
  block((x + px) / 2, (z + pz) / 2, x - px + 0.18, pz - z + 0.18)
  contact(quad, (x + px) / 2, floor, (z + pz) / 2, 0.089, spacing / 2, angle)

  // A single lipped tray continues under the taller covered brush well.
  add(moldedShell([
    [0, 0.086, spacing, 0.226], [0.004, 0.09, spacing, 0.23],
    [0.018, 0.09, spacing, 0.23], [0.021, 0.087, spacing, 0.227],
    [0.021, 0.082, spacing, 0.222], [0.012, 0.08, spacing, 0.22],
    [0.012, 0.076, spacing, spacing + 0.076],
  ]), white, x, floor, z, 1, 1, 1, [0, angle, 0])
  add(moldedShell([
    [0.01, 0.087, 0.12, 0.059], [0.026, 0.087, 0.108, 0.055],
    [0.06, 0.086, 0.103, 0.054], [0.095, 0.084, 0.109, 0.065],
    [0.122, 0.081, 0.121, 0.084], [0.14, 0.079, 0.136, 0.098],
    [0.152, 0.076, 0.137, 0.112], [0.164, 0.074, 0.119, 0.116],
    [0.188, 0.07, 0.055, 0.096], [0.203, 0.067, 0.017, 0.079],
    [0.213, 0.06, 0.004, 0.064], [0.215, 0.052, 0.001, 0.053],
    [0.21, 0.04, 0.001, 0.041],
  ]), white, x, floor, z, 1, 1, 1, [0, angle, 0])
  cyl(0xbdbfc3, x, floor + 0.208, z, 0.043, 0.006, 1, null, false, 20)
  cyl(white, x, floor + 0.213, z, 0.025, 0.006, 1, null, false, 16)

  // The narrower lower flange rests on the tray under the rubber bell.
  cyl(0xcecdd0, px, floor + 0.012, pz, 0.067, 0.002, 1, null, false, 20)
  add(turned([
    [0.044, 0.012], [0.051, 0.019], [0.054, 0.04], [0.071, 0.041],
    [0.075, 0.047], [0.074, 0.054], [0.071, 0.056], [0.066, 0.079],
    [0.052, 0.101], [0.03, 0.119], [0.022, 0.122], [0.021, 0.135], [0.011, 0.136],
  ], 20), rubber, px, floor, pz, 1, 1, 1)
  cyl(0x4c4d52, px, floor + 0.05, pz, 0.0755, 0.004, 1, null, false, 20)
  const eye = hangingEye()
  const grip = turned([
    [0.012, -0.145], [0.016, -0.138], [0.018, -0.092],
    [0.015, -0.042], [0.013, -0.022], [0.009, -0.02], [0, -0.02],
  ], 12)
  for (const [cx, cz, base, top] of [[x, z, 0.214, 0.6], [px, pz, 0.135, 0.592]]) {
    add(turned([
      [0.015, base], [0.015, base + 0.006], [0.009, base + 0.02],
      [0.007, 0.304], [0.012, top - 0.145], [0.013, top - 0.138],
    ], 12), white, cx, floor, cz, 1, 1, 1)
    add(grip, charcoal, cx, floor + top, cz, 1, 1, 1)
    add(eye, white, cx, floor + top, cz, 1, 1, 1)
  }
}

export function addToiletAccessories(draw, floor, toiletZ, chrome, steel) {
  pedalBin(draw, floor, toiletZ, chrome, steel)
  cleaningSet(draw, floor, toiletZ)
}

// Shallow exhaust cover mounted against the 2.85 m ceiling above the bowl.
export function addBathVent({ box }, toiletZ) {
  const x = 6.81, ceiling = 2.85, opening = 0.24
  box(white, x, ceiling - 0.004, toiletZ, 0.33, 0.008, 0.33, 0.003)
  box(0x21252a, x, ceiling - 0.009, toiletZ, opening, 0.003, opening)
  for (const side of [-1, 1]) {
    const offset = side * 0.141
    box(white, x + offset, ceiling - 0.014, toiletZ, 0.042, 0.014, 0.324)
    box(white, x, ceiling - 0.014, toiletZ + offset, opening, 0.014, 0.042)
    box(white, x + side * 0.06, ceiling - 0.019, toiletZ, 0.004, 0.004, opening)
  }
  for (let i = -10; i <= 10; i++) {
    box(0xced0cf, x, ceiling - 0.015, toiletZ + i * 0.011, opening, 0.007, 0.003, 0, [-0.37, 0, 0])
  }
}
