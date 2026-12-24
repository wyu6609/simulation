import * as THREE from 'three'
import { cityShader, skyMaterial, cityMaterial } from './atmosphere.js'

// Heights relative to the living-room floor. Cylinders give the distant islands
// a continuous silhouette, even when looking along the glass from the bedroom.
const RIVER = -21
const SUN = 0.308
const TAU = 2 * Math.PI
const ISLAND = 820

function bitmap(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')
}

function pixels(ctx) {
  const texture = new THREE.CanvasTexture(ctx.canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  return texture
}

function rectangle(ctx, color, x, y, w, h) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

function cloudBanks(random) {
  const width = 3072,
    horizon = 768,
    unit = width / TAU
  const ctx = bitmap(width, horizon + 32)
  const rect = (...args) => rectangle(ctx, ...args)
  const sx = width / 2 + Math.round(SUN * unit)
  // Build each bank of clouds from overlapping pixel ellipses. Layering the
  // same lobes at successively higher offsets leaves stepped, sunlit edges.
  function cloud(x, elevation, w, h, colors) {
    const y = horizon - elevation
    const lobes = [
      [0, 0, 0.49, 0.08],
      [-0.09, -0.13, 0.3, 0.24],
    ]
    for (let i = 0; i < 34; i++) {
      const p = random() - 0.5
      const r = (0.15 + random() * 0.5) * Math.max(0.08, 1 - 4 * p * p)
      lobes.push([p, -r * 0.62, 0.024 + 0.17 * r, r * 0.72])
    }
    colors.forEach((color, layer) => {
      for (const [dx, dy, rx, ry] of lobes) {
        const hh = ry * h * (1 - 0.082 * layer)
        const cy = y + dy * h - layer * (1 + h * 0.045)
        const cx = x + dx * w + Math.sign(x - sx) * layer * rx * w * 0.058
        for (let j = Math.ceil(-hh); j <= hh; j++) {
          const radius = rx * w * Math.sqrt(1 - (j / hh) ** 2)
          rect(color, cx - radius, cy + j, radius * 2, 1)
        }
      }
    })
    if (h > 21) {
      for (const [dx, dy, rx, ry] of lobes.slice(3, 15)) {
        const cx = x + dx * w,
          cy = y + (dy - ry * 0.2) * h
        rect('#ff9b9566', cx - rx * w, cy, 1.8 * rx * w, 1)
        rect('#ffb58866', cx, cy + 1, rx * w * 0.55, 1)
      }
    }
    for (let i = 0; i < 18; i++) {
      rect(
        colors[i % 2],
        x + (random() - 0.64) * w,
        y + random() * 0.38 * h,
        (random() * 0.19 + 0.015) * w,
        1 + random(),
      )
    }
  }
  const gold = ['#ffdf89', '#ffb47a', '#ff927f']
  const pink = ['#ffd68e', '#ffa182', '#ec758b', '#c26490']
  const mauve = ['#ffb18c', '#fa878e', '#be6396', '#8a5a9b']
  for (let i = 0; i < 64; i++) {
    const x = random() * width
    if (Math.abs(x - width / 2) < 540) continue
    const h = random() * 260
    cloud(x, 35 + h, 80 + random() * 260, 12 + 0.21 * h, h > 135 ? mauve : pink)
  }
  const bank = (dx, ...args) => cloud(width / 2 + dx, ...args)
  bank(-425, 53, 284, 23, gold)
  bank(-323, 115, 253, 52, pink)
  bank(-69, 61, 232, 17, gold)
  bank(90, 79, 136, 7, gold)
  bank(242, 60, 220, 22, gold)
  bank(335, 127, 261, 47, pink)
  bank(-45, 126, 101, 10, pink)
  bank(-96, 179, 302, 37, mauve)
  bank(-360, 194, 290, 75, mauve)
  bank(210, 218, 249, 44, mauve)
  bank(453, 183, 299, 61, mauve)
  bank(95, 319, 483, 40, mauve)
  const map = pixels(ctx)
  map.wrapS = THREE.RepeatWrapping
  return map
}

function island(random, layer) {
  const width = 4096,
    height = 256,
    base = height - 5
  const ctx = bitmap(width, height)
  const rect = (...args) => rectangle(ctx, ...args)
  const cx = width / 2
  const sx = cx + Math.round((SUN * width) / TAU)
  const shades = [
    ['#b77391', '#e49895', '#cf8497', '#f59e88'],
    ['#675681', '#a06486', '#7c5c89', '#c4778e'],
    ['#414572', '#535488', '#524777', '#976088'],
  ][layer]
  const side = ['#fdaf8e', '#e28d87', '#ad7388'][layer]
  const glint = ['#ffbd8b', '#ffb084', '#ffd095'][layer]
  function tower(x, w, h, tier) {
    const y = base - h,
      lit = Math.floor(w * (0.18 + random() * 0.31))
    const left = x > sx,
      face = left ? x + lit : x
    const color = shades[Math.floor(random() * 4)]
    const pitch = random() < 0.6 ? 3 : 4
    const light = left ? x : x + w - lit
    if (tier) {
      rect(color, x + 3, y - 5, w - 6, 7)
      rect(color, x + 6, y - 8, w - 12, 7)
    }
    if (random() < 0.6) rect(color, x + w * 0.35, y - (tier ? 8 : 0) - random() * 12, 1, 14)
    rect(color, x, y, w, h)
    rect(side, light, y, lit, h)
    rect(glint, light + (left ? 0 : lit - 1), y + 1, 1, h - 2)
    rect(glint, x, y, w, 1)
    if (layer === 0) return
    if (random() < 0.3) {
      for (let i = 1; i < w - lit; i += 3) rect('#d990b23d', face + i, y + 1, 1, h)
    }
    for (let j = y + 2; j < base - 2; j += pitch) {
      rect('#24194a47', face, j, w - lit, 1)
      rect('#91487473', light, j, lit, 1)
      for (let i = 1; i < w - 1; i += 3) {
        const n = random()
        if (n < 0.32) rect(n < 0.14 ? '#ffe798' : '#ffac76', x + i, j, pitch - 2, 1)
      }
    }
  }
  for (let x = -10; x < width; ) {
    const w = Math.floor(11 + random() * (layer === 0 ? 27 : 18))
    const h = [28, 35, 13][layer] + Math.floor(random() ** 1.7 * [46, 57, 31][layer])
    tower(x, w, h, w > 16 && random() < 0.35)
    x += w + Math.floor(random() * 8) - 4
  }
  rect(shades[0], 0, base - 13, width, 18)
  if (layer === 1) {
    // One World Trade Center: changing triangular facets, roof parapet, spire.
    const x = cx - 160,
      y = base - 151
    for (let i = 0; i <= 151; i++) {
      const r = Math.round(12 + i * 0.07)
      const mid = Math.round(-11 + i * 0.2)
      rect('#60568a', x - r, y + i, 2 * r, 1)
      rect(i % 3 ? '#916e9c' : '#ae789a', x - r, y + i, r + mid, 1)
      rect(i % 3 ? '#f0988d' : '#ffbf84', x - mid + 7, y + i, Math.max(0, r + mid - 7), 1)
      rect('#ffc282', x + r, y + i, 1, 1)
      if (i % 2 === 0) rect('#ffd392', x - r + random() * r, y + i, 2, 1)
    }
    rect('#685078', x - 8, y - 3, 17, 3)
    rect('#785379', x - 1, y - 30, 3, 28)
    rect('#5b4c83', x, y - 40, 1, 40)
    rect('#ffebaf', x + 1, y - 27, 1, 22)
    rect('#ffede9', x - 1, y - 40, 3, 2)
    tower(cx - 254, 25, 101, true)
    tower(cx - 205, 22, 79, false)
    tower(cx - 118, 32, 93, true)
    tower(cx - 67, 21, 118, false)
    tower(cx + 37, 30, 98, false)
    tower(cx + 317, 25, 115, true)
  }
  if (layer === 2) {
    for (let i = 0; i < 6; i++) {
      const x = cx - 222 + 34 * i
      const h = [59, 74, 85, 65, 53, 47][i]
      tower(x, 31, h, true)
      if (i === 2 || i === 3) {
        for (let j = 0; j < 12; j++) {
          const r = i === 2 ? Math.sqrt(144 - j * j) : 12 - j
          rect('#554775', x + 15 - r, base - h - 5 - j, r * 2, 1)
          rect('#de9595', x + 14 + r, base - h - 5 - j, 2, 1)
        }
      }
    }
    rect('#343461', 0, base - 4, width, 9)
    for (let i = 0; i < width; i += 4) rect('#ffc37a', i, base, random() * 3, 1)
  }
  return pixels(ctx)
}

function hudson(reflection, sky) {
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(2600, 2600),
    new THREE.ShaderMaterial({
      uniforms: {
        city: { value: reflection },
        ...sky,
        radius: { value: ISLAND },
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
            (slope + ray.y/radius) * 2.54648 + (wave-.5)*.064);
          vec4 building = texture2D(city, clamp(uv, 0., 1.));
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
  const h = stories * 3.2
  const walls = new THREE.BoxGeometry(25, h, 24)
  const sunlit = new THREE.Color(warm ? '#ffa87b' : '#b698ca')
  const colors = new Float32Array(walls.attributes.position.count * 3).fill(1)
  // BoxGeometry starts with the two side faces, four vertices each.
  for (let i = 0; i < 8; i++) sunlit.toArray(colors, i * 3)
  walls.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const trim = new THREE.MeshBasicMaterial({ color: warm ? '#d68c82' : '#795f7e' })
  const tower = new THREE.Mesh(walls, new THREE.MeshBasicMaterial({ map, vertexColors: true }))
  tower.position.y = h / 2
  group.add(tower)
  const cap = new THREE.Mesh(new THREE.BoxGeometry(26, 1, 25), trim)
  cap.position.y = h
  group.add(cap)
  const top = new THREE.Mesh(new THREE.BoxGeometry(15, 4, 12), new THREE.MeshBasicMaterial({ color: '#564468' }))
  top.position.y = h + 2
  group.add(top)
  group.position.set(x, RIVER, -depth)
  group.rotation.y = warm ? 0.19 : -0.22
  return group
}

function ferry() {
  const ctx = bitmap(96, 21)
  const rect = (...args) => rectangle(ctx, ...args)
  for (let i = 0; i < 5; i++) rect('#362f54', 13 + i, 16 + i, 83 - 3 * i, 1)
  rect('#f57562', 13, 15, 82, 1)
  rect('#ffe6c6', 18, 10, 68, 5)
  rect('#ffe6c6', 28, 6, 51, 4)
  rect('#433456', 25, 5, 55, 1)
  rect('#433456', 54, 0, 1, 6)
  rect('#ffd986', 52, 1, 5, 1)
  for (let i = 20; i < 82; i += 5) {
    rect('#483761', i, 11, 4, 3)
    if (i > 29 && i < 76) rect('#483761', i, 7, 4, 3)
  }
  rect('#ffebc4', 3, 19, 15, 1)
  rect('#ffebc4', 0, 20, 18, 1)
  return new THREE.Mesh(
    new THREE.PlaneGeometry(32, 7),
    new THREE.MeshBasicMaterial({ map: pixels(ctx), alphaTest: 0.4 }),
  )
}

// The towers on either side are outside the usual desk view. Keep
// their bounds separate from the waterfront park and two peninsulas.
function shore(random, buildings) {
  const blocks = [],
    leaves = [],
    sides = []
  const block = (color, x, z, w, d, h = 0, y = RIVER) => blocks.push([color, x, y + h / 2, z, w, h, d])
  const grass = '#515269',
    paving = '#a1717e',
    granite = '#464064'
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
    for (let i = 0; i < 20; i++) {
      block('#da9278', sign * 62, -29 - 4 * i, 0.15, 1.2, 2.2)
      block('#da9278', sign * (2 + 4 * i), -18, 1.2, 0.15, 2.2)
    }
    let start = blocks.length
    for (let i = 0; i < 11; i++) {
      const x = sign * (30 + i * 21)
      const floors = 3 + Math.floor(random() * 9)
      const roof = RIVER + 2 + floors * 3
      block('#645279', x, 1, 19, 21, 2 + floors * 3)
      block('#916680', x, 1, 20, 22, 0.6, roof)
      block('#524667', x, 1, 7, 8, 3, roof + 0.6)
      for (let floor = 0; floor < floors; floor++) {
        const floorY = RIVER + 3 + floor * 3
        block('#cb8781', x, 1, 19.2, 21.2, 0.3, floorY - 0.8)
        for (let j = 0; j < 6; j++) {
          block(random() < 0.21 ? '#ffb370' : '#38355b', x - sign * 9.5, -7 + j * 3, 0.3, 2, 1.7, floorY)
        }
      }
    }
    sides.push(blocks.splice(start))
    start = blocks.length
    for (let i = 0; i < 8; i++) {
      const x = sign * (109 + i * 22),
        h = 20 + random() * 36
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
  batch(cube, blocks)
  for (const side of sides) {
    const towers = batch(cube, side)
    towers.computeBoundingBox()
    buildings.push(towers)
  }
  // A single box across the waterfront kept all 424 leaf clusters in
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

export function createSkyline(scene) {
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
  let seed = 143
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 96, 36, Math.PI / 2, TAU, 0, (TAU * 800) / 3072),
    skyMaterial(cloudBanks(random), sky),
  )
  dome.scale.x = -1
  // Populate depth with the room first. Expensive sky and water fragments
  // can then be rejected behind the monitor, furniture and window frames.
  dome.renderOrder = 5
  scene.add(dome)
  const layers = [1150, ISLAND, 655].map((radius, layer) => {
    const height = (TAU * radius) / 16
    const map = island(random, layer)
    // Preserve single-pixel windows instead of blending them into the facade.
    map.minFilter = THREE.NearestFilter
    map.generateMipmaps = false
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, height, 128, 1, true),
      cityMaterial(map, sky, layer),
    )
    band.position.y = RIVER + height / 2
    band.renderOrder = 4 - layer
    band.scale.x = -1
    scene.add(band)
    return map
  })
  const boat = ferry()
  const surroundings = new THREE.Group()
  const buildings = []
  scene.userData.buildings = buildings
  surroundings.add(boat, highRise(random, -77, 74, 18), highRise(random, 91, 90, 15), shore(random, buildings))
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
    boat.position.set(((time * 4 + 275) % 640) - 320, RIVER + 3.45 + 0.07 * Math.sin(time * 2), -146)
  }
}
