import * as THREE from 'three'
import { trimCoast } from './coastRanges.js'
import { trimTowers } from './towerRanges.js'
import { facadeMaterial, cityLights } from './facade.js'

// Metres above the Hudson. Wind the footprint counterclockwise as seen from
// above, starting at the front left corner (the river is on the +Z side).
function rectangle(w, d, cut = 0) {
  const x = w / 2, z = d / 2
  return cut ? [
    [-x + cut, z], [x - cut, z], [x, z - cut], [x, cut - z],
    [x - cut, -z], [cut - x, -z], [-x, cut - z], [-x, z - cut],
  ] : [[-x, z], [x, z], [x, -z], [-x, -z]]
}

function circle(r, sides = 8) {
  return Array.from({ length: sides }, (_, i) => {
    const a = i * 2 * Math.PI / sides
    return [r * Math.sin(a), r * Math.cos(a)]
  })
}

function district(mobile) {
  const blocks = [[], [], []]
  const xyz = [], uv = [], surfaces = [], lights = []
  let next = 0
  const lots = []
  function lot(x, depth, yaw = 0, clearance = 0) {
    if (clearance) lots.push([x, depth, clearance])
    const seed = ++next
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const world = ([u, v], y) => [x + u * c + v * s, y, -depth - u * s + v * c]
    const light = (y, kind, size, u = 0, v = 0) => lights.push([...world([u, v], y), kind, size])
    const box = (base, top, w, d, style, u = 0, v = 0) => {
      const batch = blocks[x < -depth * 0.41 ? 0 : x > depth * 0.41 ? 2 : 1]
      batch.push([...world([u, v], (base + top) / 2), w, top - base, d, yaw, style, seed])
    }
    // Facet UVs are projections, so the mullions stay vertical as a wall
    // narrows, including on the alternating triangular faces of One WTC.
    function triangle(a, b, c, style, width, height, ua, va, ub, vb, uc, vc) {
      xyz.push(...a, ...b, ...c)
      uv.push(ua, va, ub, vb, uc, vc)
      for (let i = 0; i < 3; i++) surfaces.push(style, seed, width, height)
    }
    function skin(base, top, plan, style, taper = 1) {
      const lower = plan.map(([a, b, dy = 0]) => world([a, b], base + dy))
      const upper = plan.map(([a, b, dy = 0]) => world([a * taper, b * taper], top + dy * taper))
      const inset = (1 - taper) / 2
      for (let i = 0; i < plan.length; i++) {
        const j = (i + 1) % plan.length
        const w = Math.hypot(plan[i][0] - plan[j][0], plan[i][1] - plan[j][1])
        triangle(lower[i], lower[j], upper[i], style, w, top - base, 0, 0, 1, 0, inset, 1)
        if (taper) triangle(lower[j], upper[j], upper[i], style, w, top - base, 1, 0, 1 - inset, 1, inset, 1)
      }
      // Curved bands meet the next course directly, without a flat roof.
      if (!taper || plan[0].length === 3) return
      for (let i = 2; i < plan.length; i++) {
        triangle(upper[0], upper[i - 1], upper[i], 6, 1, 1, 0, 0, 1, 0, 1, 1)
      }
    }
    return { box, light, skin, world, triangle }
  }

  function landmarks() {
    const { box, light, skin, world, triangle } = lot(-90, 1480, 0.31, 51)
    box(0, 57, 63.4, 63.4, 1)
    box(57, 59, 63.5, 63.5, 8)
    // The four top corners sit above the midpoints of the base edges.
    // At mid-height the tower has eight sides. Keep each glass normal flat.
    const foot = rectangle(63.4, 63.4).map(p => world(p, 59))
    const roof = [[0, 31.7], [31.7, 0], [0, -31.7], [-31.7, 0]]
    const rim = roof.map(p => world(p, 415))
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      triangle(foot[i], foot[j], rim[i], 4, 63.4, 356, 0, 0, 1, 0, 0.5, 1)
      triangle(foot[j], rim[j], rim[i], 4, 44.83, 356, 0.5, 0, 1, 1, 0, 1)
    }
    skin(415, 417, roof, 10)
    skin(417, 428, circle(14, 12), 6, 0.84)
    for (const y of [421, 426, 430]) skin(y, y + 1.6, circle(16, 12), 8)
    skin(428, 468, circle(5), 7, 0.65)
    skin(468, 514, circle(3.4), 10, 0.54)
    skin(514, 537, circle(1.85), 10, 0.7)
    skin(537, 541, circle(1.5), 10)
    light(541, 2, 24)
    light(514, 1, 19)
    light(431, 1, 36, 0, 16)

    // Empire State Building. Successive limestone setbacks, fluted piers
    // and the illuminated mooring mast sit beyond the lower West Side.
    const empire = lot(-1320, 2290, -0.23, 62)
    for (const [base, top, w, d] of [
      [0, 82, 108, 62], [82, 138, 86, 59], [138, 186, 70, 55],
      [186, 263, 62, 50], [263, 291, 56, 46], [291, 315, 46, 40],
    ]) empire.skin(base, top, rectangle(w, d, 5), 2)
    for (const side of [-1, 1]) {
      empire.box(137, 282, 4.2, 54, 8, side * 20)
      empire.box(277, 323, 3.4, 44, 9, side * 15)
    }
    empire.skin(315, 331, rectangle(38, 33, 6), 9, 0.77)
    empire.skin(331, 370, circle(12), 8, 0.55)
    empire.skin(370, 381, circle(7), 9)
    empire.skin(381, 443, circle(2.8), 7, 0.36)
    empire.light(381, 0, 24)
    empire.light(443, 2, 19)

    // Chrysler's stainless crown, nested curved arches and slender needle.
    const chrysler = lot(-1020, 2210, -0.16, 49)
    chrysler.box(0, 128, 77, 60, 2)
    chrysler.box(128, 183, 56, 54, 2)
    chrysler.skin(183, 231, rectangle(49, 48, 6), 2)
    // Drop the stainless bands at each diagonal to form four arches.
    const arch = r => circle(r, 24).map(([x, z]) => [x, z, -0.8 * (x * z) ** 2 / r ** 3])
    for (let i = 0; i < 7; i++) {
      const y = 231 + i * 7
      const r = 23 - i * 2.7
      chrysler.skin(y, y + 5.5, arch(r), 8, 1 - 2.7 / r)
      chrysler.skin(y + 5.5, y + 7, arch(r - 2.7), 10)
    }
    chrysler.skin(279, 319, circle(4.1), 8, 0.2)
    chrysler.light(282, 1, 19)

    // Supertalls and their cantilevered upper floors. Mechanical bands
    // interrupt the regular window grids.
    for (const [x, depth, h, w, shift] of [
      [-2390, 2180, 472, 39, 11], [-2085, 2240, 435, 19, 3], [-1780, 2160, 426, 29, 0],
    ]) {
      const pencil = lot(x, depth, -0.29, 43)
      pencil.box(0, 99, w + 26, 64, 2)
      pencil.box(99, h, w, w + 7, shift ? 1 : 2, shift)
      for (let y = 146; y < h; y += 51) pencil.box(y, y + 5, w + 0.8, w + 8, 5, shift)
      pencil.box(h - 2, h, w + 0.7, w + 8, 10, shift)
      pencil.light(h + 1, 2, 15, shift)
    }

    // Pyramidal, domed and flat crowns along the financial district.
    for (const [x, depth, w, height, kind] of [
      [-405, 1620, 67, 234, 0], [-276, 1380, 76, 183, 1], [-174, 1370, 66, 203, 2],
      [-8, 1385, 66, 155, 0], [106, 1630, 72, 281, 3], [246, 1750, 55, 256, 1],
      [415, 1825, 54, 235, 2], [545, 1840, 62, 279, 0], [726, 2010, 46, 224, 1],
    ]) {
      const a = lot(x, depth, 0.26, w * 0.72)
      const style = kind === 0 ? 1 : kind === 3 ? 4 : 2
      a.skin(0, height - 28, rectangle(w, w * 0.91, 6), style)
      a.box(height - 28, height, w * 0.79, w * 0.76, style)
      if (kind === 1) a.skin(height, height + 29, rectangle(w * 0.77, w * 0.76), 7, 0)
      if (kind === 2) {
        a.skin(height, height + 12, circle(w * 0.37, 12), 7, 0.83)
        a.skin(height + 12, height + 21, circle(w * 0.31, 12), 7, 0.34)
      }
      if (kind === 3) {
        for (const sign of [-1, 1]) a.box(0, height + 14, 2.4, w + 1, 8, sign * w * 0.46)
      }
      a.box(height - 3, height, w * 0.81, w * 0.77, kind === 3 ? 10 : 11)
      a.light(height, kind === 3 ? 1 : 3, 15, 0, w * 0.39)
    }
  }

  function neighborhoods() {
    // Keep the lot plan independent of device quality and of all other
    // random streams. The two downtown clusters frame a lower stretch of
    // Village roofs. Protect the landmarks' sight lines through closer rows.
    let state = 773
    const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
    const hill = x => Math.exp(-x * x)
    // Split the ground plane at the district edges to keep the central
    // batch's bounds out of distant, oblique views.
    lot(0, 1855).box(0, 1, 2600, 1190, 5)
    for (const side of [-1, 1]) lot(4425 * side, 1855).box(0, 1, 6250, 1190, 5)
    for (const [row, distance] of [1304, 1394, 1507, 1640, 1800, 1990, 2200, 2370].entries()) {
      let left = -7350
      while (left < 7250) {
        const outer = Math.abs(left) > 2400
        const width = (outer ? 68 : row < 2 ? 26 : 37) + rand() * (outer ? 66 : 32)
        const x = left + width / 2
        left += width + 7 + rand() * 19
        const depth = distance + (rand() - 0.5) * (row ? 30 : 8)
        const d = (row ? 39 : 26) + rand() * (row ? 27 : 13)
        const yaw = (x < -810 ? -0.21 : 0.18) + (rand() - 0.5) * 0.22
        if (lots.some(([u, z, r]) => Math.abs(x - u) < r + width * 0.6 && Math.abs(depth - z) < r + d * 0.6)) continue
        const a = x / depth
        const cluster = hill((a + 0.065) / 0.135) + hill((a - 0.28) / 0.17) +
          0.95 * hill((a + 0.68) / 0.29) + 0.63 * hill((a + 1.19) / 0.27)
        const street = 0.82 + 0.18 * Math.cos(x * 0.024 + row * 0.72)
        const peak = [85, 138, 193][row] ?? 267
        let height = 23 + rand() * 29 + (0.41 + cluster * 0.65) * street * peak * rand() ** 1.46
        if (row > 2 && cluster < 0.22 && rand() < 0.14) height += 64
        if (Math.abs(a + 0.06) < 0.043 && depth < 1480) height *= 0.65
        if (Math.abs(a + 1320 / 2290) < 0.046 && depth < 2290) height *= 0.68
        const masonry = rand() < (height > 120 ? 0.32 : 0.64)
        const style = masonry ? (rand() < 0.52 ? 2 : 3) : (rand() < 0.45 ? 0 : 1)
        const steps = rand(), detail = rand(), plant = rand()
        const b = lot(x, depth, yaw)
        if (outer || row > 5) {
          b.box(0, height, width, d, style)
          if (!mobile && steps < 0.21) b.box(height, height + 13, width * 0.68, d * 0.74, style)
          continue
        }
        const setback = height > 78 && steps < (masonry ? 0.79 : 0.46)
        const base = setback ? height * (steps < 0.22 ? 0.31 : 0.75) : 0
        const w = setback ? width * 0.78 : width
        if (setback) b.box(0, base, width, d + 3, style)
        if (height > 135 && plant > 0.77) b.skin(base, height, rectangle(w, d, 4.5), style)
        else b.box(base, height, w, d, style)
        const tank = masonry && plant < 0.14 && row < 3
        if (!tank && (detail < 0.61 || height > 144)) {
          b.box(height, height + 3 + plant * 9, w * 0.44, d * 0.52, plant < 0.5 ? 6 : 7, w * 0.11)
        }
        if (height > 154 && detail > 0.53) {
          const tip = height + 17 + detail * 17
          b.box(height, tip, 1.5, 1.5, 7, w * 0.19)
          b.light(tip, 2, 11, w * 0.19)
        } else if (tank) {
          // Cedar rooftop tanks with steel support frames and conical lids.
          for (const side of [-1, 1]) b.box(height, height + 4, 0.65, 3.8, 5, side * 2.1)
          b.skin(height + 4, height + 11, circle(3.8), 6)
          b.skin(height + 11, height + 14, circle(4.2), 5, 0)
        } else if (height > 115 && detail > 0.46) {
          b.box(height, height + 1.9, w, d, style === 1 ? 10 : 9)
        } else if (!mobile && row < 4 && detail < 0.46) {
          b.box(height, height + 1, w + 0.9, d + 1, 7)
          b.box(height + 1, height + 3, 7, 9, 5, -w * 0.26, d * 0.2)
        }
      }
    }
  }
  landmarks()
  neighborhoods()
  return { blocks, xyz, uv, surfaces, lights }
}

