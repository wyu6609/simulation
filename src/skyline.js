import * as THREE from 'three'
import { cityShader, skyMaterial, cityMaterial } from './atmosphere.js'
import { createAirTraffic } from './airTraffic.js'
import { createBoatTraffic } from './boats.js'
import cloudsUrl from './sky/clouds.png'
import distantUrl from './sky/distant.png'
import manhattanUrl from './sky/manhattan.png'
import waterfrontUrl from './sky/waterfront.png'

// Heights relative to the living-room floor. Cylinders give the distant islands
// a continuous silhouette, even when looking along the glass from the bedroom.
// Keep the player and apartment in local metres. The waterfront starts
// two metres above the river, with 37 residential levels below this one.
const RIVER = -(2 + 37 * 3.2)
const SUN = 0.308
const TAU = 2 * Math.PI
const ISLAND = 1230
const BUILDING_SCALE = 1.25
// The original city artwork spans 4096 x 256 pixels before transparent
// rows are cropped. Project it at the same scale in the river and the sky.
const BAND_HEIGHT_PER_RADIUS = (TAU / 16) * BUILDING_SCALE

function bitmap(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')
}

function pixels(source) {
  const texture = new THREE.Texture(source.canvas ?? source)
  texture.needsUpdate = true
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  return texture
}

function rectangle(ctx, color, x, y, w, h) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

// Fetch in parallel with the two monitor displays. The rarely needed
// procedural fallback keeps a missing image from disabling the apartment.
export async function loadSkyline() {
  const urls = [cloudsUrl, distantUrl, manhattanUrl, waterfrontUrl]
  try {
    return await Promise.all(urls.map(async url => {
      const image = new Image()
      image.src = url
      await image.decode()
      return image
    }))
  } catch {
    const { paintSkyline } = await import('./sky/paint.js')
    return paintSkyline()
  }
}

function hudson(reflection, sky) {
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(3600, 3600),
    new THREE.ShaderMaterial({
      uniforms: {
        city: { value: reflection },
        crop: { value: 256 / reflection.image.height },
        ...sky,
        radius: { value: ISLAND },
        bandHeight: { value: ISLAND * BAND_HEIGHT_PER_RADIUS },
      },
      vertexShader: `
        varying vec3 point;
        void main() {
          point = (modelMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
        }
      `,
      fragmentShader: `
        varying vec3 point;
        uniform sampler2D city;
        uniform float radius;
        uniform float bandHeight;
        uniform float crop;
        ${cityShader}
        float hash(vec2 p) {
          vec3 p3 = fract(p.xyx * .1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        void main() {
          vec3 ray = point - cameraPosition;
          float dist = max(length(ray.xz), .1);
          float angle = atan(ray.x,-ray.z);
          float slope = -ray.y/dist;
          float line = floor(440. * atan(slope));
          float flux = hash(vec2(line, 5.));
          // Slide the pixel ripples sideways without popping whole reflection
          // samples between unrelated heights on consecutive frames.
          float current = angle*63. + flux*7. + time*(flux-.5);
          float cell = floor(current);
          float wave = mix(hash(vec2(cell, line)), hash(vec2(cell+1., line)),
                           smoothstep(.72, 1., fract(current)));
          float light = smoothstep(.02, .4, slope);
          vec3 farWater = tint(vec3(.56,.83,.96),vec3(.96,.58,.56),vec3(.15,.20,.40));
          vec3 nearWater = tint(vec3(.13,.46,.69),vec3(.28,.34,.60),vec3(.045,.08,.21));
          vec3 water = mix(farWater, nearWater, light);
          vec2 uv = vec2(.5 + angle/6.2831853 + (wave-.5)*.004,
            (slope * radius + ray.y) / bandHeight + (wave-.5)*.064);
          vec4 building = texture2D(city, clamp(uv * vec2(1., crop), 0., 1.));
          vec3 reflected = facade(building.rgb, angle, .5);
          water = mix(water, reflected, (.59 - phase.z*.04) * building.a);
          // Break the reflected apartment lights into short, warm streaks.
          float shore = 1. - smoothstep(.065,.28,slope);
          float lamps = hash(vec2(floor(angle*55.+.62*wave), 3.));
          water += vec3(1.,.55,.21)*smoothstep(.7,.98,lamps)*smoothstep(.62,.96,wave)
            * shore * (.52*phase.z+.26*phase.y) * (1.-fog);
          float path = abs(angle - bearing) + abs(wave-.5)*.24;
          water += (wave - .5) * .14;
          vec3 sparkle = tint(vec3(.94,1.,1.),vec3(1.,.94,.69),vec3(.64,.79,1.));
          vec3 halo = tint(vec3(.7,.95,1.),vec3(1.,.69,.37),vec3(.32,.42,.76));
          float clear = (1.-gloom) * (1.-.65*phase.x);
          water = mix(water, halo, clear*.75*(1.-smoothstep(.02,.32,path)));
          if (path < .07 + .024*sin(time*2.+flux*11.)) water = mix(water,sparkle,clear);
          water = mix(water, mist, .48*fog * (1. - light) + .13*gloom);
          gl_FragColor = sRGBTransferEOTF(vec4(water, 1.));
          #include <colorspace_fragment>
        }
      `,
    }),
  )
  water.position.y = RIVER
  water.renderOrder = 1
  water.rotation.x = -Math.PI / 2
  return water
}

