import { createGarage } from './garage.js'
import { loadSurfaces } from './surfaceMaps.js'
import * as THREE from 'three'
import { qualityMenu } from './quality.js'
import { roomEffects, markEmitter } from './roomEffects.js'
import { apartmentProbe } from './reflections.js'
import { fiosIndicators } from './fios.js'
import { prepareTransforms } from './sceneTransforms.js'
import { createSkyline } from './skyline.js'
import { deskDepth } from './sky/deskDepth.js'
import { createWindowPass } from './sky/view.js'
import { createWeather } from './weather.js'
import { createClock } from './clock.js'
import { createPrecipitation } from './precipitation.js'
import { lightApartment } from './lighting.js'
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
import { createRefrigerator } from './refrigerator.js'
import { layout } from './entryLayout.js'
import { createBedroomPocket, createPocket } from './pocket.js'
import { createFixtures } from './fixtures.js'
import { bufferSize, createFrameClock, createResolution } from './resolution.js'
import { createVisibility } from './visibility.js'

const view = document.querySelector('#view')
const loading = document.querySelector('#loading')

function createEnvironment(scene, exterior, touch, clock, renderer) {
  const sky = createSkyline(exterior, renderer, touch)
  // Particles can pass right outside the glass, inside the distant camera's
  // near clip. Keep them in the room pass but cull with the same windows.
  const weatherLayer = new THREE.Group()
  weatherLayer.name = 'Window weather'
  scene.add(weatherLayer)
  const precipitate = createPrecipitation(weatherLayer, touch)
  const getWeather = createWeather()
  clock.onMinute((time) => {
    document.querySelector('#localTime').textContent = 'Jersey City · ' + time
  })
  const outside = { ...getWeather() }
  const factors = ['day', 'dusk', 'night', 'clouds', 'wind', 'windSpeed', 'fog', 'rain', 'snow']
  let last
  return function update(time, dt, covered = false, windowVisible = true) {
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
    sky(time, dt, outside, windowVisible)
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
    antialias: !touch,
    powerPreference: touch ? 'default' : 'high-performance',
  })
  const camera = new THREE.PerspectiveCamera(58, 1, 0.018, 3000)
  camera.rotation.order = 'YXZ'
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf7a68c)
  const clock = createClock()
  const portfolio = loadPortfolio()
  const [textures] = await Promise.all([displays(clock),loadSurfaces(renderer)])
  const outdoorScene = new THREE.Scene()
  const renderWindow = createWindowPass(renderer, scene, outdoorScene)
  const exterior = new THREE.Group()
  exterior.name = 'Hudson'
  outdoorScene.add(exterior)
  const environment = createEnvironment(scene, exterior, touch, clock, renderer)
  const pocket = createPocket()
  const bedroomPocket = createBedroomPocket()
  sound.setListener(camera, pocket, bedroomPocket)
  const fixtures = createFixtures()
  const obstacles = createInterior(scene, clock, pocket, fixtures, bedroomPocket)
  const updateNetwork = fiosIndicators(scene)
  const refrigerator = createRefrigerator(scene)
  const stationFlow = createStationFlow(scene)
  const lift = createDeskLift(scene.getObjectByName('Bedroom desktop'), () => {
    renderer.shadowMap.needsUpdate = true
  })
  const mirror = createMirror(scene, touch, pocket, fixtures)
  const cabinet = createCabinetDoor(scene, touch, mirror)
  const closet = createShoeCloset(scene, layout.landingLeft, layout.closetZ)
  const laundry = createLaundryCloset(scene, layout.landingRight, layout.laundryZ)
  const desk = createDesk(scene, textures)
  const deskMask = deskDepth(desk)
  exterior.add(deskMask)
  const pets = createCats(scene, Math.random, pocket, bedroomPocket)
  const companion = createCompanion(scene)
  const visibility = createVisibility(scene, desk, exterior, pocket, pets.cats, bedroomPocket)
  const typist = scene.getObjectByName('Companion')
  const player = createPlayerBody(scene)
  const light = lightApartment(scene, renderer, touch, fixtures)
  const laptop = scene.getObjectByName('Laptop screen')
  for (const surface of [desk.screen,desk.portrait,laptop,scene.getObjectByName('Light fixtures'),...desk.lights]) {
    if (surface) markEmitter(surface.material)
  }
  clock.onMinute(value => {
    const map = laptop.material.map
    const ctx = map.image.getContext('2d')
    ctx.fillStyle = '#272635'
    ctx.fillRect(709,0,91,20)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 12px sans-serif'
    ctx.fillText(value,718,14)
    map.needsUpdate = true
  })
  const probe = apartmentProbe(scene,renderer,fixtures)
  const effects = roomEffects(renderer)
  const quality = qualityMenu(renderer,scene,touch,effects.configure,exterior)
  await effects.ready()
  function renderApartment(eye) {
    if (exterior.visible) renderWindow(eye)
    else renderer.render(scene,eye)
  }
  const computer = createComputer(desk.screen, camera, view, sound, portfolio)
  const garage = createGarage(renderer,sound,loading)
  const game = setupControls({
    garage,
    view, camera, desk, lift, pets, computer, sound, blockers: visibility.blockers,
    tub: scene.getObjectByName('Tub slider'),
    cabinet,
    closet, laundry, refrigerator,
    fixtures,
    doors: [
      { pocket, panel: scene.getObjectByName('Bathroom door'), label: 'bathroom door' },
      { pocket: bedroomPocket, panel: scene.getObjectByName('Bedroom door'), label: 'bedroom door' },
    ],
    obstacles: [...obstacles, ...desk.obstacles, ...refrigerator.obstacles],
  })
  const resolution = createResolution(touch)
  const beginTransforms = prepareTransforms(scene)
  const frames = createFrameClock(touch)
  const stats = new URLSearchParams(location.search).get('debug') === 'performance'
    ? (await import('./performance.js')).performancePanel(renderer, [scene, outdoorScene], resolution, frames, effects, garage)
    : null
  // Capture also covers the on-screen buttons. Held inputs are tracked by
  // the controls so a long continuous joystick push never falls idle.
  const wake = () => frames.wake(performance.now())
  for (const event of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup', 'wheel']) {
    window.addEventListener(event, wake, { capture: true, passive: true })
  }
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
    const elapsed = frames.step(now, computer.zoomed, covered, game.interacting)
    if (elapsed === null) return
    if (covered) {
      // Freeze scene time and physics. Use wall time for the audio mixer so
      // it can follow weather changes while the visitor reads.
      sound.update(game.state, environment(time, elapsed, true), now * 0.001)
      return
    }
    const dt = Math.min(0.085, elapsed)
    stats?.begin()
    // Intentionally skipped frames say nothing about GPU load.
    if (bufferPending || (!computer.zoomed && !frames.idle && resolution.sample(elapsed))) sizeBuffer()
    time += dt
    game.update(dt)
    if (garage.active) {
      // Resolve door pushes before placing hands and feet relative to the eye.
      garage.update(camera,game.state.player,dt)
      const avatar = player(camera,game.state,time,dt,garage.scene)
      garage.draw(camera,avatar)
      sound.update(game.state,environment(time,dt,true),now*.001)
      stats?.end(now)
      return
    }
    desk.update(time)
    updateNetwork(time)
    player(camera, game.state, time, dt)
    pets.update(time, dt, camera.position)
    const frustum = visibility.apply(camera, renderer.shadowMap.needsUpdate)
    stationFlow(time, camera.position)
    textures.update(time)
    // The island is also visible through the bathroom doorway in the mirror.
    const inMirror = mirror.visible(camera.position, frustum)
    const outside = environment(time, dt, false, exterior.visible)
    light(outside)
    probe(outside,quality.value)
    sound.update(game.state, outside, now * 0.001)
    if (typist.visible || (inMirror && !pocket.closed)) companion(time, dt)
    beginTransforms()
    const cabinetPass = cabinet.render(renderer, camera.position, frustum, visibility.apply, now)
    if (mirror.render(renderer, camera.position, inMirror, visibility.apply, now, camera.quaternion) || cabinetPass) {
      visibility.apply(camera)
    }
    deskMask.visible = !game.state.walking && desk.screen.parent.visible && desk.portrait.parent.visible
    effects.draw(camera,renderApartment)
    computer.project(width, height)
    stats?.end(now)
  }
  draw(performance.now())
  if (!garage.busy) loading.hidden = true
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
