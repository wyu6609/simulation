import { loading } from './loading.js'
import { createGarage } from './garage.js'
import { loadSurfaces } from './surfaceMaps.js'
import * as THREE from 'three'
import { qualityMenu } from './quality.js'
import { roomEffects, markEmitter } from './roomEffects.js'
import { apartmentProbe } from './reflections.js'
import { fiosIndicators } from './fios.js'
import { prepareWalk, primeWaterfront } from './prepareWalk.js'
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
import { kitchenCompanion } from './companion.js'
import { createComputer, loadPortfolio } from './computer.js'
import { createDesk } from './desk.js'
import { createDeskLift } from './bedroomDesk.js'
import { disposeRooms } from './disposeRooms.js'
import { frameBudget } from './frameBudget.js'
import { bindDisplayClock, displays } from './displays.js'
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
  loading.step('Starting the apartment', 5)
  const sound = createSound()
  const touch = window.matchMedia('(any-pointer: coarse)').matches
  const renderer = new THREE.WebGLRenderer({
    canvas: view,
    antialias: !touch,
    powerPreference: touch ? 'default' : 'high-performance',
  })
  // Both indoor volumes and the window precipitation fit inside 48 m.
  // The Hudson and its reflection each use an independent distant camera.
  const camera = new THREE.PerspectiveCamera(58, 1, 0.018, 48)
  camera.rotation.order = 'YXZ'
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf7a68c)
  const clock = createClock()
  // Transcode materials in parallel with models that don't sample those
  // maps. Progress combines the two jobs, even on a warm browser cache.
  const portfolio = loadPortfolio(touch)
  let fraction = 0, built = 0
  function report() {
    loading.step(built < 20 ? 'Setting up the apartment' : 'Finishing materials', 10+built+Math.round(30*fraction))
  }
  loading.step('Setting up the apartment', 10)
  const surfaces = loadSurfaces(renderer, done => { fraction = done; report() })
  const screens = displays(clock)
  const pocket = createPocket()
  const bedroomPocket = createBedroomPocket()
  sound.setListener(camera, pocket, bedroomPocket)
  await loading.stage('Setting up the apartment', 10 + Math.round(30*fraction))
  const pets = createCats(scene, Math.random, pocket, bedroomPocket)
  const player = createPlayerBody(scene)
  // Avoid generating the reflection-only face on the first walking frame.
  const directGarage = new URLSearchParams(location.search).get('view') === 'garage'
  if (!directGarage) player.prepareHead()
  const refrigerator = createRefrigerator(scene)
  built = 10
  report()
  const textures = await screens
  const desk = createDesk(scene, textures)
  textures.bindMain(desk.screen.material)
  built = 20
  report()
  await surfaces
  await loading.stage('Building the waterfront', 62)
  const outdoorScene = new THREE.Scene()
  const renderWindow = createWindowPass(renderer, scene, outdoorScene)
  const exterior = new THREE.Group()
  exterior.name = 'Hudson'
  outdoorScene.add(exterior)
  const environment = createEnvironment(scene, exterior, touch, clock, renderer)
  await loading.stage('Furnishing the rooms', 74)
  const fixtures = createFixtures()
  const obstacles = createInterior(scene, clock, pocket, fixtures, bedroomPocket)
  const updateNetwork = fiosIndicators(scene)
  const stationFlow = createStationFlow(scene)
  const lift = createDeskLift(scene.getObjectByName('Bedroom desktop'), () => {
    renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled
  })
  const mirror = createMirror(scene, touch, pocket, fixtures)
  const cabinet = createCabinetDoor(scene, touch, mirror)
  const closet = createShoeCloset(scene, layout.landingLeft, layout.closetZ)
  const laundry = createLaundryCloset(scene, layout.landingRight, layout.laundryZ)
  const deskMask = deskDepth(desk)
  exterior.add(deskMask)
  await loading.stage('Preparing the lighting', 85)
  const companion = kitchenCompanion(scene)
  const visibility = createVisibility(scene, desk, exterior, pocket, pets.cats, bedroomPocket)
  const light = lightApartment(scene, renderer, touch, fixtures)
  const laptop = scene.getObjectByName('Laptop screen')
  for (const surface of [desk.screen,desk.portrait,laptop,scene.getObjectByName('Light fixtures'),...desk.lights]) {
    if (surface) markEmitter(surface.material)
  }
  bindDisplayClock(laptop.material, clock, value => {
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
  // Three includes the shadow filter in program keys even on unlit
  // materials. Queue these links only after the initial tier is known.
  const primed = !directGarage && primeWaterfront(renderer,camera,outdoorScene)
  if (!directGarage) companion.prepare()
  await effects.ready()
  await loading.stage('Rendering the apartment', 94)
  function renderApartment(eye) {
    if (exterior.visible) renderWindow(eye)
    else renderer.render(scene,eye)
  }
  const computer = createComputer(desk.screen, camera, view, sound, portfolio)
  const garage = createGarage(renderer,sound,loading,quality,()=>{
    // Drop private framebuffers before allocating B1. Keep the apartment
    // geometry, textures, player and state warm for the instant desk return.
    effects.dispose()
    renderWindow.dispose()
    probe.release()
    cabinet.release()
    mirror.release()
  })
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
  const budget = frameBudget()
  const overlay = document.getElementById('showPerformance')
  let stats, disposed = false
  async function showStats() {
    if (!overlay.checked) {
      stats?.dispose()
      stats = null
      return
    }
    const {performancePanel} = await import('./performance.js')
    if (!disposed && overlay.checked && !stats) {
      stats = performancePanel(renderer,[scene,outdoorScene],resolution,frames,effects,garage,quality,budget)
    }
  }
  overlay.checked = new URLSearchParams(location.search).get('debug') === 'performance'
  overlay.addEventListener('change',showStats)
  if (overlay.checked) await showStats()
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
  let time = 0, garageTime = 0
  function sizeBuffer() {
    bufferPending = false
    const [w, h] = bufferSize(width, height, density, touch, resolution.quality, quality.value)
    if (view.width !== w || view.height !== h) renderer.setSize(w, h, false)
  }
  quality.select.addEventListener('change', () => {
    resolution.restart()
    budget.reset()
    bufferPending = true
    mirror.invalidate()
    frames.reset()
  })
  function resize() {
    const w = view.clientWidth, h = view.clientHeight
    if (!w || !h || (w === width && h === height && density === devicePixelRatio)) return
    width = w
    height = h
    density = devicePixelRatio
    mirror.invalidate()
    resolution.reset()
    budget.reset()
    frames.reset()
    // A toolbar resize or rotation in the reader needs no new GL buffer
    // until the first frame that exposes the apartment again.
    bufferPending = true
    game.resize(w / h, w, h)
  }
  // Browser toolbars and fullscreen can trigger both events for one change.
  const observer = new ResizeObserver(resize)
  observer.observe(view)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', () => {
    mirror.invalidate()
    frames.reset()
    resolution.reset()
    budget.reset()
    if (disposed) return
    if (!document.hidden) resize()
    renderer.setAnimationLoop(document.hidden ? null : draw)
  })
  resize()
  const warm = prepareWalk(renderer, camera, scene, outdoorScene, refrigerator, quality,
    () => !disposed && !document.hidden && !garage.active && !garage.busy && !game.interacting && !computer.zoomed,
    directGarage ? {
      prepareHead:player.prepareHead, prepareFace:companion.prepareFace, prepareCompanion:companion.prepare,
    } : { primed })
  let downstairs = garage.active, pausedSampling = false
  let playerPosed, companionPosed, poseDt, distantEye
  function prepareReflection(view, shadows) {
    visibility.apply(view, shadows, true)
    if (!playerPosed) {
      player(camera, game.state, time, poseDt, scene)
      playerPosed = true
    }
    if (!companionPosed) companionPosed = companion(time, poseDt, false, distantEye)
  }
  function draw(now) {
    if (document.hidden || garage.busy || disposed) return
    if (downstairs !== garage.active) {
      downstairs = garage.active
      frames.reset()
      budget.reset()
      resolution.reset()
    }
    const covered = !downstairs && computer.zoomed && compactReader.matches
    const elapsed = frames.step(now, computer.zoomed, covered, game.interacting)
    if (elapsed === null) return
    const paused = computer.zoomed || frames.idle
    if (paused !== pausedSampling) {
      if (!paused) resolution.reset()
      pausedSampling = paused
    }
    if (covered) {
      // Freeze scene time and physics. Use wall time for the audio mixer so
      // it can follow weather changes while the visitor reads.
      sound.update(game.state, environment(time, elapsed, true), now * 0.001, time)
      return
    }
    const dt = Math.min(0.085, elapsed)
    stats?.begin()
    // Intentionally skipped frames say nothing about GPU load.
    if (bufferPending) sizeBuffer()
    else if (!paused) {
      const step = budget.sample(elapsed,quality.tier,quality.ceiling,quality.automatic,resolution.quality,
        game.interacting,downstairs ? null : effects)
      if (step) {
        quality.shift(step)
        mirror.invalidate()
        resolution.reset()
        sizeBuffer()
      } else if (resolution.sample(elapsed,quality.value,game.interacting)) sizeBuffer()
    }
    const low = quality.tier <= 1
    game.update(dt)
    if (garage.active) {
      // Resolve door pushes before placing hands and feet relative to the eye.
      garageTime += dt
      garage.update(camera,game.state.player,dt,low)
      const avatar = player(camera,game.state,garageTime,dt,garage.scene)
      garage.draw(camera,avatar)
      sound.update(game.state,null,now*.001,time)
      stats?.end(now)
      return
    }
    time += dt
    updateNetwork(time)
    pets.update(time, dt, camera.position, low)
    const frustum = visibility.apply(camera, renderer.shadowMap.needsUpdate)
    desk.update(time, quality.tier===0)
    stationFlow(time, camera.position)
    textures.update(time)
    // The island is also visible through the bathroom doorway in the mirror.
    const inMirror = mirror.visible(camera.position, frustum)
    const outside = environment(time, dt, false, exterior.visible)
    light(outside)
    probe(outside,quality.value)
    sound.update(game.state, outside, now * 0.001, time)
    poseDt = dt
    distantEye = low ? camera.position : null
    playerPosed = false
    companionPosed = companion(time, dt, false, distantEye)
    beginTransforms()
    const cabinetPass = cabinet.render(renderer, camera.position, frustum, prepareReflection, now)
    if (mirror.render(renderer, camera.position, inMirror, prepareReflection, now, camera.quaternion) || cabinetPass) {
      visibility.apply(camera)
    }
    // A cached mirror already contains its pose. Defer the player until
    // the first live pass and step the gait exactly once across all views.
    if (!playerPosed) player(camera, game.state, time, dt, scene, true)
    deskMask.visible = !game.state.walking && desk.screen.parent.visible && desk.portrait.parent.visible
    effects.draw(camera,renderApartment)
    warm.schedule()
    computer.project(width, height)
    stats?.end(now)
  }
  draw(performance.now())
  if (!garage.busy && !garage.active) loading.finish()
  document.querySelector('#controls').hidden = false
  if (!document.hidden) renderer.setAnimationLoop(draw)
  window.addEventListener('pagehide', event => {
    // A bfcache entry can be resumed with the same WebGL context.
    if (event.persisted || disposed) return
    disposed = true
    warm.dispose()
    renderer.setAnimationLoop(null)
    observer.disconnect()
    stats?.dispose()
    effects.dispose()
    renderWindow.dispose()
    probe.dispose()
    const visitingPlayer = garage.scene?.getObjectByName('Player')
    garage.dispose()
    disposeRooms(scene, outdoorScene, visitingPlayer)
    desk.releaseCanvases()
    renderer.dispose()
  })
  view.addEventListener('webglcontextlost', () => {
    loading.error('Restoring the apartment…')
  })
  view.addEventListener('webglcontextrestored', () => location.reload())
}

if (window.WebGL2RenderingContext) start().catch((error) => {
  console.error(error)
  loading.error('The apartment needs WebGL 2. Try a browser with hardware acceleration enabled, or visit the portfolio above.')
})