// Add window rows as the towers grow so panes keep their proportions.
// Roof details follow the exact height, independent of rounding to whole floors.
function highRise(random, { name, x, depth, width, length, yaw, style }) {
  const curved = style === 'ellipse'
  const office = style === 'office'
  const stone = style === 'limestone'
  const baseFloors = office ? 21 : 38
  const height = (office ? 100 : baseFloors * 3.2) * BUILDING_SCALE
  const floors = Math.round(baseFloors * BUILDING_SCALE)
  const columns = curved ? 48 : office ? 24 : 12
  const pitch = 16
  const w = columns * pitch
  const ctx = bitmap(w, floors * pitch)
  const rect = (...args) => rectangle(ctx, ...args)
  // Reflections curve around the full perimeter of the glass tower. Bake
  // the windows and spandrels once instead of drawing individual panes.
  const gloss = ctx.createLinearGradient(0, 0, w, 0)
  const palette = curved
    ? ['#2b4463', '#74a7b7', '#d3babe', '#5a84a5', '#294365', '#779ab5', '#2b4463']
    : ['#355578', '#709dbb', '#497399', '#88aabd', '#315373']
  palette.forEach((color, i) => gloss.addColorStop(i / (palette.length - 1), color))
  rect(gloss, 0, 0, w, ctx.canvas.height)
  for (let row = 0; row < floors; row++) {
    const y = row * pitch
    for (let col = 0; col < columns; col++) {
      const u = col * pitch
      const shade = random()
      const lit = shade < (office ? 0.06 : 0.125)
      const tint = lit ? (shade < 0.035 ? '#ffe6ab' : '#efaf80')
        : shade < 0.45 ? '#1b294887' : '#14274842'
      rect(tint, u, y, pitch, pitch)
      rect('#fff0cc35', u, y, pitch, 2 + random() * 6)
      rect('#182f4b', u, y, 1, pitch)
      if (stone) rect('#d1bca5', u + 1, y, 2, pitch)
      if (curved && col % 12 < 4) {
        rect('#aad7dd82', u, y + 10, pitch, 5)
        rect('#dce9e8', u, y + 9, pitch, 1)
      }
    }
    rect('#1e324d', 0, y + 13, w, 3)
    rect(office ? '#d4dce1' : stone ? '#e8d4b8' : '#a3bfcb', 0, y, w, office ? 4 : 2)
    if (office) rect('#8796a9', 0, y + 4, w, 1)
  }
  if (office) {
    // Carry the recessed glass bay up to the parapet.
    const mid = w / 2
    rect('#162c47', mid - 48, 0, 96, ctx.canvas.height)
    for (let u = mid - 48; u <= mid + 48; u += 16) rect('#42607d', u, 0, 2, ctx.canvas.height)
    for (const sign of [-1, 1]) rect('#c0cdda', mid + sign * 49 - 2, 0, 4, ctx.canvas.height)
  }
  const group = new THREE.Group()
  group.name = name
  group.userData.floors = floors
  const walls = curved
    ? new THREE.CylinderGeometry(1, 1, height, 48, 1, true).scale(width / 2, 1, length / 2)
    : new THREE.BoxGeometry(width, height, length)
  const normals = walls.attributes.normal
  const colors = new Float32Array(normals.count * 3)
  for (let i = 0; i < normals.count; i++) {
    const side = 0.76 + 0.24 * normals.getZ(i)
    colors.set([side, side, 0.24 + 0.76 * side], i * 3)
  }
  walls.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const tower = new THREE.Mesh(walls, new THREE.MeshBasicMaterial({ map: pixels(ctx), vertexColors: true }))
  tower.position.y = height / 2
  group.add(tower)
  const parts = []
  function box(color, x, y, z, w, h, d) {
    parts.push([color, x, y + h / 2, z, w, h, d])
  }
  if (curved) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.64, 48),
      new THREE.MeshBasicMaterial({ color: '#b0c6ce' }))
    cap.scale.set(width / 2 + 0.24, 1, length / 2 + 0.24)
    cap.position.y = height
    group.add(cap)
  } else {
    box('#8e909c', 0, height - 0.32, 0, width + 0.5, 0.64, length + 0.5)
    for (const side of [-1, 1]) {
      box('#c5b9ae', side * width / 2, height, 0, 0.48, 0.94, length)
      box('#c5b9ae', 0, height, side * length / 2, width, 0.94, 0.48)
      if (!stone) continue
      // Continuous limestone piers extend above the parapet in pairs.
      for (let i = -3; i <= 3; i++) {
        const top = height + (Math.abs(i) === 3 ? 2.2 : 1.15)
        box('#ebd7b9', i * width / 6, 0, side * length / 2, 0.85, top, 1)
        box('#cfb79c', side * width / 2, 0, i * length / 6, 1, top, 0.85)
      }
    }
  }
  // Roof plant, louvers and fins share one instanced draw per tower.
  box('#526078', 0, height + 0.32, 0, 12, 2.6, 8)
  box('#c2bdb4', 0, height + 2.92, 0, 12.6, 0.38, 8.6)
  for (const x of [-4, 0, 4]) {
    box('#728295', x, height + 3.3, 0, 3.4, 0.54, 6)
    for (const z of [-1.4, 1.4]) box('#27354b', x, height + 3.84, z, 2.4, 0.1, 2.1)
  }
  const details = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), parts.length)
  parts.forEach(([color, x, y, z, w, h, d], i) => {
    details.setMatrixAt(i, new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z))
    details.setColorAt(i, new THREE.Color(color))
  })
  group.add(details)
  group.position.set(x, RIVER + 2, -depth)
  group.rotation.y = yaw
  return group
}

