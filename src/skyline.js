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

// A pair of nearby waterfront towers anchor the view and allow true parallax.
function highRise(random, x, depth, stories) {
  const ctx = bitmap(112, stories * 14)
  const rect = (...args) => rectangle(ctx, ...args)
  const warm = x < 0
  rect('#635479', 0, 0, 112, ctx.canvas.height)
  for (let i = 0; i < stories; i++) {
    const y = i * 14
    rect('#ab7686', 0, y, 112, 1)
    rect('#363456', 0, y + 1, 112, 2)
    for (let j = 0; j < 10; j++) {
      const light = random()
      const color = light < 0.04 ? '#ffe198' : light < 0.12 ? '#eb996c' : light < 0.4 ? '#4a4771' : '#343758'
      rect(color, 2 + j * 11, y + 3, 9, 10)
      rect('#ffb47c30', 2 + j * 11, y + 3, 9, random() * 6)
      rect('#272f5360', 2 + j * 11, y + 6, 9, 1)
    }
    for (const side of [0, 1]) {
      const left = side * 87
      rect('#302e57', left, y + 9, 25, 1)
      for (let j = 0; j < 25; j += 3) rect('#37345e', left + j, y + 9, 1, 4)
      rect('#c68886', left, y + 13, 25, 1)
    }
  }
  const map = pixels(ctx)
  const group = new THREE.Group()
  const h = stories * 3.2 * BUILDING_SCALE
  const walls = new THREE.BoxGeometry(25, h, 24)
  const sunlit = new THREE.Color(warm ? '#ffa87b' : '#b698ca')
  const colors = new Float32Array(walls.attributes.position.count * 3).fill(1)
  // BoxGeometry starts with the two side faces, four vertices each.
  for (let i = 0; i < 8; i++) sunlit.toArray(colors, i * 3)
  walls.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const tower = new THREE.Mesh(walls, new THREE.MeshBasicMaterial({ map, vertexColors: true }))
  tower.position.y = h / 2
  group.add(tower)
  // Both roofs stay within the old penthouse height. All the details on
  // each deck share a single draw, including the perimeter and pool glints.
  const parts = []
  function roof(color, x, z, w, d, height, bottom = 0.5) {
    parts.push([color, x, h + bottom + height / 2, z, w, height, d])
  }
  roof(warm ? '#8d6879' : '#ad7d7a', 0, 0, 26, 25, 1, -0.5)
  for (const side of [-1, 1]) {
    roof('#d9a783', 12.7 * side, 0, 0.6, 25, 0.7)
    roof('#e3b594', 0, 12.2 * side, 24.8, 0.6, 0.7)
  }
  if (warm) {
    // Service penthouse, ducts and a row of louvered cooling units.
    roof('#564468', 0, 0, 15, 12, 2.5)
    roof('#b1888b', 0, 0, 15.6, 12.6, 0.4, 3)
    roof('#c99e94', -7, 7.5, 6, 1.1, 0.9)
    roof('#c99e94', -9.5, 1.5, 1, 11, 0.9)
    for (const x of [-4.8, 0, 4.8]) {
      roof('#625775', x, 0, 3.8, 7.4, 0.42, 3.4)
      for (const z of [-2.6, 0, 2.6]) roof('#382f52', x, z, 2.9, 1.7, 0.18, 3.82)
    }
  } else {
    roof('#554564', 6, -6, 8, 6, 3.1)
    roof('#cb9993', 6, -6, 8.4, 6.4, 0.4, 3.6)
    roof('#e5b997', -4.5, 0, 10, 19, 0.36)
    roof('#297a9c', -4.5, 0, 8.6, 17.6, 0.14, 0.86)
    roof('#43c6cb', -4.7, 0.4, 8.2, 16.8, 0.14, 1)
    for (let i = 0; i < 4; i++) {
      roof('#98e4db', -6.4 + (i * 7 % 5), 7.2 - i * 4, 2.4, 0.3, 0.14, 1.14)
      roof('#ffe1b5', 4, i * 2.7, 2.8, 1.3, 0.44)
      roof('#c17b77', 5, i * 2.7, 0.9, 1.3, 0.45, 0.94)
    }
    roof('#456461', 9.5, 4, 2.1, 12, 1.15)
  }
  const deck = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), parts.length)
  parts.forEach(([color, x, y, z, w, height, d], i) => {
    deck.setMatrixAt(i, new THREE.Matrix4().makeScale(w, height, d).setPosition(x, y, z))
    deck.setColorAt(i, new THREE.Color(color))
  })
  group.add(deck)
  group.position.set(x, RIVER, -depth)
  group.rotation.y = warm ? 0.19 : -0.22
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
      block('#59496b', x, -56, 18, 32, h)
      block('#825b7d', x, -56, 20, 33, 1, RIVER + h)
      if (i < 4) {
        // A service core, duct run and paired condenser banks on the nearer roofs.
        const roof = RIVER + h + 1, direction = i % 2 ? -1 : 1
        block('#ad7d86', x, -56, 18.5, 31.5, 0.23, roof)
        block('#554968', x + sign * 3, -56 + direction * 7, 7, 9, 2.6, roof)
        block('#c29a92', x + sign * 3, -56 + direction * 7, 7.5, 9.5, 0.35, roof + 2.6)
        block('#e2b098', x - sign * 3, -56, 1.3, 18, 0.78, roof)
        for (const dx of [0.8, 5]) {
          block('#5e5772', x + sign * dx, -56 - direction * 8, 3.4, 6.4, 1.24, roof)
          block('#393856', x + sign * dx, -56 - direction * 8, 2.3, 4.8, 0.19, roof + 1.24)
        }
      }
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
  for (const tower of [highRise(random, -77, 74, 18), highRise(random, 91, 90, 15)]) {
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
