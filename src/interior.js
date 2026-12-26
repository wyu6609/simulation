import { surfaceMaps } from './surfaceMaps.js'
import * as THREE from 'three'
import { buildFios } from './fios.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { finishCode, finishFurniture, subwayTile } from './furnitureMaterial.js'
import { bedroom, bed, bedside } from './bedroomLayout.js'
import { createBedroom } from './bedroom.js'
import { createDesktop } from './bedroomDesk.js'
import { createBathroom } from './bathroom.js'
import { slidingPane } from './tub.js'
import { bathroomDoorX, createBedroomPocket, createPocket, drawBedroomPocket, drawPocket } from './pocket.js'
import { createCatPole } from './catPole.js'
import { createFloor } from './floor.js'
import { layout } from './entryLayout.js'
import { addCatStation } from './catStation.js'
import { createClock } from './clock.js'
import { addHallDecor } from './hallDecor.js'
import { islandSeat, stoolLeg, stoolFootrest } from './island.js'

// Reuse these untextured templates for the architecture and the moving parts.
// Only the beveled boxes share normals across faces. Keep the ordinary box's
// hard edges and the icosahedron's flat faces intact.
const cube = new THREE.BoxGeometry()
const underside = new THREE.PlaneGeometry().rotateX(Math.PI / 2)
const poly = new THREE.IcosahedronGeometry(1, 0)
const sphere = mergeVertices(new THREE.SphereGeometry(1, 10, 6).deleteAttribute('uv'))
const rounded = mergeVertices(new THREE.BoxGeometry(1, 1, 1, 3, 3, 3)
  .deleteAttribute('uv').deleteAttribute('normal'))
const unlitCube = mergeVertices(new THREE.BoxGeometry().deleteAttribute('uv').deleteAttribute('normal'))

