import * as THREE from 'three'
import { createSkyline, loadSkyline } from './skyline.js'
import { createWeather } from './weather.js'
import { createClock } from './clock.js'
import { createPrecipitation } from './precipitation.js'
import { createInterior } from './interior.js'
import { createStationFlow } from './catStation.js'
import { createCats } from './cats.js'
import { createCompanion } from './companion.js'
import { createComputer, loadPortfolio } from './computer.js'
import { createDesk } from './desk.js'
import { createDeskLift } from './bedroomDesk.js'
import { displays } from './displays.js'
import { setupControls } from './controls.js'
import { createPlayerBody } from './player/body.js'
import { createSound } from './sound.js'
import { createMirror } from './mirror.js'
import { createCabinetDoor } from './cabinetDoor.js'
import { createLaundryCloset } from './laundryCloset.js'
import { createShoeCloset } from './shoeCloset.js'
import { layout } from './entryLayout.js'
import { createBedroomPocket, createPocket } from './pocket.js'
import { createFixtures } from './fixtures.js'
import { bufferSize, createFrameClock, createResolution } from './resolution.js'
import { createVisibility } from './visibility.js'

const view = document.querySelector('#view')
const loading = document.querySelector('#loading')

function lightApartment(scene, renderer, compact, fixtures) {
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
  // Cover the bedroom and the taller projection of the far entry wall.
  Object.assign(sun.shadow.camera, { left: -9.5, right: 4.5, bottom: -5, top: 6.4, near: 0.5, far: 22 })
  sun.shadow.normalBias = 0.009
  sun.shadow.bias = -0.00024
  scene.getObjectByName('Apartment').castShadow = true
  const bounce = new THREE.DirectionalLight(0xffdcc6, 0.78)
  bounce.position.set(-2, 2, 5)
  scene.add(bounce)
  const monitor = new THREE.PointLight(0x9eb5ff, 0.18, 1.5, 1.8)
  monitor.position.set(0, 1.13, 0.82)
  const kitchen = new THREE.PointLight(0xfff8ee, 0, 4.1, 1.65)
  kitchen.position.set(0, 2.6, 5.8)
  scene.add(monitor, kitchen)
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
    kitchen.intensity = fixtures.isOn('kitchen') ? 1.12 + 2.1 * night + 0.65 * overcast : 0
  }
}

function createEnvironment(scene, touch, clock, layers) {
  const sky = createSkyline(scene, layers)
  const precipitate = createPrecipitation(scene, touch)
  const getWeather = createWeather()
  clock.onMinute((time) => {
    document.querySelector('#localTime').textContent = 'Jersey City · ' + time
  })
  const outside = { ...getWeather() }
  const factors = ['day', 'dusk', 'night', 'clouds', 'wind', 'windSpeed', 'fog', 'rain', 'snow']
  let last
  return function update(time, dt, covered = false) {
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
    if (covered) return outside
    sky(time, dt, outside)
    precipitate(time, outside)
    return outside
  }
}

