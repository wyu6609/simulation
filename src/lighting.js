import * as THREE from 'three'
import { installBounce } from './bounce.js'
import { registerTextures } from './disposeRooms.js'
import { bed, bedside } from './bedroomLayout.js'

export function lightApartment(scene, renderer, compact, fixtures) {
  const ambient = new THREE.HemisphereLight(0xffefd9, 0xaca0b5, 1.95)
  scene.add(ambient)
  const sun = new THREE.DirectionalLight(0xffce90, 2.25)
  sun.position.set(3, 5.2, -6)
  sun.target.position.set(0, 0, 3)
  scene.add(sun, sun.target)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  // Cache the sun pass between furniture adjustments. Cats use contact shadows.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  sun.castShadow = true
  const shadowSize = compact ? 1024 : 2048
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  // Bounds in light space include the bedroom corner and high entry trim.
  Object.assign(sun.shadow.camera, { left: -9.5, right: 4.5, bottom: -3.1, top: 6.25, near: 3.8, far: 18 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = compact ? 0.011 : 0.007
  sun.shadow.bias = -0.00024
  const structure = scene.getObjectByName('Apartment')
  structure.castShadow = true
  // A broad diffuse return from the back wall avoids a second, false sun
  // reflection at grazing angles on the granite and varnished floor.
  const bounce = new THREE.HemisphereLight(0xffdcc6, 0, 0.44)
  bounce.position.set(-2, 2, 5)
  scene.add(bounce)
  const monitor = new THREE.PointLight(0x9eb5ff, 0.18, 1.5, 1.8)
  monitor.position.set(0, 1.13, 0.82)
  // The flush diffuser directs light into the room, not back into the
  // nearby ceiling. A wide downward cone eliminates the circular hotspot
  // from the former omnidirectional point light without losing task light.
  const kitchen = new THREE.SpotLight(0xfff8ee, 0, 4.1, Math.PI * 0.46, 0.22, 1.65)
  kitchen.name = 'Kitchen ceiling downlight'
  kitchen.position.set(0, 2.6, 5.8)
  kitchen.target.position.set(0, 0, 5.8)
  scene.add(monitor, kitchen, kitchen.target)
  // Weather and switches change light uniforms, never their transforms.
  for (const root of [ambient, sun, sun.target, bounce, monitor, kitchen, kitchen.target]) {
    root.updateMatrix()
    root.matrixAutoUpdate = false
  }
  const daylight = new THREE.Color(0xfff4dd)
  const sunset = new THREE.Color(0xffce90)
  const moonlight = new THREE.Color(0x80aaff)
  const floor = scene.getObjectByName('Walnut floor').material
  const spill = installRoomLight(structure, floor)
  const indirect = installBounce(scene)
  let revision = -1, lastDay, lastNight, lastOvercast
  return function update({ day, night, clouds, fog, rain, snow }) {
    // The static shadow map already projects the desk and individual window
    // frames. The floor catches that light directly, including in moonlight.
    const overcast = Math.max(fog, clouds, rain, snow)
    indirect.contacts?.()
    if (revision === fixtures.revision && day === lastDay && night === lastNight && overcast === lastOvercast) return
    lastDay = day
    lastNight = night
    lastOvercast = overcast
    if (revision !== fixtures.revision) {
      revision = fixtures.revision
      spill.set(+fixtures.isOn('reading'), +fixtures.isOn('bedLeft'), +fixtures.isOn('bedRight'))
    }
    sun.color.copy(sunset).lerp(daylight, day).lerp(moonlight, night)
    indirect(sun.color,day,night,overcast,fixtures)
    sun.intensity = (2.32 - 1.92 * night) * (1 - 0.92 * overcast)
    ambient.color.setRGB(1 - night * 0.65, 0.82 + 0.14 * day - 0.41 * night, 0.68 + day * 0.32 + 0.21 * night)
    ambient.intensity = 1.92 - 0.76 * night + 0.13 * overcast
    bounce.intensity = 0.4 + 0.09 * night
    monitor.intensity = 0.2 + 0.39 * night
    kitchen.intensity = fixtures.isOn('kitchen') ? 1.12 + 2.1 * night + 0.65 * overcast : 0
  }
}

// Single 126 KiB lookup shared by the floor and architecture. Bake from the
// actual wall spans, leaving openings clear. Only touch nearby texels.
const width = 192, height = 168, scale = width / 14
function bakeRoomLight({ walls, mounts }) {
  const pixels = new Uint8Array(width * height * 4)
  // Clip a lamp to the same side of each partition as its shade. Feather
  // the light as a ray grazes a jamb, leaving actual openings unobstructed.
  function transmission(x, z, px, pz) {
    let amount = 1
    for (const wall of walls) {
      const across = wall.w > wall.d
      const from = across ? z - wall.z : x - wall.x
      const to = across ? pz - wall.z : px - wall.x
      if (from * to >= 0) continue
      const t = from / (from - to)
      const hit = across ? x + (px - x) * t - wall.x : z + (pz - z) * t - wall.z
      const clearance = Math.abs(hit) - Math.max(wall.w, wall.d) / 2
      if (clearance <= -0.08) return 0
      amount = Math.min(amount, THREE.MathUtils.smoothstep(clearance, -0.08, 0.24))
    }
    return amount
  }
  function stamp(x, z, w, d, radius, channel) {
    const u = (x + 4) * scale, v = (z + 0.5) * scale
    const halfW = w * scale / 2, halfD = d * scale / 2, r = radius * scale
    const x0 = Math.max(0, Math.floor(u - halfW - r)), x1 = Math.min(width, u + halfW + r)
    const z0 = Math.max(0, Math.floor(v - halfD - r)), z1 = Math.min(height, v + halfD + r)
    for (let j = z0; j < z1; j++) {
      const dz = Math.max(0, Math.abs(j + 0.5 - v) - halfD)
      for (let i = x0; i < x1; i++) {
        const dx = Math.max(0, Math.abs(i + 0.5 - u) - halfW)
        const t = Math.max(0, 1 - (dx * dx + dz * dz) / (r * r))
        if (t === 0) continue
        const pass = channel < 2 ? 1 : transmission(x, z, (i + 0.5) / scale - 4, (j + 0.5) / scale - 0.5)
        const at = (width * j + i) * 4 + channel
        pixels[at] = Math.max(pixels[at], Math.round(255 * t * t * pass))
      }
    }
  }
  // Separate perpendicular walls so corners have slightly deeper occlusion.
  for (const { x, z, w, d } of walls) stamp(x, z, w, d, 0.48, w > d ? 0 : 1)
  for (const [x, z] of mounts) stamp(x, z, 0, 0, 2.18, 2)
  stamp(-3.111, 4.91, 0, 0, 1.78, 3)
  for (const sign of [-1, 1]) stamp(bed.x + sign * bedside.offset, bedside.z, 0, 0, 1.25, 3)
  const map = new THREE.DataTexture(pixels, width, height)
  map.minFilter = map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

// The main and mirror cameras share world-space light. Affect diffuse fill
// without tinting glass, emissive lights or the grain's specular highlights.
function installRoomLight(structure, floor) {
  const field = bakeRoomLight(structure.userData.plan)
  registerTextures(structure, field)
  const lamps = new THREE.Vector3(1, 1, 1)
  // Unfinished props can share the builder's plain material. Keep their
  // lighting separate from the walls even when they sit flush against one.
  structure.material = structure.material.clone()
  for (const material of [structure.material, floor]) {
    const prepare = material.onBeforeCompile
    material.onBeforeCompile = shader => {
      prepare.call(material, shader)
      shader.uniforms.roomLight = { value: field }
      shader.uniforms.lampPower = { value: lamps }
      shader.vertexShader = 'varying vec4 vRoom;\n' + shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vRoom = vec4((modelMatrix * vec4(transformed, 1.0)).xyz, abs(normal.y));
      `)
      shader.fragmentShader = `
        varying vec4 vRoom;
        uniform sampler2D roomLight;
        uniform vec3 lampPower;
      ` + shader.fragmentShader.replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        vec4 field = texture2D(roomLight, (vRoom.xz + vec2(4.0, 0.5)) * vec2(${scale / width}, ${scale / height}));
        float seam = 1.0 - smoothstep(0.0, 0.48, min(vRoom.y, 2.85 - vRoom.y));
        float join = mix(seam, max(field.r, field.g), vRoom.w);
        float contact = 1.0 - 0.25 * join - 0.19 * field.r * field.g;
        float depth = smoothstep(0.15, 6.5, vRoom.z);
        reflectedLight.indirectDiffuse *= mix(vec3(1.06, 1.11, 1.17), vec3(0.79, 0.76, 0.75), depth);
        float hall = field.b * (0.11 + 0.18 * smoothstep(0.4, 2.85, vRoom.y));
        float side = step(0.0, vRoom.x);
        float power = mix(lampPower.x, mix(lampPower.y, lampPower.z, step(${bed.x}, vRoom.x)), side);
        float above = abs(vRoom.y - mix(1.552, ${bedside.height}, side));
        float warm = field.a * power * (1.0 - smoothstep(0.0, 1.45, above));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * (vec3(0.46, 0.23, 0.083) * warm + vec3(1.0, 0.78, 0.56) * hall);
        reflectedLight.indirectDiffuse *= contact;
      `)
    }
  }
  return lamps
}
