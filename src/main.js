import * as THREE from 'three'
import { createSkyline } from './skyline.js'
import { createWeather } from './weather.js'
import { createClock } from './clock.js'
import { createPrecipitation } from './precipitation.js'
import { createBedroomDoor, createInterior } from './interior.js'
import { createCats } from './cats.js'
import { createCompanion } from './companion.js'
import { createComputer } from './computer.js'
import { createDesk } from './desk.js'
import { displays } from './displays.js'
import { setupControls } from './controls.js'
import { createPlayerBody } from './player/body.js'
import { createSound } from './sound.js'
import { createMirror } from './mirror.js'
import { createVisibility } from './visibility.js'

const view = document.querySelector('#view')
const loading = document.querySelector('#loading')

function lightApartment(scene, renderer, compact) {
  const ambient = new THREE.HemisphereLight(0xffefd9, 0xaca0b5, 1.95)
  scene.add(ambient)
  const sun = new THREE.DirectionalLight(0xffce90, 2.25)
  sun.position.set(3, 5.2, -6)
  sun.target.position.set(0, 0, 3)
  scene.add(sun, sun.target)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  // Furnishings never move. Cats use animated contact shadows separately.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  sun.castShadow = true
  const shadowSize = compact ? 1024 : 2048
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  Object.assign(sun.shadow.camera, { left: -7, right: 7, bottom: -5, top: 5, near: 0.5, far: 22 })
  sun.shadow.normalBias = 0.009
  sun.shadow.bias = -0.00024
  scene.getObjectByName('Apartment').castShadow = true
  const bounce = new THREE.DirectionalLight(0xffdcc6, 0.78)
  bounce.position.set(-2, 2, 5)
  scene.add(bounce)
  const monitor = new THREE.PointLight(0x9eb5ff, 0.18, 1.5, 1.8)
  monitor.position.set(0, 1.13, 0.82)
  const pendants = new THREE.PointLight(0xffd798, 0, 3.5, 1.65)
  pendants.position.set(-0.14, 2.23, 5.17)
  scene.add(monitor, pendants)
  const daylight = new THREE.Color(0xfff4dd)
  const sunset = new THREE.Color(0xffce90)
  const moonlight = new THREE.Color(0x80aaff)
  const floor = scene.getObjectByName('Walnut floor').material
  return function update({ day, night, clouds, fog, rain, snow }) {
    // The static shadow map already projects the desk and individual window
    // frames. The floor catches that light directly, including in moonlight.
    const overcast = Math.max(fog, clouds, rain, snow)
    sun.color.copy(sunset).lerp(daylight, day).lerp(moonlight, night)
    sun.intensity = (2.38 - 1.48 * night) * (1 - 0.92 * overcast)
    floor.specular.copy(sun.color).multiplyScalar(0.037 + 0.034 * night)
    ambient.color.setRGB(1 - night * 0.65, 0.82 + 0.14 * day - 0.41 * night, 0.68 + day * 0.32 + 0.21 * night)
    ambient.intensity = 1.92 - 0.73 * night - 0.12 * overcast
    bounce.intensity = 0.79 + 0.23 * night
    monitor.intensity = 0.2 + 0.39 * night
    pendants.intensity = 0.57 + 1.95 * night + 0.54 * overcast
  }
}

function createEnvironment(scene, touch, clock) {
  const sky = createSkyline(scene)
  const precipitate = createPrecipitation(scene, touch)
  const getWeather = createWeather()
  clock.onMinute((time) => {
    document.querySelector('#localTime').textContent = 'Jersey City · ' + time
  })
  const outside = { ...getWeather() }
  const factors = ['day', 'dusk', 'night', 'clouds', 'wind', 'windSpeed', 'fog', 'rain', 'snow']
  let last
  return function update(time, dt) {
    const target = getWeather()
    if (last !== target) {
      last = target
      const status =
        target.source === 'offline'
          ? 'Weather unavailable'
          : target.label + ' · ' + target.temperature + '°F' + (target.source === 'cached' ? ' (cached)' : '')
      clock.update()
      document.querySelector('#weather').textContent = status
    }
    const blend = 1 - Math.exp(-dt * 1.65)
    for (const key of factors) outside[key] += (target[key] - outside[key]) * blend
    sky(time, dt, outside)
    precipitate(time, outside)
    return outside
  }
}