// These untextured cylinders need neither a UV seam nor one center vertex
// per cap triangle. Share each ring, keeping the cap normals hard at the rim.
function cylinderTemplate(ratio, sides, openEnded) {
  const positions = [], normals = [], indices = []
  const slope = 1 - ratio
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2
    const x = Math.sin(angle), z = Math.cos(angle)
    positions.push(x * ratio, 0.5, z * ratio, x, -0.5, z)
    normals.push(x, slope, z, x, slope, z)
    const a = i * 2, b = ((i + 1) % sides) * 2
    indices.push(a, a + 1, b, a + 1, b + 1, b)
  }
  if (!openEnded) {
    const rim = 2 * sides
    positions.push(...positions)
    for (let i = 0; i < sides; i++) normals.push(0, 1, 0, 0, -1, 0)
    for (let i = 1; i < sides - 1; i++) {
      const a = rim + 2 * i
      indices.push(rim, a, a + 2, rim + 1, a + 3, a + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(indices)
  return geometry
}

export function createGraniteMaps() {
  // One small mipmapped tile for all the worktops. Keep its seed independent
  // of the plants and other scattered props.
  const size = 128
  const pixels = new Uint8Array(size * size * 4)
  let seed = 735
  for (let i = 0; i < pixels.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const fleck = seed >>> 24
    const value = (fleck < 46 ? 33 : fleck > 212 ? 189 : 129) + ((seed >>> 16) & 63)
    pixels[i] = value + 3
    pixels[i + 1] = value + 2
    pixels[i + 2] = value
    // Smoother quartz and rougher dark inclusions share the albedo lookup.
    pixels[i + 3] = 123 - (value >> 2)
  }
  const map = new THREE.DataTexture(pixels, size, size)
  map.name = 'granite-albedo'
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return { map }
}

function graniteMaterial(geometry) {
  // Project in meters across the whole slab so the grain continues past
  // the basin cutout and folds down over the front and side faces.
  const { position } = geometry.attributes
  const uv = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2)
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    uv.setXY(i, (position.getX(i) - y) / 0.88, (position.getZ(i) - y) / 0.88)
  }
  geometry.setAttribute('uv', uv)
  const surface = new THREE.MeshPhysicalMaterial({
    ...surfaceMaps('granite',createGraniteMaps), vertexColors: true, clearcoat: .2, clearcoatRoughness: .39,
  })
  surface.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 granite = texture2D(map,vMapUv);
      diffuseColor.rgb *= granite.rgb;
    `).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * (.2 + .77 * granite.a);')
  }
  return surface
}

// Local units are meters. Coordinates at a wall refer to the finished interior face.
// Keep static solids in spatial batches so out-of-view rooms can be culled.
// The clocks still index one shared light mesh. Transparent quads retain
// their original order and never get sorted separately by room.
function builder(scene, solid, { fixtures, decals = false } = {}) {
  const batches = new Map()
  let area = 'Apartment'
  function zone(name) {
    area = name
  }
  const geoCache = new Map()
  const pos = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const normalMatrix = new THREE.Matrix3()
  const color = new THREE.Color()
  const matrix = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const delta = new THREE.Vector3()
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  const shade = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Flat contact and spill patches have mixed winding but no glass volume.
    forceSinglePass: decals,
  })
  function batch(material) {
    const name = material === solid ? area : material === glow ? 'Light fixtures' : 'Contact shadows'
    if (!batches.has(name)) batches.set(name, { material, xyz: [], rgb: [], n: [], ix: [], finishes: [], switches: {} })
    return batches.get(name)
  }
  function dim(data, name, start, r, g, b) {
    if (fixtures && name) (data.switches[name] ??= []).push(start, r, g, b)
  }
  function add(g, c, x, y, z, sx, sy, sz, rotation, material = solid, radius = 0, light) {
    const data = batch(material)
    const first = data.xyz.length / 3
    if (!rotation) quat.identity()
    else if (rotation !== quat) quat.setFromEuler(new THREE.Euler(...rotation))
    color.set(c)
    if (!radius) {
      matrix.compose(pos.set(x, y, z), quat, delta.set(sx, sy, sz))
      if (material === solid) normalMatrix.getNormalMatrix(matrix)
    }
    const p = g.attributes.position,
      n = g.attributes.normal
    const code = material === solid && finishCode(area, c, sx, sy, sz)
    if (code) data.finishes.push([first, p.count, code])
    for (let i = 0; i < p.count; i++) {
      pos.fromBufferAttribute(p, i)
      if (radius) {
        // Three subdivisions give a narrow beveled rim independent of aspect ratio.
        let a = Math.sign(pos.x) * (sx * 0.5 - radius)
        let b = Math.sign(pos.y) * (sy * 0.5 - radius)
        let d = Math.sign(pos.z) * (sz * 0.5 - radius)
        normal
          .set(
            Math.abs(pos.x) > 0.49 ? Math.sign(pos.x) : 0,
            Math.abs(pos.y) > 0.49 ? Math.sign(pos.y) : 0,
            Math.abs(pos.z) > 0.49 ? Math.sign(pos.z) : 0,
          )
          .normalize()
        pos.set(a, b, d).addScaledVector(normal, radius).applyQuaternion(quat)
        pos.x += x
        pos.y += y
        pos.z += z
        normal.applyQuaternion(quat)
      } else {
        pos.applyMatrix4(matrix)
        if (material === solid) normal.fromBufferAttribute(n, i).applyNormalMatrix(normalMatrix)
      }
      data.xyz.push(pos.x, pos.y, pos.z)
      // Static Lambert normals are unit vectors. WebGL decodes the signed
      // shorts back to floats, while unlit fixtures need no normals at all.
      if (material === solid) {
        data.n.push(Math.round(normal.x * 32767), Math.round(normal.y * 32767), Math.round(normal.z * 32767))
      }
      // Bake indirect light into the static batch. Small fixtures don't
      // need another light per pixel on every mobile frame.
      const { x: px, y: py, z: pz } = pos
      const k = material === glow ? 1 : 1 - 0.21 * Math.max(0, 1 - py * 4)
      let spill = 0, circuit
      if (material === solid) {
        if (pz > 6.7 && px < 3.4) {
          circuit = 'kitchen'
          // The light strip under the cabinets washes down the tile.
          spill = 0.23 * Math.max(0, 1 - Math.abs(py - 1.5))
          if (pz > 7.1 && py < 1.63) spill += 0.72 * Math.max(0, py - 0.86)
        } else if (px > 5.01 && pz > 4.36) {
          circuit = 'bath'
          const dz = Math.abs(pz - 5.87) - 0.56
          spill = 0.12 + 0.63 * Math.max(0, 1 - (7.32 - px) ** 2 - dz * dz - (py - 1.65) ** 2)
        } else if (px < -2 && pz > 3.1) {
          circuit = 'reading'
          spill = 0.6 * Math.max(0, 1 - 0.55 * ((px + 3.11) ** 2 + (pz - 4.91) ** 2 + (py - 1.55) ** 2))
        } else if (px > bedroom.left && pz > 2.6 && pz <= bedroom.back) {
          circuit = px < bed.x ? 'bedLeft' : 'bedRight'
          const dx = Math.abs(px - bed.x) - bedside.offset
          const distanceSq = dx ** 2 + (pz - bedside.z) ** 2 + (py - bedside.height) ** 2
          spill = 0.75 * Math.max(0, 1 - 0.75 * distanceSq)
        }
        if (spill > 0.002 && area !== 'Litter trays') {
          const base = circuit === 'bath' ? k * 0.56 : k
          dim(data, circuit, data.rgb.length, color.r * base, color.g * base, color.b * base)
        }
      } else if (typeof light === 'string') {
        dim(data, light, data.rgb.length, 0.19, 0.17, 0.153)
      }
      data.rgb.push(color.r * (k + spill), color.g * (k + 0.61 * spill), color.b * (k + 0.21 * spill))
    }
    if (g.index) for (const i of g.index.array) data.ix.push(first + i)
    else for (let i = 0; i < p.count; i++) data.ix.push(first + i)
    return first
  }
  const panel = new THREE.PlaneGeometry().rotateY(Math.PI)
  const led = (x, y, z, w, h) => add(panel, 0x91efdf, x, y, z, w, h, 1, null, glow)
  function box(c, x, y, z, w, h, d, r = 0, rot, lit) {
    const radius = Math.min(r, 0.49 * w, 0.49 * h, 0.49 * d)
    add(
      radius ? rounded : lit ? unlitCube : cube,
      c,
      x,
      y,
      z,
      w,
      h,
      d,
      rot,
      lit ? glow : solid,
      radius,
      lit,
    )
  }
  function ball(c, x, y, z, w, h, d, rot, faceted = false) {
    add(faceted ? poly : sphere, c, x, y, z, w, h, d, rot)
  }
  function cyl(c, x, y, z, radius, h, ratio = 1, rot, lit, sides = 12, openEnded = false) {
    const key = ratio + '/' + sides + '/' + openEnded
    if (!geoCache.has(key)) geoCache.set(key, cylinderTemplate(ratio, sides, openEnded))
    add(geoCache.get(key), c, x, y, z, radius, h, radius, rot, lit ? glow : solid, 0, lit)
  }
  function rod(c, a, b, r, sides = 8) {
    delta.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const length = delta.length()
    quat.setFromUnitVectors(up, delta.normalize())
    cyl(c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r, length, 1, quat, false, sides)
  }
  // Soft contact shadows and light spilling from fixtures.
  function shadeVertex(data, point, alpha, light) {
    data.xyz.push(...point)
    if (light && alpha) dim(data, light, data.rgb.length + 1, color.g, color.b, 0)
    data.rgb.push(color.r, color.g, color.b, alpha)
  }
  function quad(c, a, b, d, e, aa, ab = aa, ad = aa, ae = aa, light) {
    const data = batch(shade)
    const i = data.xyz.length / 3
    color.set(c)
    shadeVertex(data, a, aa, light)
    shadeVertex(data, b, ab, light)
    shadeVertex(data, d, ad, light)
    data.ix.push(i, i + 1, i + 2)
    if (a === e) return // A radial glow is a triangle fan.
    shadeVertex(data, e, ae, light)
    data.ix.push(i, i + 2, i + 3)
  }
  function shadow(x, z, w, d, y = 0.002, alpha = 0.42, spread = 0.17, c = 0x26152d, light) {
    const l = x - w / 2,
      r = x + w / 2,
      f = z - d / 2,
      b = z + d / 2,
      s = spread
    const inner = [
      [l, y, f],
      [r, y, f],
      [r, y, b],
      [l, y, b],
    ]
    const outer = [
      [l - s, y, f - s],
      [r + s, y, f - s],
      [r + s, y, b + s],
      [l - s, y, b + s],
    ]
    // The four feathered edges share the center rectangle and outer corners.
    const data = batch(shade)
    const start = data.xyz.length / 3
    color.set(c)
    for (const point of inner) shadeVertex(data, point, alpha, light)
    for (const point of outer) shadeVertex(data, point, 0, light)
    data.ix.push(start, start + 1, start + 2, start, start + 2, start + 3)
    for (let i = 0; i < 4; i++) {
      const a = start + i, b = start + (i + 1) % 4
      data.ix.push(a, b, b + 4, a, b + 4, a + 4)
    }
  }
  function finish() {
    let lightColors, structure
    for (const [name, data] of batches) {
      const { material } = data
      const g = new THREE.BufferGeometry()
      g.setIndex(data.ix)
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.xyz, 3))
      const circuits = Object.entries(data.switches)
      // Clock and fixture updates write linear floats directly. Keep their
      // buffers and any overbright baked lighting at full range.
      if (material === solid && !circuits.length && data.rgb.every(v => v >= 0 && v <= 1)) {
        for (let i = 0; i < data.rgb.length; i++) data.rgb[i] = Math.round(data.rgb[i] * 65535)
        g.setAttribute('color', new THREE.Uint16BufferAttribute(data.rgb, 3, true))
      } else {
        g.setAttribute('color', new THREE.Float32BufferAttribute(data.rgb, material === shade ? 4 : 3))
      }
      for (const [key, changes] of circuits) fixtures.bind(key, g.attributes.color, changes)
      if (material === glow) lightColors = g.attributes.color
      if (data.n.length) g.setAttribute('normal', new THREE.Int16BufferAttribute(data.n, 3, true))
      g.computeBoundingBox()
      const surface = name === 'Granite counters' ? graniteMaterial(g)
        : name === 'Subway tile' ? subwayTile(g) : material
      const mesh = new THREE.Mesh(g, surface)
      mesh.name = name
      finishFurniture(mesh, data.finishes)
      mesh.receiveShadow = material === solid
      mesh.matrixAutoUpdate = false
      if (name === 'Apartment') structure = mesh
      if (material === solid && mesh !== structure) {
        mesh.castShadow = true
        structure.add(mesh)
      } else scene.add(mesh)
    }
    return lightColors
  }
  return { add, box, ball, cyl, rod, shadow, quad, led, glow, zone, finish }
}

// Update just the segment colors in the existing light fixture batch.
function connectClocks(clock, segments, colors) {
  const on = new THREE.Color(0x91efdf)
  const off = new THREE.Color(0x222734)
  // Standard seven-segment labels, clockwise from the top with G in the middle.
  const numerals = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg']
  clock.onMinute((time) => {
    const digits = time.replace(/\D/g, '').padStart(4)
    for (const { column, label, first } of segments) {
      const color = numerals[digits[column]]?.includes(label) ? on : off
      for (let i = first; i < first + 4; i++) color.toArray(colors.array, i * 3)
    }
    // A switch can update this same buffer before the next render.
    const first = segments[0].first
    colors.addUpdateRange(first * 3, (segments.at(-1).first + 4 - first) * 3)
    colors.needsUpdate = true
  })
}

export function createInterior(scene, clock = createClock(), pocket = createPocket(), fixtures, bedroomPocket = createBedroomPocket()) {
  // Scope the shared finish to this apartment and its independent transforms.
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true })
  const draw = builder(scene, solid, { fixtures, decals: true })
  function movable(parent, name, build) {
    const group = new THREE.Group()
    group.name = name
    const part = builder(group, solid)
    build(part)
    part.finish()
    for (const mesh of group.children) mesh.name = name + (mesh.material.transparent ? ' glass' : ' frame')
    parent.add(group)
    return group
  }
  const { add, box, ball, cyl, rod, quad, shadow, led, zone, finish } = draw
  const obstacles = []
  const block = (x, z, w, d) => obstacles.push({ x, z, w, d })
  let seed = 481
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pick = (arr) => arr[Math.floor(random() * arr.length)]
  const pi = Math.PI
  const ink = 0x2b2636,
    charcoal = 0x414052,
    brass = 0xc79053,
    honey = 0xcd8855
  const walnut = 0x834930,
    teak = 0xa76540,
    dark = 0x512f2e,
    sand = 0xd3aa7d
  const cream = 0xffe8c2,
    white = 0xfff2d7,
    stone = 0xdbcbb8,
    sage = 0x6d9287
  const moss = 0x3d6056,
    rust = 0xc85635,
    gold = 0xf3ac45,
    peach = 0xe69066
  const greens = [0x325344, 0x4e7650, 0x729855, 0x91b55f, 0x28574b]
  const spines = [rust, cream, gold, sage, ink, 0x7e4672, 0x358498, honey]
  const glowing = (x, y, z, w, h, d, c = 0xffdd99) => box(c, x, y, z, w, h, d, 0, null, 'kitchen')
  function wallGlow(x, y, z, w, h, c, alpha, light) {
    const center = [x, y, z]
    const point = (t) => [x, y + h * Math.cos((t * pi) / 10), z + w * Math.sin((t * pi) / 10)]
    for (let i = 0; i < 20; i++) {
      quad(c, center, point(i), point(i + 1), center, alpha, 0, 0, alpha, light)
    }
  }
  function plant(x, y, z, s, color = rust, { cyl, rod, ball } = draw) {
    cyl(color, x, y + 0.115 * s, z, 0.102 * s, 0.23 * s, 1.36)
    cyl(color, x, y + 0.21 * s, z, 0.145 * s, 0.048 * s)
    cyl(dark, x, y + 0.236 * s, z, 0.125 * s, 0.008 * s)
    for (let i = 0; i < 14; i++) {
      const yaw = i * 2.4
      const r = s * (0.06 + random() * 0.15)
      const dx = Math.sin(yaw) * r,
        dz = Math.cos(yaw) * r
      const h = s * (0.33 + random() * 0.31)
      rod(greens[1], [x, y + 0.23 * s, z], [x + dx, y + h, z + dz], 0.007 * s, 5)
      ball(
        pick(greens),
        x + dx,
        y + h,
        z + dz,
        0.086 * s,
        0.156 * s,
        0.048 * s,
        [1.1 * random(), yaw, 0, 'YXZ'],
        true,
      )
    }
  }
  // Framed pixel prints, built from horizontal runs to stay sharp at any zoom.
  const printPanels = []
  function print(x, y, z, w, h, dir, kind) {
    const panel = new THREE.Matrix4().makeRotationY(dir * pi / 2)
    panel.scale(new THREE.Vector3(w-.049, h-.049, 1))
    printPanels.push(panel.setPosition(x + .034 * dir, y, z))
    // The backing and frame provide the depth. Only the exposed face of
    // each run of ink needs to be drawn.
    const ink = new THREE.PlaneGeometry().rotateY(dir * Math.PI / 2)
    box(dark, x, y, z, 0.048, h, w, 0.009)
    box(cream, x + 0.025 * dir, y, z, 0.008, h - 0.044, w - 0.044)
    const nx = 40,
      ny = 46
    const dx = (w - 0.118) / nx,
      dy = (h - 0.13) / ny
    const night = kind === 1
    const palette = kind === 3
      ? [0xd3ded3, 0xe1e1c8, 0xede3c1, 0xf9dea6, 0xffcd8b, 0x7da097, 0x486d67, 0x2b4848]
      : night
        ? [0x293050, 0x504c80, 0xa66685, 0xe78b84, 0xfbb77e, 0x654464, 0x3b3653, 0x212c3e]
        : [0xf29c71, 0xf8ab78, 0xffbc79, 0xffcd87, 0xffd791, 0xd0664c, 0x994354, 0x493152]
    const sx = night ? 25 : 13
    function pixel(i, j) {
      const u = Math.abs(i - 19.5)
      if (kind === 2) {
        // black cat in a field of stars
        if (u < 1 && j === 28) return 2
        if (Math.abs(u - 5.5) < 3 && Math.abs(j - 24) < 2) return u === 5.5 ? 7 : 8
        if ((u / 13) ** 2 + ((j - 25) / 10) ** 2 < 1 || (u < 10 && j > 29)) return 7
        if (u > 6 && u < 13 && j >= 10 + (12.5 - u) * 1.25 && j < 25) return 7
        if (u >= 10 && u < 18 && [28, 30].includes(j)) return 7
        if ((i - 20) ** 2 + (j - 21) ** 2 < 17 ** 2) return 4
        return j > 36 ? 5 : 6
      }
      if (j > 36 - Math.sin(i * 0.15 + kind) * 3 - Math.abs(i - 22) * 0.19) return 7
      if (j > 26 && j < 32 && (i + j * 3) % 17 < 5) return 4
      if (j > 24) return 5
      if (j > 22 - Math.cos(i * 0.27 + kind) * 2 - Math.abs(i - sx) * 0.33) return 6
      if (j > 19 - Math.sin(i * 0.31 - kind) * 2 - Math.abs(i - sx) * 0.29) return 5
      if ((i - sx) ** 2 + (j - 14) ** 2 < 51) return 8
      if (night && (i * 17 + j * 31) % 101 < 2) return 8
      return Math.min(4, Math.floor(j / 4))
    }
    for (let j = 0; j < ny; j++) {
      let i = 0
      while (i < nx) {
        const k = pixel(i, j),
          start = i
        while (i < nx && pixel(i, j) === k) i++
        add(
          ink,
          k === 8 ? white : palette[k],
          x + 0.032 * dir,
          y + dy * (ny / 2 - j - 0.5),
          z + dir * dx * ((i + start - nx) / 2),
          1,
          dy + 0.0001,
          (i - start) * dx + 0.0001,
        )
      }
    }
  }
  const plaster = 0xeee9df, whiteTrim = 0xf8f7f1, ceiling = 0xfbf9f2
  const nickel = 0xa2a5a9, oak = 0xb78c64, oat = 0xdac7aa, linen = 0xf4eee1, olive = 0x829281
  const walls = []
  function wall(x, z, w, d, c = plaster, height = 2.85, pocket = false) {
    walls.push({ x, z, w, d })
    if (pocket) {
      // Two finished faces around the sliding panel behind the cat pole.
      for (const side of [-1, 1]) {
        box(c, x + side * 0.042, height * 0.5, z, 0.016, height, d)
        box(whiteTrim, x + side * 0.057, 0.062, z, 0.019, 0.124, d)
      }
      box(dark, x, height * 0.5, 0.45, 0.07, height, 0.9)
    } else {
      box(c, x, height * 0.5, z, w, height, d)
      box(whiteTrim, x, 0.062, z, w + 0.033, 0.124, d + 0.033)
    }
    if (height > 2.8) box(whiteTrim, x, 2.816, z, w + 0.025, 0.067, d + 0.025)
    block(x, z, w, d)
    const u = w > d ? 1 : 0,
      v = 1 - u
    const sx = x + (x < 0 ? 1 : -1) * v * (w / 2 + 0.002)
    const sz = z - u * (d / 2 + 0.002)
    const edge = (side, y) => [sx + (side * u * w) / 2, y, sz + (side * v * d) / 2]
    for (const [bottom, top] of [
      [0.118, 0.63],
      [2.797, 2.48],
    ]) {
      quad(0x53454b, edge(-1, bottom), edge(1, bottom), edge(1, top), edge(-1, top), 0.13, 0.13, 0, 0)
    }
  }
  createFloor(scene, random)
  // Only the bottom face is visible beneath the slab. Keep its original
  // winding, height and footprint across all five adjoining sections.
  const lid = (x, z, w, d) => add(underside, ceiling, x, 2.85, z, w, 1, d)
  lid(1.775, 3.8, 10.35, 7.6)
  lid((6.95 + bedroom.right) / 2, bedroom.back / 2, bedroom.right - 6.95, bedroom.back)
  wall(-3.46, 3.8, 0.12, 7.6)
  // Keep the kitchen footprint. The corridor widens into a separate foyer
  // with space for the shoe closet beyond the end of the counter.
  const { landingLeft, landingRight, kitchenBack, bathBack, exitWall, exitX, closetZ } = layout
  const depth = exitWall - kitchenBack
  const extension = bathBack - kitchenBack
  lid(7.15, 5.915, 0.4, 3.37)
  lid(exitX, kitchenBack + depth / 2, landingRight - landingLeft, depth)
  box(dark, 6.185, -0.04, kitchenBack + extension / 2, 2.33, 0.072, extension)
  lid(6.185, kitchenBack + extension / 2, 2.33, extension)
  wall(0.05, 7.66, 6.9, 0.12)
  wall(6.245, bathBack + 0.06, 2.45, 0.12)
  wall(exitX, exitWall + 0.06, landingRight - landingLeft, 0.12)
  const recessStart = closetZ - 0.90, recessEnd = closetZ + 0.90
  wall(landingLeft - 0.06, (kitchenBack + recessStart) / 2, 0.12, recessStart - kitchenBack)
  wall(landingLeft - 0.06, (recessEnd + exitWall) / 2, 0.12, exitWall - recessEnd)
  box(plaster, landingLeft - 0.06, 2.595, closetZ, 0.12, 0.51, 1.8)
  box(whiteTrim, landingLeft, 2.816, closetZ, 0.025, 0.067, 1.8)
  // Reserve the full door sweep, even while the reach-in is shut.
  block(landingLeft + 0.075, closetZ, 0.35, 1.8)
  zone('Cat feeding station')
  addCatStation(draw, block)
  zone('Apartment')
  wall(3.45, 1.125, 0.1, 2.25, plaster, 2.26, true)
  wall(3.45, 4.085, 0.1, 1.07, plaster, 2.26)
  wall(3.45, 6.99, 0.1, 1.22, plaster, 2.26)
  wall(bedroom.right + 0.06, bedroom.back / 2, 0.12, bedroom.back)
  wall(7.41, (4.23 + bathBack) / 2, 0.12, bathBack - 4.23, 0xf6f5ee)
  wall((bedroom.left + bedroom.right) / 2, bedroom.back + 0.06, bedroom.right - bedroom.left, 0.12)
  // The foyer connects the kitchen aisle to the bath behind the bedroom.
  // Leave a 1.06 m entry clear between the two returns of the bathroom wall.
  wall(bathroomDoorX, 4.905, 0.12, 1.11, plaster)
  const { laundryZ, laundryWidth, laundrySweep } = layout
  const start = laundryZ - laundryWidth / 2, end = laundryZ + laundryWidth / 2
  wall(bathroomDoorX, (6.52 + start) / 2, 0.12, start - 6.52)
  wall(bathroomDoorX, (end + exitWall) / 2, 0.12, exitWall - end)
  box(plaster, bathroomDoorX, 2.595, laundryZ, 0.12, 0.51, laundryWidth)
  box(whiteTrim, landingRight, 2.816, laundryZ, 0.025, 0.067, laundryWidth)
  // Keep both people and returning cats clear of the full bi-fold sweep.
  block(landingRight - laundrySweep / 2, laundryZ, laundrySweep, laundryWidth)
  box(plaster, bathroomDoorX, 2.555, 5.99, 0.12, 0.59, 1.06)
  for (const z of [5.45, 6.53]) box(whiteTrim, bathroomDoorX, 1.14, z, 0.18, 2.28, 0.08, 0.008)
  box(whiteTrim, bathroomDoorX, 2.255, 5.99, 0.18, 0.09, 1.16, 0.008)
  box(stone, bathroomDoorX, 0.009, 5.99, 0.155, 0.018, 1.06)
  movable(scene, 'Bathroom door', drawPocket)
  obstacles.push(pocket.obstacle)
  block((bedroom.right - 3.4) / 2, -0.05, bedroom.right + 3.4, 0.1)
  box(plaster, 3.45, 2.555, 3.8, 0.1, 0.59, 7.6)
  box(whiteTrim, 3.45, 2.816, 3.8, 0.125, 0.067, 7.6)
  quad(
    0x53454b,
    [3.398, 2.797, 2.25],
    [3.398, 2.797, 3.55],
    [3.398, 2.48, 3.55],
    [3.398, 2.48, 2.25],
    0.13,
    0.13,
    0,
    0,
  )
  for (const x of [3.395, 3.505]) box(whiteTrim, x, 1.14, 2.23, 0.04, 2.28, 0.076, 0.006)
  box(whiteTrim, 3.45, 1.14, 3.57, 0.15, 2.28, 0.076, 0.009)
  box(whiteTrim, 3.45, 2.25, 2.9, 0.15, 0.086, 1.42, 0.009)
  box(0x746e65, 3.45, 2.202, 2.9, 0.053, 0.012, 1.26)
  box(oak, 3.45, 0.009, 2.9, 0.15, 0.015, 1.3)
  movable(scene, 'Bedroom door', drawBedroomPocket)
  obstacles.push(bedroomPocket.obstacle)
  zone('Lounge')
  block(-2.91, 2.32, 0.94, 2.35)
  wallGlow(-3.397, 0.526, 2.299, 1.64, 0.682, 0x291a38, 0.57)
  shadow(-2.91, 2.32, 0.89, 2.24, 0.002, 0.59, 0.2)
  for (const z of [1.29, 3.35]) for (const x of [-3.23, -2.56]) cyl(dark, x, 0.09, z, 0.039, 0.18, 1.25)
  box(0xb0997f, -2.91, 0.235, 2.32, 0.94, 0.225, 2.34, 0.065)
  box(oak, -2.91, 0.157, 2.32, 0.95, 0.055, 2.28, 0.02)
  box(0xb0997f, -3.28, 0.59, 2.32, 0.19, 0.64, 2.29, 0.06)
  for (let i = -1; i <= 1; i++) {
    const z = 2.32 + i * 0.665
    box(0xe1d1b8, -2.83, 0.383, z, 0.805, 0.154, 0.66, 0.063)
    box(oat, -3.15, 0.695, z, 0.24, 0.56, 0.663, 0.078, [0, 0, 0.135])
    for (const sign of [-1, 1]) ball(0xad987f, -3.028, 0.647, z + sign * 0.142, 0.014, 0.018, 0.018)
  }
  for (const side of [-1, 1]) {
    const z = 2.32 + side * 1.082
    box(oat, -2.91, 0.46, z, 0.95, 0.442, 0.178, 0.061)
    if (side === 1) {
      box(olive, -2.956, 0.637, z - 0.238, 0.224, 0.39, 0.415, 0.085, [-0.32, 0, 0.25])
    } else {
      box(0xa5b098, -2.845, 0.742, z, 0.408, 0.152, 0.334, 0.068, [-0.08, 0.06, -0.027])
    }
  }
  box(linen, -2.687, 0.483, 3.009, 0.517, 0.051, 0.442, 0.023)
  box(linen, -2.424, 0.341, 3.009, 0.04, 0.3, 0.442, 0.012)
  for (let i = 0; i < 10; i++) {
    const z = 2.82 + i * 0.042
    box(sand, -2.423, 0.176, z, 0.019, 0.058, 0.012)
    if (i % 3 === 1) {
      box(olive, -2.402, 0.342, z, 0.004, 0.282, 0.019)
      box(olive, -2.677, 0.51, z, 0.512, 0.003, 0.019)
    }
  }
  print(-3.368, 1.72, 1.845, 0.827, 0.978, 1, 0)
  print(-3.368, 1.72, 2.804, 0.827, 0.978, 1, 1)
  function catTree(z, side) {
    const x = -2.916
    shadow(x, z, 0.61, 0.62)
    block(x, z, 0.69, 0.68)
    box(sand, x, 0.047, z, 0.67, 0.091, 0.64, 0.025)
    box(cream, x, 0.276, z, 0.52, 0.412, 0.509, 0.053)
    cyl(dark, x + 0.263, 0.254, z, 0.146, 0.01, 1, [0, 0, pi / 2])
    cyl(ink, x + 0.27, 0.252, z, 0.129, 0.01, 1, [0, 0, pi / 2])
    box(sand, x, 0.493, z, 0.57, 0.055, 0.574, 0.022)
    function post(dx, dz, lo, hi) {
      cyl(0xd5ac75, x + dx, (lo + hi) / 2, z + dz, 0.052, hi - lo)
      for (let y = lo + 0.03; y < hi; y += 0.041)
        cyl(0xb78550, x + dx, y, z + dz, 0.053, 0.007, 1, null, false, 8)
    }
    post(-0.1, -side * 0.119, 0.51, 1.322)
    post(0.123, side * 0.162, 0.51, 0.924)
    box(cream, x + 0.072, 0.93, z + side * 0.124, 0.54, 0.075, 0.388, 0.026)
    const top = side === 1 ? 1.344 : 1.62
    if (top > 1.4) {
      box(cream, x - 0.056, 1.28, z - 0.139, 0.48, 0.056, 0.382, 0.02)
      post(-0.1, -side * 0.119, 1.3, 1.62)
    }
    cyl(sand, x - 0.073, top, z - side * 0.093, 0.259, 0.123, 1.09)
    cyl(cream, x - 0.073, top + 0.061, z - side * 0.093, 0.235, 0.016)
    const tz = z - side * 0.206
    rod(dark, [x + 0.139, top - 0.04, tz], [x + 0.139, top - 0.296, tz], 0.004)
    ball(rust, x + 0.139, top - 0.312, tz, 0.043, 0.053, 0.043)
  }
  catTree(0.618, 1)
  catTree(4.02, -1)
  zone('Cat pole')
  createCatPole({ box, cyl, rod, ball, shadow, block })
  zone('Apartment')
  print(landingRight - 0.032, 1.58, 7.88, 0.71, 0.88, -1, 3)
  addHallDecor(scene,box)
  // Matching white two-panel entry with a brushed metal lever and peephole.
  const entry = exitX
  box(0x766e63, entry, 1.148, exitWall - 0.029, 1.268, 2.296, 0.07)
  for (const side of [-1, 1]) box(whiteTrim, entry + side * 0.615, 1.148, exitWall - 0.09, 0.067, 2.296, 0.075)
  box(whiteTrim, entry, 2.265, exitWall - 0.09, 1.165, 0.062, 0.075)
  box(whiteTrim, entry, 1.112, exitWall - 0.072, 1.15, 2.224, 0.034)
  for (const [y, h] of [[0.53, 0.76], [1.55, 1.06]]) {
    box(0xc9c6bd, entry, y, exitWall - 0.091, 0.868, h, 0.006)
    box(whiteTrim, entry, y + 0.004, exitWall - 0.095, 0.837, h - 0.031, 0.006)
  }
  cyl(nickel, entry - 0.47, 1.023, exitWall - 0.118, 0.06, 0.049, 1, [pi / 2, 0, 0])
  cyl(ink, entry, 1.547, exitWall - 0.104, 0.017, 0.04, 1, [pi / 2, 0, 0])
  box(nickel, entry - 0.414, 1.023, exitWall - 0.156, 0.174, 0.028, 0.064, 0.01)
  // Frosted flush mounts. Feather the light into the existing static batch.
  const mounts = [[4.2, 5.16], [4.2, 6.89], [exitX, kitchenBack + 0.7], [exitX, exitWall - 1.06]]
  for (const [entry, z] of mounts) {
    cyl(nickel, entry, 2.831, z, 0.166, 0.038)
    cyl(0xffe4ae, entry, 2.788, z, 0.124, 0.049, 1.225, null, true, 16, true)
    cyl(0xfff4d6, entry, 2.75, z, 0.061, 0.027, 2.035, null, true, 16)
    for (const [y, alpha] of [[2.847, 0.58], [0.003, 0.12]]) {
      const center = [entry, y, z]
      const rim = i => [entry + 0.68 * Math.cos(i * pi / 8), y, z + 0.77 * Math.sin(i * pi / 8)]
      for (let i = 0; i < 16; i++) quad(0xffcb7c, center, rim(i), rim(i + 1), center, alpha, 0, 0, alpha)
    }
  }
  // Kitchen-side rocker, clear of the countertop and the foyer.
  box(white, 3.39, 1.212, 6.639, 0.021, 0.151, 0.099, 0.005)
  box(stone, 3.373, 1.212, 6.639, 0.018, 0.086, 0.047, 0.003, [0, 0, 0.11])
  // Reading light
  zone('Lounge')
  block(-3.111, 4.91, 0.398, 0.413)
  shadow(-3.111, 4.91, 0.238, 0.275)
  cyl(ink, -3.111, 0.037, 4.91, 0.176, 0.074)
  cyl(brass, -3.111, 0.798, 4.91, 0.016, 1.549)
  cyl(0xffdb95, -3.111, 1.552, 4.91, 0.238, 0.36, 0.67, null, 'reading')
  cyl(brass, -3.111, 1.733, 4.91, 0.16, 0.014)
  cyl(teak, -3.111, 1.375, 4.91, 0.24, 0.014)
  shadow(-3.111, 4.91, 0.34, 0.31, 0.003, 0.15, 0.47, 0xffb334, 'reading')
  wallGlow(-3.397, 1.532, 4.91, 0.609, 0.901, 0xffb12f, 0.56, 'reading')

  // Kitchen. The island top is cut all the way through around a recessed sink.
  zone('Island')
  // Bake the brighter task lighting into the white millwork facing away from the sun.
  const lacquer = new THREE.Color(0xfffaed).multiplyScalar(1.32)
  const steel = 0xb7c1cf,
    trim = 0x495062
  function pull(x, y, face, length, vertical = false, facing = -1) {
    for (const side of [-1, 1]) {
      const d = side * (length / 2 - 0.017)
      box(0x707b86, x + (vertical ? 0 : d), y + (vertical ? d : 0), face + facing * 0.014, 0.013, 0.013, 0.03)
    }
    rod(0x9eaab3, ...[-1,1].map(s => [
      x + (vertical ? 0 : s*length/2), y + (vertical ? s*length/2 : 0), face + facing*.034,
    ]), .008)
  }
  block(0, 5.25, 2.67, 1.024)
  shadow(0, 5.25, 2.47, 0.868, 0.002, 0.51, 0.206)
  // Leave the cabinet hollow above the plinth so the basin sits inside it.
  box(trim, 0, 0.08, 5.34, 2.43, 0.16, 0.705, 0.004)
  box(lacquer, 0, 0.486, 4.993, 2.541, 0.785, 0.056, 0.005)
  box(0xb0ada7, 0, 0.486, 5.697, 2.541, 0.785, 0.056)
  for (const side of [-1, 1]) box(lacquer, side * 1.29, 0.435, 5.25, 0.048, 0.87, 0.99, 0.004)
  for (let i = -2; i <= 2; i++) {
    box(lacquer, i * 0.501, 0.482, 5.73, 0.492, 0.78, 0.028, 0.005)
    pull(i * 0.501, 0.799, 5.744, 0.185, false, 1)
  }
  zone('Granite counters')
  const counter = (x0, x1, z0, z1) =>
    box(0xffffff, (x0 + x1) / 2, 0.899, (z0 + z1) / 2, x1 - x0, 0.063, z1 - z0)
  counter(-1.334, -0.084, 4.738, 5.762)
  counter(0.58, 1.334, 4.738, 5.762)
  counter(-0.084, 0.58, 4.738, 5.112)
  counter(-0.084, 0.58, 5.553, 5.762)
  zone('Island')
  // Form the rolled lip, tapered walls and sloping floor from successive
  // rounded rectangles. Keep the facets and drain in the island batch.
  const sinkX = 0.248, sinkZ = 5.3325
  let previousRing
  function basinRing(x, z, radius, y, finish) {
    const ring = []
    for (const [corner, sx, sz] of [[0, 1, 1], [1, -1, 1], [2, -1, -1], [3, 1, -1]]) {
      for (let j = 0; j <= 3; j++) {
        const a = (corner + j / 3) * pi / 2
        ring.push(sx * (x - radius) + radius * Math.cos(a), y, sz * (z - radius) + radius * Math.sin(a))
      }
    }
    if (previousRing) {
      const strip = new THREE.BufferGeometry()
      strip.setAttribute('position', new THREE.Float32BufferAttribute([...previousRing, ...ring], 3))
      const indices = [], n = ring.length / 3
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n
        indices.push(i, n + i, next, next, n + i, n + next)
      }
      strip.setIndex(indices)
      strip.computeVertexNormals()
      add(strip, finish, sinkX, 0, sinkZ, 1, 1, 1)
    }
    previousRing = ring
  }
  basinRing(0.351, 0.24, 0.04, 0.93)
  basinRing(0.347, 0.236, 0.036, 0.935, 0x788491)
  basinRing(0.326, 0.215, 0.032, 0.935, steel)
  basinRing(0.318, 0.207, 0.031, 0.927, 0xe8edf0)
  basinRing(0.316, 0.205, 0.031, 0.916, 0x65717e)
  basinRing(0.305, 0.194, 0.042, 0.755, 0x97a5b1)
  basinRing(0.298, 0.187, 0.043, 0.739, 0x778690)
  basinRing(0.282, 0.171, 0.044, 0.732, 0x606f7d)
  basinRing(0.041, 0.041, 0.04, 0.718, 0x83929e)
  cyl(steel, sinkX, 0.718, sinkZ, 0.053, 0.006, 1, null, false, 20)
  cyl(ink, sinkX, 0.722, sinkZ, 0.04, 0.003, 1, null, false, 20)
  cyl(steel, sinkX, 0.724, sinkZ, 0.015, 0.005)
  for (let i = 0; i < 4; i++) box(steel, sinkX, 0.724, sinkZ, 0.083, 0.002, 0.005, 0, [0, i * pi / 4, 0])

  // Satin steel gooseneck, pull-down spray head and hot/cold levers.
  const tapZ = 5.029, chrome = 0xd1d9de, collar = 0x647281
  cyl(collar, sinkX, 0.938, tapZ, 0.04, 0.015, 0.88)
  cyl(steel, sinkX, 0.973, tapZ, 0.029, 0.056, 0.87)
  cyl(collar, sinkX, 1.003, tapZ, 0.025, 0.004)
  cyl(chrome, sinkX, 1.115, tapZ, 0.018, 0.22, 1, null, false, 10, true)
  add(new THREE.TorusGeometry(0.14, 0.018, 10, 16, pi), chrome, sinkX, 1.225, tapZ + 0.14, 1, 1, 1, [0, pi / 2, 0])
  const nozzle = tapZ + 0.28
  cyl(collar, sinkX, 1.222, nozzle, 0.021, 0.007)
  cyl(steel, sinkX, 1.177, nozzle, 0.028, 0.084, 0.76)
  cyl(chrome, sinkX, 1.129, nozzle, 0.028, 0.013)
  cyl(collar, sinkX, 1.121, nozzle, 0.02, 0.004)
  for (const side of [-1, 1]) {
    const x = sinkX + side * 0.132
    shadow(x, tapZ, 0.044, 0.044, 0.931, 0.33, 0.023)
    cyl(collar, x, 0.937, tapZ, 0.034, 0.013, 0.9)
    cyl(steel, x, 0.968, tapZ, 0.023, 0.05, 1, null, false, 12, true)
    cyl(collar, x, 0.995, tapZ, 0.023, 0.004)
    cyl(chrome, x, 1.01, tapZ, 0.023, 0.026)
    box(chrome, x + side * 0.055, 1.011, tapZ, 0.102, 0.02, 0.027, 0.005)
    cyl(side < 0 ? 0xe06759 : 0x60baf4, x, 1.024, tapZ, 0.009, 0.003)
  }
  cyl(sage, 0.802, 1.021, 5.002, 0.054, 0.18, 0.84)
  cyl(brass, 0.802, 1.127, 5.002, 0.019, 0.054)
  box(brass, 0.779, 1.154, 5.002, 0.08, 0.012, 0.023)
  // A coffee cup sits on the narrow strip left of the laptop. Keep its
  // handle facing out and the coaster in contact with the granite.
  const cupX = -1.149, cupZ = 5.027
  shadow(cupX, cupZ, .088, .088, .931, .43, .04)
  cyl(teak, cupX, .9335, cupZ, .071, .006, 1, null, false, 18)
  cyl(0x306165, cupX, .9875, cupZ, .04, .102, 1.22, null, false, 18, true)
  cyl(0x96af98, cupX, .953, cupZ, .0418, .006, 1, null, false, 18, true)
  const handle = new THREE.TorusGeometry(.029, .0065, 6, 12, pi).rotateZ(pi/2)
  add(handle, 0x306165, cupX-.042, .988, cupZ, 1, 1, 1)
  const rim = new THREE.TorusGeometry(.046, .0033, 6, 18).rotateX(pi/2)
  add(rim, 0xaec7b7, cupX, 1.038, cupZ, 1, 1, 1)
  cyl(0x503425, cupX, 1.029, cupZ, .0475, .003, 1, null, false, 18)
  // Keep the bowl on the far side of the sink, clear of the keyboard.
  const fruitX = 0.986,
    fruitZ = 5.436
  shadow(fruitX, fruitZ, 0.157, 0.157, 0.931, 0.31, 0.117)
  shadow(0.802, 5.002, 0.075, 0.075, 0.931, 0.34, 0.061)
  shadow(sinkX, tapZ, 0.057, 0.057, 0.931, 0.36, 0.038)
  cyl(cream, fruitX, 0.997, fruitZ, 0.113, 0.13, 2)
  const leaf = new THREE.OctahedronGeometry(1)
  for (let i = 0; i < 8; i++) {
    const x = fruitX + 0.124 * Math.sin(i * 2.39),
      z = fruitZ + 0.124 * Math.cos(i * 2.39)
    const y = 1.062 + 0.051 * (i > 4)
    ball([gold, rust, 0x9fbc4a, 0xe47631][i % 4], x, y, z, 0.068, 0.073, 0.067)
    rod(walnut, [x, y + 0.061, z], [x + 0.01, y + 0.085, z], 0.005)
    if (i%3 !== 0) {
      const a = i * 2.39 - pi/2
      add(leaf, greens[i%3], x+.01+.029*Math.cos(a), y+.088, z-.029*Math.sin(a),
        .033, .0045, .014, [0, a, .23, 'YXZ'])
    }
  }
  ball(gold, fruitX, 1.142, fruitZ, 0.08, 0.081, 0.081)
  // A single small, indexed template bakes both foot rings into the
  // existing Island batch. No extra material, render pass or mesh.
  const footRing = mergeVertices(new THREE.TorusGeometry(
    stoolFootrest.radius, stoolFootrest.tube, 6, 16).rotateX(pi / 2).deleteAttribute('uv'))
  for (const side of [-1, 1]) {
    const seated = side === -1
    const x = seated ? islandSeat.x : 0.806,
      z = seated ? islandSeat.z : 4.579
    if (seated) block(x, z + 0.087, 0.57, 0.66)
    else block(x, z, 0.431, 0.414)
    shadow(x, z, 0.256, 0.264)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        shadow(x + a * 0.173, z + b * 0.165, 0.031, 0.031, 0.001, 0.53, 0.059)
        const { lower, upper, radius } = stoolLeg
        rod(ink, [x + a * lower[0], lower[1], z + b * lower[2]],
          [x + a * upper[0], upper[1], z + b * upper[2]], radius)
      }
    add(footRing, ink, x, stoolFootrest.y, z, 1, 1, 1)
    cyl(walnut, x, 0.631, z, 0.211, 0.07)
    cyl(moss, x, 0.684, z, 0.215, 0.061)
  }
  zone('Kitchen')
  // A flush, frosted ceiling diffuser shares the work lights' circuit.
  box(steel, 0, 2.821, 5.8, 1.65, 0.058, 0.422, 0.021)
  box(0xfff6e4, 0, 2.765, 5.8, 1.6, 0.064, 0.372, 0.03, null, 'kitchen')
  block(0, 7.267, 6.8, 0.666)
  block(-2.82, 7.181, 1.044, 0.838)
  shadow(0, 7.275, 6.74, 0.6)
  // The refrigerator is a separate articulated model with its original footprint.
  // Staggered glazed tile with a warm wash from the under-cabinet lights.
  const rangeX = 0.559
  zone('Subway tile')
  // One panel, subdivided vertically for the under-cabinet light gradient.
  add(new THREE.PlaneGeometry(1,1,1,6).rotateY(pi),0xffffff,rangeX,1.28,7.5635,5.667,.699,1)
  zone('Kitchen')
  function upperCabinet(x, width, bottom, depth = 0.41) {
    const height = 2.5 - bottom,
      y = bottom + height / 2,
      face = 7.595 - depth
    box(0xb0ada7, x, y, face + depth / 2, width, height, depth)
    for (const side of [-1, 1]) {
      box(lacquer, x + (side * width) / 4, y, face - 0.02, width / 2 - 0.009, height - 0.006, 0.044, 0.005)
      pull(x + side * 0.048, bottom + 0.156, face - 0.042, 0.174, true)
    }
  }
  upperCabinet(-2.824, 1.05, 2.098, 0.708)
  buildFios(draw)
  zone('Kitchen')
  upperCabinet(rangeX, 1.026, 2.01)
  // Each side of the range has three equal bays. Leave a real opening for the oven.
  const bay = (5.674 - 1.026) / 6
  for (const side of [-1, 1]) {
    const center = rangeX + side * (0.513 + 1.5 * bay)
    box(trim, center, 0.044, 7.35, 3 * bay, 0.088, 0.49, 0.003)
    box(0xb0ada7, center, 0.48, 7.302, 3 * bay, 0.79, 0.585)
    zone('Granite counters')
    box(0xffffff, center, 0.904, 7.261, 3 * bay, 0.065, 0.663, 0.008)
    zone('Kitchen')
    box(lacquer, center + side * (1.5 * bay - 0.01), 0.48, 7.298, 0.022, 0.79, 0.587, 0.003)
    box(lacquer, center + side * (1.5 * bay - 0.01), 2.062, 7.39, 0.022, 0.87, 0.41, 0.003)
    for (let i = -1; i <= 1; i++) {
      const x = center + i * bay
      for (const [y, height] of [
        [0.371, 0.568],
        [0.766, 0.202],
      ]) {
        box(lacquer, x, y, 6.985, bay - 0.009, height, 0.064, 0.006)
        pull(x, y < 0.5 ? 0.567 : 0.767, 6.953, 0.235)
      }
      upperCabinet(x, bay, 1.627)
    }
    glowing(center, 1.623, 7.237, 3 * bay, 0.012, 0.043, 0xfff5db)
    quad(
      0xffe7ba,
      [center - 1.5 * bay, 1.627, 7.552],
      [center + 1.5 * bay, 1.627, 7.552],
      [center + 1.5 * bay, 0.945, 7.552],
      [center - 1.5 * bay, 0.945, 7.552],
      0.32,
      0.32,
      0,
      0,
      'kitchen',
    )
  }
  // The appliances face -Z, so the keypad and the rightmost digits are at lower X.
  const segments = []
  function applianceClock(x, y, z) {
    for (const dy of [-0.009, 0.009]) led(x, y + dy, z, 0.006, 0.006)
    for (const [column, offset] of [-0.05, -0.018, 0.018, 0.05].entries()) {
      const segment = (label, dx, dy, w, h) => {
        const first = led(x - offset - dx, y + dy, z, w, h)
        segments.push({ column, label, first })
      }
      segment('a', 0, 0.02, 0.02, 0.005)
      segment('b', 0.01, 0.01, 0.005, 0.017)
      segment('c', 0.01, -0.01, 0.005, 0.017)
      segment('d', 0, -0.02, 0.02, 0.005)
      segment('e', -0.01, -0.01, 0.005, 0.017)
      segment('f', -0.01, 0.01, 0.005, 0.017)
      segment('g', 0, 0, 0.02, 0.005)
    }
  }
  // Over-range microwave, brushed door surround, tinted glass, vent and work lights.
  box(trim, rangeX, 1.753, 7.336, 1.013, 0.497, 0.502, 0.01)
  box(steel, rangeX, 1.754, 7.08, 1.01, 0.487, 0.036, 0.008)
  for (let i = 0; i < 3; i++) box(ink, rangeX, 1.949 + i * 0.014, 7.06, 0.97, 0.008, 0.005)
  box(0x191b2b, 0.662, 1.727, 7.059, 0.789, 0.401, 0.024, 0.009)
  box(0x374154, 0.697, 1.73, 7.045, 0.612, 0.278, 0.008, 0.004)
  quad(
    0xaadfff,
    [0.616, 1.868, 7.039],
    [0.743, 1.868, 7.039],
    [0.924, 1.592, 7.039],
    [0.797, 1.592, 7.039],
    0.18,
    0.18,
    0.03,
    0.03,
  )
  for (const y of [1.571, 1.883]) box(steel, 0.314, y, 7.018, 0.035, 0.027, 0.065)
  box(steel, 0.314, 1.727, 6.982, 0.034, 0.356, 0.042, 0.012)
  box(0x191b2b, 0.158, 1.727, 7.055, 0.191, 0.401, 0.022, 0.006)
  applianceClock(0.158, 1.868, 7.042)
  for (let row = 0; row < 4; row++)
    for (let col = -1; col <= 1; col++)
      box(steel, 0.158 + col * 0.048, 1.79 - row * 0.052, 7.042, 0.03, 0.019, 0.006)
  for (const side of [-1, 1]) {
    box(side < 0 ? 0x60cbab : rust, 0.158 + side * 0.037, 1.572, 7.042, 0.058, 0.024, 0.006)
    glowing(rangeX + side * 0.282, 1.503, 7.224, 0.21, 0.008, 0.058)
  }
  // Slide-in range with matching steel trim.
  box(trim, rangeX, 0.464, 7.25, 1.018, 0.929, 0.649)
  box(ink, 0.559, 0.48, 6.94, 1.012, 0.835, 0.154, 0.025)
  box(steel, 0.559, 0.791, 6.846, 1.009, 0.16, 0.047, 0.006)
  box(0x373246, 0.559, 0.395, 6.859, 0.838, 0.429, 0.025, 0.033)
  box(0x151c2b, 0.559, 0.399, 6.842, 0.782, 0.361, 0.018)
  for (const x of [0.178, 0.94]) box(steel, x, 0.646, 6.847, 0.045, 0.026, 0.065)
  box(steel, 0.559, 0.646, 6.804, 0.849, 0.046, 0.087, 0.016)
  box(ink, 0.559, 0.796, 6.815, 0.245, 0.09, 0.023)
  applianceClock(rangeX, 0.796, 6.801)
  for (const k of [-2, -1, 1, 2]) cyl(ink, 0.559 + k * 0.196, 0.795, 6.814, 0.043, 0.045, 1, [pi / 2, 0, 0])
  box(ink, 0.559, 0.945, 7.237, 1.026, 0.035, 0.577, 0.01)
  for (const x of [0.32, 0.798])
    for (const z of [7.105, 7.37]) {
      cyl(charcoal, x, 0.963, z, 0.123, 0.008)
      cyl(ink, x, 0.967, z, 0.1, 0.006)
    }
  cyl(rust, 0.32, 1.038, 7.367, 0.124, 0.152)
  cyl(ink, 0.32, 1.12, 7.367, 0.13, 0.019)
  cyl(ink, 0.32, 1.144, 7.367, 0.038, 0.041)
  box(ink, 0.32, 1.075, 7.367, 0.361, 0.026, 0.038)
  // Coffee station, cutting boards, crock, kettle and herbs.
  for (const [x, z, w, d] of [
    [-1.984, 7.268, 0.14, 0.14], [-1.448, 7.289, 0.48, 0.38],
    [-0.742, 7.313, 0.46, 0.097], [1.82, 7.39, 0.48, 0.12],
    [2.198, 7.337, 0.135, 0.135], [2.997, 7.282, 0.158, 0.158],
  ]) shadow(x, z, w, d, 0.938, 0.29, 0.086)
  plant(-1.984, 0.94, 7.268, 0.8, cream)
  box(ink, -1.448, 1.13, 7.329, 0.507, 0.379, 0.38, 0.039)
  box(charcoal, -1.448, 1.224, 7.118, 0.501, 0.195, 0.087, 0.016)
  box(stone, -1.448, 0.965, 7.116, 0.456, 0.055, 0.235, 0.011)
  for (const x of [-1.552, -1.344]) {
    cyl(brass, x, 1.215, 7.068, 0.038, 0.023, 1, [pi / 2, 0, 0])
    cyl(cream, x, 1.05, 7.081, 0.042, 0.119, 1.18)
    cyl(dark, x, 1.112, 7.081, 0.041, 0.004)
  }
  for (let i = 0; i < 3; i++) {
    const x = -0.914 + i * 0.172
    cyl([cream, peach, cream][i], x, 1.043, 7.313, 0.074, 0.209)
    cyl(walnut, x, 1.157, 7.313, 0.076, 0.025)
  }
  box(honey, 1.657, 1.154, 7.466, 0.318, 0.432, 0.039, 0.017, [0.185, 0, 0])
  cyl(teak, 1.877, 1.112, 7.358, 0.182, 0.038, 1, [1.37, 0, 0])
  cyl(cream, 2.198, 1.041, 7.337, 0.094, 0.211)
  for (let i = -1; i <= 1; i++) {
    rod(walnut, [2.196, 1.057, 7.332], [2.196 + i * 0.102, 1.326, 7.33], 0.011)
    ball(teak, 2.196 + i * 0.102, 1.336, 7.33, 0.038, 0.061, 0.015, [0, 0, -i * 0.32])
  }
  plant(2.997, 0.94, 7.282, 0.938, sage)
  zone('Bathroom')
  createBathroom({ add, box, ball, cyl, rod, quad, shadow, block, zone })
  movable(scene, 'Tub slider', slidingPane).position.x = 0.26

  for (const z of [5.47, 5.87, 6.27]) wallGlow(7.319, 2.26, z, 0.413, 0.456, 0xffdd96, 0.46, 'bath')
  zone('Bedroom')
  createBedroom({ ...draw, block, plant, print })
  // Four thin panes pick up the shared room probe. A single front face
  // per frame avoids transmission buffers and leaves the ink crisp.
  const gloss = new THREE.MeshStandardMaterial({
    color: 0xcddceb, roughness: .12, metalness: .63,
    transparent: true, opacity: .13, depthWrite: false,
  })
  const panes = new THREE.InstancedMesh(new THREE.PlaneGeometry(), gloss, printPanels.length)
  panes.name = 'Framed print glazing'
  printPanels.forEach((matrix, i) => panes.setMatrixAt(i, matrix))
  scene.add(panes)
  const lightColors = finish()
  const structure = scene.getObjectByName('Apartment')
  structure.userData.plan = { walls, mounts }
  // The desktop lift updates its own subtree. Station drops are instances
  // and the clocks change vertex colors, so neither moves the shell.
  structure.userData.reusePose = panes.userData.reusePose = true
  // Parenting the lift to this batch keeps room culling in sync with the desk.
  const lift = movable(scene.getObjectByName('Bedroom'), 'Bedroom desktop', part => createDesktop(part, plant))
  lift.children.find(mesh => mesh.material.isMeshLambertMaterial).castShadow = true
  connectClocks(clock, segments, lightColors)
  return obstacles
}