// The towers on either side are outside the usual desk view. Keep
// their bounds separate from the waterfront park and two peninsulas.
function shore(random, buildings) {
  const blocks = [],
    leaves = [],
    sides = []
  const block = (color, x, z, w, d, h = 0, y = RIVER) => blocks.push([color, x, y + h / 2, z, w, h, d])
  const grass = '#435d63',
    paving = '#ad8380',
    granite = '#45415d'
  const ground = RIVER + 2
  block(grass, 0, 0, 560, 58, 2)
  block(paving, 0, -26, 560, 6, 0.1, RIVER + 2)
  block(granite, 0, -18, 560, 7, 2.1)
  block('#ce9779', 0, -28.8, 100, 0.6, 0.35, RIVER + 2.1)
  for (const sign of [-1, 1]) {
    block(grass, sign * 165, -70, 230, 82, 2)
    block(paving, sign * 53, -70, 6, 82, 0.1, RIVER + 2)
    block(granite, sign * 62, -68, 6, 78, 2.1)
    block('#eaac86', sign * 50.2, -70, 0.6, 82, 0.35, RIVER + 2.1)
    block(paving, sign * 168, -109, 224, 4, 0.1, RIVER + 2)
    // Pool of light under each promenade lamp and a pale curb beside the road.
    block('#dcab8c', sign * 55.6, -70, 0.6, 82, 0.25, ground)
    block('#8a7881', sign * 65.4, -68, 0.8, 78, 0.23, ground)
    for (let i = 0; i < 10; i++) {
      block('#cd987e', sign * 54.1, -31 - 8 * i, 2.4, 2.6, 0.25, ground)
      block('#ffce8d', sign * 51, -31 - 8 * i, 0.55, 0.55, 1.12, ground)
    }
    for (let i = 0; i < 20; i++) {
      block('#da9278', sign * 62, -29 - 4 * i, 0.15, 1.2, 2.2)
      block('#da9278', sign * (2 + 4 * i), -18, 1.2, 0.15, 2.2)
    }
    let start = blocks.length
    for (let i = 0; i < 11; i++) {
      const x = sign * (30 + i * 21)
      const floors = 3 + Math.floor(random() * 9)
      const floorHeight = 3 * BUILDING_SCALE
      const roof = ground + floors * floorHeight
      block('#645279', x, 1, 19, 21, roof - RIVER)
      block('#916680', x, 1, 20, 22, 0.6, roof)
      block('#524667', x, 1, 7, 8, 3, roof + 0.6)
      for (let floor = 0; floor < floors; floor++) {
        const floorY = ground + 1 + floor * floorHeight
        block('#cb8781', x, 1, 19.2, 21.2, 0.3, floorY - 0.8)
        for (let j = 0; j < 6; j++) {
          block(random() < 0.21 ? '#ffb370' : '#38355b', x - sign * 9.5, -7 + j * 3, 0.3, 2, 1.7 * BUILDING_SCALE, floorY)
        }
      }
    }
    sides.push(blocks.splice(start))
    start = blocks.length
    // Garden walks between the promenade and the two different tower footprints.
    // They share the pier's culling bounds. No extra seeding of the tree layout.
    const walk = '#bb9987'
    block(walk, sign * 82, -35, 32, 3, 0.22, ground)
    block(walk, sign * 96, -72, 3, 71, 0.22, ground)
    block(walk, sign * 80, -56, 29, 2.6, 0.22, ground)
    block(walk, sign * 72, -45.6, 2, 18.2, 0.22, ground)
    block(walk, sign * 89, -45.6, 2, 18.2, 0.22, ground)
    block('#5c866f', sign * 81, -45.6, 14, 16, 0.21, ground)
    for (const x of [69, 92]) {
      block('#344661', sign * x, -45.6, 3.2, 16, 0.18, ground)
      for (const z of [-40, -45.5, -51]) {
        leaves.push(['#35555b', sign * x, ground + 1.7, z, 2.25, 1.9, 2.5])
        leaves.push(['#81a06c', sign * x - 0.5, ground + 2.8, z, 1.9, 1.4, 2.25])
      }
    }
    for (const z of [-39, -52]) {
      block('#e5af88', sign * 75, z, 1, 2.7, 0.78, ground)
      block('#e5af88', sign * 86, z, 1, 2.7, 0.78, ground)
    }
    if (sign > 0) {
      block(walk, 69, -82, 3, 49, 0.22, ground)
      block(walk, 82.5, -71, 24, 2.5, 0.22, ground)
      block('#609177', 82, -63.5, 20, 10, 0.19, ground)
      block('#334c56', 82, -68, 17, 1, 0.94, ground)
    } else {
      block(walk, -80, -93, 29, 2.6, 0.22, ground)
      block('#609177', -80, -100.5, 23, 10, 0.19, ground)
    }
    for (let i = 0; i < 8; i++) {
      const x = sign * (109 + i * 22),
        h = (20 + random() * 36) * BUILDING_SCALE
      // Reserve the nearer lots for the waterfront towers and office.
      if (i < 6) continue
      block('#59496b', x, -56, 18, 32, h)
      block('#825b7d', x, -56, 20, 33, 1, RIVER + h)
      for (let y = 4; y < h - 2; y += 3) {
        block('#423a65', x, -56, 18.3, 32.3, 1.8, RIVER + y)
      }
    }
    sides.push(blocks.splice(start))
  }
  function park(x, z) {
    const h = 4.8 + random() * 2,
      y = RIVER + 2
    block('#383555', x, z, 0.5, 0.5, h, y)
    block('#423151', x + 3, z, 0.13, 0.13, 3.5, y)
    block('#ffdd86', x + 3, z, 0.55, 0.65, 0.55, y + 3.5)
    for (let i = 0; i < 8; i++) {
      const tint = ['#373656', '#453960', '#654568', '#ae5361'][Math.floor(i / 2)]
      leaves.push([
        tint,
        x + random() * 3 - 1.5,
        y + h + i * 0.38 - 1.8,
        z + random() * 2 - 0.25 * i,
        2.6,
        2.2,
        2.4,
      ])
    }
  }
  for (let i = -16; i <= 16; i++) {
    park(i * 8, -22)
    if (i > 0 && i <= 10) {
      park(-57, -23 - i * 8)
      park(57, -23 - i * 8)
    }
  }
  const group = new THREE.Group()
  function batch(geometry, items) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), items.length)
    items.forEach(([color, x, y, z, w, h, d], i) => {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z))
      mesh.setColorAt(i, new THREE.Color(color))
    })
    group.add(mesh)
    return mesh
  }
  const cube = new THREE.BoxGeometry()
  // The camera is always above these blocks, including in both mirrors.
  // Excluding the downward face saves two triangles on every instance.
  const underside = cube.groups.find(group => group.materialIndex === 3)
  const indices = Array.from(cube.index.array)
  indices.splice(underside.start, underside.count)
  cube.clearGroups()
  cube.setIndex(indices)
  const parkland = batch(cube, blocks)
  parkland.computeBoundingBox()
  buildings.push(parkland)
  for (const side of sides) {
    const towers = batch(cube, side)
    towers.computeBoundingBox()
    buildings.push(towers)
  }
  // A single box across the waterfront kept all leaf clusters in
  // every portrait view. Keep the two sides separate from the river walk.
  const canopy = new THREE.IcosahedronGeometry()
  for (const side of [-1, 0, 1]) {
    // The piers extend much farther into the river than the promenade.
    for (const pier of side ? [false, true] : [false]) {
      const section = leaves.filter(([, x, , z]) =>
        (Math.abs(x) < 38 ? 0 : Math.sign(x)) === side && (z < -26) === pier)
      const trees = batch(canopy, section)
      trees.computeBoundingBox()
      buildings.push(trees)
    }
  }
  return group
}