// Three spatial batches for frustum culling, one for custom architecture,
// and a single points pass for beacons and crown lighting.
export function createManhattan(sky, river, mobile = false) {
  const { blocks, xyz, uv, surfaces, lights } = district(mobile)
  const group = new THREE.Group()
  group.name = 'Manhattan'
  group.position.y = river
  const material = facadeMaterial(sky)
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3()
  // Keep each broad ground slab first so it cannot hold the entire
  // district in the draw. Other lots are ordered away from the centre.
  const extent = ([x, , , width]) => width > 1000 ? 0 : Math.abs(x)
  for (const batch of blocks) {
    if (batch !== blocks[1]) batch.sort((a, b) => extent(a) - extent(b))
    const cube = new THREE.BoxGeometry()
    // The whole apartment and the reflected eye fit on one side of
    // each distant block. Rotate the footprint by quarter turns to draw
    // just the two facing walls and roof, preserving world-space UVs.
    const ids = Array.from(cube.index.array)
    cube.clearGroups()
    cube.setIndex([...ids.slice(0, 6), ...ids.slice(12, 18), ...ids.slice(24, 30)])
    const meta = new THREE.InstancedBufferAttribute(new Float32Array(batch.length * 4), 4)
    cube.setAttribute('building', meta)
    const mesh = new THREE.InstancedMesh(cube, material, batch.length)
    mesh.name = 'Manhattan blocks'
    batch.forEach(([x, y, z, w, h, d, yaw, style, seed], i) => {
      const localX = -x * Math.cos(yaw) + z * Math.sin(yaw)
      const localZ = -x * Math.sin(yaw) - z * Math.cos(yaw)
      if (localX < 0 && localZ < 0) yaw += Math.PI
      else if (localX < 0 || localZ < 0) {
        yaw += localX < 0 ? -Math.PI / 2 : Math.PI / 2
        const swap = w
        w = d
        d = swap
      }
      matrix.makeRotationY(yaw).scale(scale.set(w, h, d)).setPosition(x, y, z)
      mesh.setMatrixAt(i, matrix)
      meta.setXYZW(i, style, seed, w, h)
    })
    mesh.computeBoundingBox()
    mesh.computeBoundingSphere()
    trimTowers(mesh)
    group.add(mesh)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('building', new THREE.Float32BufferAttribute(surfaces, 4))
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  // Retain a face only if some eye in the apartment or the river
  // reflection can see its front. This bounding volume includes the full
  // room, both cameras and slack for changes to eye height or position.
  const { position, normal } = geometry.attributes
  const ids = []
  for (let i=0; i<position.count; i+=3) {
    const x=normal.getX(i), y=normal.getY(i), z=normal.getZ(i)
    const nearest = 12*Math.abs(x) + (Math.abs(river)+6)*Math.abs(y) + 16*Math.abs(z)
    const plane = x*position.getX(i) + y*position.getY(i) + z*position.getZ(i)
    if (plane <= nearest+.01) ids.push(i,i+1,i+2)
  }
  geometry.setIndex(ids)
  const featured = new THREE.Mesh(geometry, material)
  trimCoast(featured)
  featured.name = 'Manhattan landmarks'
  group.add(featured, cityLights(sky, lights))
  return group
}