async function start() {
  // Capture the first gesture even while the display textures are loading.
  const sound = createSound()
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
  const portfolio = loadPortfolio()
  const [textures, layers] = await Promise.all([displays(clock), loadSkyline()])
  const exterior = new THREE.Group()
  exterior.name = 'Hudson'
  scene.add(exterior)
  const environment = createEnvironment(exterior, touch, clock, layers)
  const pocket = createPocket()
  const bedroomPocket = createBedroomPocket()
  sound.setListener(camera, pocket, bedroomPocket)
  const fixtures = createFixtures()
  const obstacles = createInterior(scene, clock, pocket, fixtures, bedroomPocket)
  const stationFlow = createStationFlow(scene)
  const lift = createDeskLift(scene.getObjectByName('Bedroom desktop'), () => {
    renderer.shadowMap.needsUpdate = true
  })
  const mirror = createMirror(scene, touch, pocket, fixtures)
  const cabinet = createCabinetDoor(scene, touch, mirror)
  const closet = createShoeCloset(scene, layout.landingLeft, layout.closetZ)
  const laundry = createLaundryCloset(scene, layout.landingRight, layout.laundryZ)
  const desk = createDesk(scene, textures)
  const pets = createCats(scene, Math.random, pocket, bedroomPocket)
  const companion = createCompanion(scene)
  const visibility = createVisibility(scene, desk, exterior, pocket, pets.cats, bedroomPocket)
  const typist = scene.getObjectByName('Companion')
  const player = createPlayerBody(scene)
  const light = lightApartment(scene, renderer, touch, fixtures)
  const computer = createComputer(desk.screen, camera, view, sound, portfolio)
  const game = setupControls({
    view, camera, desk, lift, pets, computer, sound, blockers: visibility.blockers,
    tub: scene.getObjectByName('Tub slider'),
    cabinet,
    closet, laundry,
    fixtures,
    doors: [
      { pocket, panel: scene.getObjectByName('Bathroom door'), label: 'bathroom door' },
      { pocket: bedroomPocket, panel: scene.getObjectByName('Bedroom door'), label: 'bedroom door' },
    ],
    obstacles: [...obstacles, ...desk.obstacles],
  })
  const resolution = createResolution(touch)
  const frames = createFrameClock()
  // Match the opaque #game.reading backdrop in style.css, including landscape.
  const compactReader = window.matchMedia('(max-width: 1024px), (max-height: 570px)')
  let bufferPending = false
  let width = 0, height = 0, density = 0
  let time = 0
  function sizeBuffer() {
    bufferPending = false
    const [w, h] = bufferSize(width, height, density, touch, resolution.quality)
    if (view.width !== w || view.height !== h) renderer.setSize(w, h, false)
  }
  function resize() {
    const w = view.clientWidth, h = view.clientHeight
    if (!w || !h || (w === width && h === height && density === devicePixelRatio)) return
    width = w
    height = h
    density = devicePixelRatio
    mirror.invalidate()
    resolution.reset()
    frames.reset()
    // A toolbar resize or rotation in the reader needs no new GL buffer
    // until the first frame that exposes the apartment again.
    bufferPending = true
    game.resize(w / h)
  }
  // Browser toolbars and fullscreen can trigger both events for one change.
  new ResizeObserver(resize).observe(view)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', () => {
    mirror.invalidate()
    frames.reset()
    resolution.reset()
    if (!document.hidden) resize()
  })
  resize()
  function draw(now) {
    if (document.hidden) return
    const covered = computer.zoomed && compactReader.matches
    const elapsed = frames.step(now, computer.zoomed, covered)
    if (elapsed === null) return
    if (covered) {
      // Freeze scene time and physics. Use wall time for the audio mixer so
      // it can follow weather changes while the visitor reads.
      sound.update(game.state, environment(time, elapsed, true), now * 0.001)
      return
    }
    const dt = Math.min(0.085, elapsed)
    // Intentionally skipped frames say nothing about GPU load.
    if (bufferPending || (!computer.zoomed && resolution.sample(elapsed))) sizeBuffer()
    time += dt
    game.update(dt)
    desk.update(time)
    player(camera, game.state, time, dt)
    const outside = environment(time, dt)
    light(outside)
    sound.update(game.state, outside, now * 0.001)
    pets.update(time, dt, camera.position)
    const frustum = visibility.apply(camera, renderer.shadowMap.needsUpdate)
    stationFlow(time, camera.position)
    textures.update(time)
    // The island is also visible through the bathroom doorway in the mirror.
    const inMirror = mirror.visible(camera.position, frustum)
    if (typist.visible || (inMirror && !pocket.closed)) companion(time, dt)
    const cabinetPass = cabinet.render(renderer, camera.position, frustum, visibility.apply, now)
    if (mirror.render(renderer, camera.position, inMirror, visibility.apply, now, camera.quaternion) || cabinetPass) {
      visibility.apply(camera)
    }
    renderer.render(scene, camera)
    computer.project(width, height)
  }
  draw(performance.now())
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