export function createSkyline(scene, [cloudsImage, ...islands]) {
  const sky = {
    phase: { value: new THREE.Vector3() },
    time: { value: 0 },
    bearing: { value: SUN },
    drift: { value: 0 },
    clouds: { value: 0 },
    fog: { value: 0 },
    gloom: { value: 0 },
    mist: { value: new THREE.Vector3() },
  }
  // Preserve the waterfront sequence after baking the first four layers.
  let seed = 292305094
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const cloudsMap = pixels(cloudsImage)
  cloudsMap.wrapS = THREE.RepeatWrapping
  // Both windows face -Z. Keep the original angular grid and the same
  // texture coordinates, plus a segment beyond each end for grazing views.
  const arc = new THREE.SphereGeometry(2200, 50, 38, Math.PI - TAU / 96, TAU * 50 / 96, 0, (TAU * 848) / 3072)
  const uv = arc.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setX(i, (23 + 50 * uv.getX(i)) / 96)
  const dome = new THREE.Mesh(arc, skyMaterial(cloudsMap, sky))
  dome.scale.x = -1
  // Populate depth with the room first. Expensive sky and water fragments
  // can then be rejected behind the monitor, furniture and window frames.
  dome.renderOrder = 5
  scene.add(dome)
  const layers = [1725, ISLAND, 980].map((radius, layer) => {
    const height = radius * BAND_HEIGHT_PER_RADIUS
    const map = pixels(islands[layer])
    // Preserve single-pixel windows instead of blending them into the facade.
    map.minFilter = THREE.NearestFilter
    map.generateMipmaps = false
    const coast = new THREE.CylinderGeometry(radius, radius, height, 66, 1, true, TAU * 31 / 128, TAU * 66 / 128)
    const uv = coast.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, (31 + 66 * uv.getX(i)) / 128)
    const band = new THREE.Mesh(coast, cityMaterial(map, sky, layer))
    band.position.y = RIVER + height / 2
    band.renderOrder = 4 - layer
    band.scale.x = -1
    scene.add(band)
    return map
  })
  const boats = createBoatTraffic(scene, RIVER)
  const flights = createAirTraffic(scene, RIVER)
  const surroundings = new THREE.Group()
  const buildings = []
  scene.userData.buildings = buildings
  // Keep the Hudson sightline open between the two residential piers.
  const neighbors = [
    { name: 'Newport glass residences', style: 'ellipse', x: -81, depth: 74, width: 27, length: 22, yaw: 0.19 },
    { name: 'Exchange Place limestone residences', style: 'limestone', x: 82, depth: 89, width: 25, length: 24, yaw: -0.22 },
    { name: 'Newport park residences', style: 'glass', x: -127, depth: 50, width: 30, length: 26, yaw: 0.05 },
    { name: 'Newport waterfront residences', style: 'limestone', x: -175, depth: 86, width: 28, length: 34, yaw: 0.07 },
    { name: 'Exchange Place glass residences', style: 'glass', x: 188, depth: 77, width: 29, length: 32, yaw: -0.04 },
    { name: '575 Washington Blvd', style: 'office', x: 128, depth: 59, width: 48, length: 30, yaw: -1.19 },
  ]
  for (const neighbor of neighbors) {
    const tower = highRise(random, neighbor)
    tower.boundingBox = new THREE.Box3().setFromObject(tower)
    buildings.push(tower)
    surroundings.add(tower)
  }
  surroundings.add(shore(random, buildings))
  // Shoreline transforms stay fixed as sunlight changes. Keep the ferry
  // lanes and aircraft outside this tree so their transforms remain live.
  surroundings.updateMatrixWorld(true)
  surroundings.traverse(object => {
    object.matrixAutoUpdate = false
    object.matrixWorldAutoUpdate = false
  })
  scene.add(hudson(layers[1], sky), surroundings)
  const ambient = new THREE.Color()
  const materials = []
  surroundings.traverse((obj) => {
    if (obj.isMesh) materials.push([obj.material, obj.material.color.clone()])
  })
  return function update(time, dt, weather) {
    const { day, dusk, night, clouds, fog, wind, rain, snow } = weather
    const gloom = Math.max(fog, rain, snow, THREE.MathUtils.smoothstep(clouds, 0.45, 1))
    sky.phase.value.set(day, dusk, night)
    sky.time.value = time
    flights(time, weather)
    sky.drift.value += (wind * 0.00019 + 0.00004) * dt
    sky.clouds.value = clouds
    sky.fog.value = fog
    sky.gloom.value = gloom
    sky.mist.value.set(
      0.73 * day + 0.92 * dusk + 0.22 * night,
      0.81 * day + 0.69 * dusk + 0.26 * night,
      0.88 * day + 0.68 * dusk + 0.42 * night,
    )
    ambient.setRGB(1 - 0.52 * night - 0.12 * gloom, 1 - 0.42 * night + 0.33 * day, 1 - 0.13 * night + 0.48 * day)
    for (const [material, color] of materials) material.color.copy(color).multiply(ambient)
    boats(time, weather)
  }
}