async function start() {
  const touch = window.matchMedia('(any-pointer: coarse)').matches
  const renderer = new THREE.WebGLRenderer({
    canvas: view,
    antialias: false,
    powerPreference: touch ? 'default' : 'high-performance',
  })
  const camera = new THREE.PerspectiveCamera(58, 1, 0.018, 3000)
  camera.rotation.order = 'YXZ'
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf7a68c)
  const clock = createClock()
  const textures = await displays(clock)
  const exterior = new THREE.Group()
  exterior.name = 'Hudson'
  scene.add(exterior)
  const environment = createEnvironment(exterior, touch, clock)
  const obstacles = createInterior(scene, clock)
  const bedroomDoor = createBedroomDoor(scene)
  const mirror = createMirror(scene, touch)
  const desk = createDesk(scene, textures)
  const pets = createCats(scene)
  const companion = createCompanion(scene)
  const visibility = createVisibility(scene, desk, exterior)
  const typist = scene.getObjectByName('Companion')
  const player = createPlayerBody(scene)
  const light = lightApartment(scene, renderer, touch)
  const sound = createSound()
  const computer = createComputer(desk.screen, camera, view, sound)
  const game = setupControls({
    view, camera, desk, pets, computer, sound, bedroomDoor, blockers: visibility.blockers,
    obstacles: [...obstacles, ...desk.obstacles, bedroomDoor.obstacle],
  })
  // Keep the DOM and live portfolio at native resolution. Only the game's
  // drawing buffer adapts to performance, with a lower cap on high-DPI phones.
  let quality = 1,
    samples = 0,
    seconds = 0
  function sizeBuffer(w, h) {
    const pixels = touch ? 850_000 : 1_670_000
    const scale = quality * Math.min(devicePixelRatio, Math.sqrt(pixels / (w * h)), touch ? 1.45 : 1)
    renderer.setSize(Math.round(w * scale), Math.round(h * scale), false)
  }
  function resize() {
    const w = view.clientWidth,
      h = view.clientHeight
    if (!w || !h) return
    samples = seconds = 0
    sizeBuffer(w, h)
    game.resize(w / h)
  }
  // Track the displayed canvas through browser toolbar and fullscreen changes.
  new ResizeObserver(resize).observe(view)
  window.addEventListener('resize', resize)
  resize()
  const wallpaper = new THREE.Box3().setFromObject(desk.portrait)
  const portraitCenter = wallpaper.getCenter(new THREE.Vector3())
  let last = performance.now(),
    time = 0
  function draw(now) {
    if (document.hidden) return
    const dt = Math.min(0.085, Math.max(0, (now - last) * 0.001))
    last = now
    time += dt
    game.update(dt)
    desk.update(time)
    player(camera, game.state, time, dt)
    const outside = environment(time, dt)
    light(outside)
    sound.update(game.state, outside, time)
    pets.update(time, dt, camera.position)
    const frustum = visibility.apply(camera, renderer.shadowMap.needsUpdate)
    if (frustum.intersectsBox(wallpaper)) {
      // At the far end of the room the portrait display is only a few
      // dozen pixels wide. Keep its clock live without uploading at 15 Hz.
      const distant = portraitCenter.distanceToSquared(camera.position) > 8
      textures.update(time, distant ? 6 : 15)
    }
    // The island is also visible through the bathroom doorway in the mirror.
    const inMirror = mirror.visible(camera.position, frustum)
    if (typist.visible || inMirror) companion(time, dt)
    if (touch && dt > 0) {
      samples++
      seconds += dt
      if (samples >= 30 && seconds >= 1.5) {
        const fps = samples / seconds
        const next = fps < 29 ? Math.max(0.68, quality - 0.16) : fps > 53 ? Math.min(1, quality + 0.08) : quality
        if (quality !== next) {
          quality = next
          sizeBuffer(view.clientWidth, view.clientHeight)
        }
        samples = seconds = 0
      }
    }
    mirror.render(renderer, camera.position, inMirror, visibility.apply)
    if (inMirror) visibility.apply(camera)
    renderer.render(scene, camera)
    computer.project()
  }
  draw(last)
  loading.hidden = true
  document.querySelector('#controls').hidden = false
  renderer.setAnimationLoop(draw)
  view.addEventListener('webglcontextlost', () => {
    loading.hidden = false
    loading.textContent = 'Restoring the apartment…'
  })
  view.addEventListener('webglcontextrestored', () => location.reload())
}

start().catch((error) => {
  console.error(error)
  loading.textContent =
    'The apartment needs WebGL 2. Try a browser with hardware acceleration enabled, or visit the portfolio above.'
})
