import './compat.js'
import { createApartmentFrame, createEnvironment } from './apartmentFrame.js'
import { createSkyline, prepareSkyline } from './skyline.js'
import { watchContext } from './contextRecovery.js'
import { startupRecovery, startupSetting } from './startupRecovery.js'
import { introChoice } from './intro.js'
import { loading } from './loading.js'
import { createGarage } from './garage.js'
import { loadSurfaces } from './surfaceMaps.js'
import * as THREE from 'three'
import { qualityMenu } from './quality.js'
import { roomEffects, markEmitter } from './roomEffects.js'
import { apartmentProbe } from './reflections.js'
import { fiosIndicators } from './fios.js'
import { prepareWalk, primeWaterfront } from './prepareWalk.js'
import { deskDepth } from './sky/deskDepth.js'
import { createWindowPass } from './sky/view.js'
import { createClock } from './clock.js'
import { lightApartment } from './lighting.js'
import { createInterior } from './interior.js'
import { createStationFlow } from './catStation.js'
import { readCharacterCache } from './characterCache.js'
import { readCatCache } from './catCache.js'
import { createCats } from './cats.js'
import { prepareCompanionGeometry } from './companionWorker.js'
import { kitchenCompanion } from './companion.js'
import { createComputer } from './computer.js'
import { createDesk } from './desk.js'
import { createDeskLift } from './bedroomDesk.js'
import { disposeRooms, releaseGeometryBuffers } from './disposeRooms.js'
import { timer } from './gpuTimer.js'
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

async function start() {
  // Capture the first gesture even while the display textures are loading.
  loading.step('Starting the apartment', 5)
  const sound = createSound()
  const initialGraphics = await introChoice()
  const touch = window.matchMedia('(any-pointer: coarse)').matches
  const setting = startupSetting(initialGraphics, window)
  const recovery = startupRecovery(setting, window)
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: view,
      antialias: !touch,
      powerPreference: touch ? 'default' : 'high-performance',
    })
  } catch (error) {
    recovery.finish()
    console.error(error)
    loading.error('WebGL 2 could not start. Try enabling hardware acceleration or open the portfolio above.')
    return
  }
  // Both indoor volumes and the window precipitation fit inside 48 m.
  // The Hudson and its reflection each use an independent distant camera.
  const camera = new THREE.PerspectiveCamera(58, 1, 0.018, 48)
  camera.rotation.order = 'YXZ'
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf7a68c)
  const clock = createClock()
  // Transcode materials in parallel with models that don't sample those
  // maps. Progress combines the two jobs, even on a warm browser cache.
  let fraction = 0, built = 0
  function report() {
    loading.step(built < 20 ? 'Setting up the apartment' : 'Building the waterfront', 10+built+Math.round(30*fraction))
  }
  const setup = loading.stage('Setting up the apartment', 10)
  // A hot-reloading dev server can change generators between page visits.
  const catCache = import.meta.env.PROD ? readCatCache(__CAT_REVISION__, setup) : null
  const directGarage = new URLSearchParams(location.search).get('view') === 'garage'
  // Start both reads together. The character worker is optional until the
  // first turn. Do not charge synchronous cat and desk work to its deadline.
  let characterDeadline
  const characterCache = !directGarage && import.meta.env.PROD ? readCharacterCache(__CHARACTER_REVISION__,
    new Promise(resolve => { characterDeadline = resolve })) : null
  const surfaces = loadSurfaces(renderer, done => { fraction = done; report() })
  const screens = displays(clock,import.meta.env.PROD && touch && !directGarage && setting!=='high' && setting!=='medium')
  const pocket = createPocket()
  const bedroomPocket = createBedroomPocket()
  sound.setListener(camera, pocket, bedroomPocket)
  await setup
  const pets = createCats(scene, Math.random, pocket, bedroomPocket, await catCache)
  const companionGeometry = directGarage ? null : prepareCompanionGeometry(characterCache)
  const player = createPlayerBody(scene, companionGeometry)
  const refrigerator = createRefrigerator(scene)
  built = 10
  report()
  const textures = await screens
  const desk = createDesk(scene, textures, touch)
  textures.bindMain(desk.screen.material)
  built = 20
  await loading.stage('Building the waterfront', 30 + Math.round(30*fraction))
  const outdoorScene = new THREE.Scene()
  const renderWindow = createWindowPass(renderer, scene, outdoorScene)
  const exterior = new THREE.Group()
  exterior.name = 'Hudson'
  outdoorScene.add(exterior)
  const skyline = prepareSkyline(exterior, touch)
  await surfaces
  loading.step('Building the waterfront', 62)
  const environment = createEnvironment(scene, touch, clock, createSkyline(exterior, renderer, touch, skyline))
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
  characterDeadline?.()
  const companion = kitchenCompanion(scene, companionGeometry)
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
  const effects = roomEffects(renderer, touch)
  const quality = qualityMenu(renderer,scene,touch,effects.configure,exterior,setting,recovery.recovered)
  // Three includes the shadow filter in program keys even on unlit
  // materials. Queue these links only after the initial tier is known.
  const primed = !directGarage && primeWaterfront(renderer,camera,outdoorScene)
  await effects.ready()
  await loading.stage(touch && !directGarage ? 'Preparing the first walk' : 'Rendering the apartment', 94)
  const computer = createComputer(desk.screen, camera, view, sound, player.phoneScreen, touch)
  function releaseApartmentTargets() {
    // Drop private framebuffers before allocating B1. Keep the apartment
    // geometry, textures, player and state warm for the instant desk return.
    effects.dispose()
    renderWindow.dispose()
    probe.release()
    cabinet.release()
    mirror.release()
  }
  const garage = createGarage(renderer,sound,loading,quality,()=>{
    releaseApartmentTargets()
    // Safe mode prioritizes a smaller concurrent GPU working set.
    // Keep CPU arrays and shader programs; Three reuploads visible buffers on return.
    if (touch && quality.tier===0) {
      releaseGeometryBuffers(outdoorScene)
      // The elevator always returns to the lounge desk. Retire buffers for
      // remote rooms, but leave its immediate room and avatar warm.
      for (const name of ['Bedroom','Bathroom','Tub slider','Medicine cabinet',
        'Laundry closet','Shoe closet','Litter trays','Hallway runner and landscape']) {
        const room=scene.getObjectByName(name)
        if (room) releaseGeometryBuffers(room)
      }
    }
  })
  const game = setupControls({
    garage,
    view, camera, desk, lift, pets, companion, computer, sound, blockers: visibility.blockers,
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
  const resolutionZone = () => garage.active ? 1 :
    touch && !game.state.walking && !game.state.inspectingPC ? 2 : 0
  const resolution = createResolution(touch, directGarage ? 0 : resolutionZone())
  if (recovery.recovered && quality.automatic) resolution.emergency()
  const apartmentFrame = createApartmentFrame({
    scene, renderer, camera, game, exterior, renderWindow, visibility, player, companion,
    pets, desk, deskMask, textures, updateNetwork, stationFlow, environment, light, probe,
    mirror, cabinet, sound, effects, quality, touch,
  })
  const frames = createFrameClock(touch)
  const budget = frameBudget()
  const overlay = document.getElementById('showPerformance')
  const menu = document.getElementById('manual')
  let stats, gpu, disposed = false, nextSample = 0
  async function showStats() {
    if (!overlay.checked) {
      stats?.dispose()
      stats = null
      return
    }
    const {performancePanel} = await import('./performance.js')
    if (!disposed && overlay.checked && !stats && !renderer.getContext().isContextLost()) {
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
  // A manual switch to Safe Mode should pay the same first-pan costs
  // under the controls dialog as a direct launch under the loading UI.
  exterior.userData.startingAtDesk = !directGarage && touch
  quality.select.addEventListener('change', () => {
    exterior.userData.startingAtDesk = touch && !garage.active
    // Medium and High prepared HDR shaders. After changing to a direct
    // tier, warm just the nearby objects without restarting walk prep.
    deskWarm?.dispose()
    deskWarm = touch && quality.tier<=1 ? warmUp(true,{deskOnly:true}) : null
    resetTimer()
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
    resetClocks()
    // A toolbar resize or rotation in the reader needs no new GL buffer
    // until the first frame that exposes the apartment again.
    bufferPending = true
    game.resize(w / h, w, h)
  }
  // Browser toolbars and fullscreen can trigger both events for one change.
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
  observer?.observe(view)
  window.addEventListener('resize', resize)
  let warm, deskWarm
  function warmUp(linked, {deskOnly = false} = {}) {
    return prepareWalk(renderer, camera, scene, outdoorScene, refrigerator, quality,
      () => !disposed && !context.lost && !document.hidden && !garage.active && !garage.busy &&
        !game.interacting && !computer.zoomed && !quality.constrained,
      {
        touch, primed:linked, deskOnly, prepareHead:player.prepareHead,
        companionReady:() => companionGeometry?.ready,
        driverReady:() => companionGeometry?.driverReady,
        prepareFace:companion.prepareFace, prepareCompanion:companion.prepare,
      })
  }
  function resetTimer() {
    gpu?.dispose()
    gpu = undefined
    nextSample = 0
  }
  function resetClocks() {
    resetTimer()
    frames.reset()
    resolution.reset()
    budget.reset()
    quality.constrain(false)
  }
  let backgroundRelease
  function retireBackgroundTargets(persisted = false) {
    if (disposed || (!persisted && !document.hidden) || context.lost || garage.busy || garage.active || !touch || quality.tier>1) return
    // The visitor may be returning to the current camera, not the desk.
    // Release private render targets only: geometry and textures stay warm.
    // B1 retains its small studio target; regenerating it is costlier.
    releaseApartmentTargets()
  }
  function syncLoop() {
    if (disposed) return
    mirror.invalidate()
    resetClocks()
    const paused = document.hidden || context.lost
    if (!paused) resize()
    renderer.setAnimationLoop(paused ? null : draw)
    clearTimeout(backgroundRelease)
    if (document.hidden && !context.lost && !garage.active && touch && quality.tier<=1)
      backgroundRelease = setTimeout(retireBackgroundTargets,1500)
  }
  const context = watchContext(renderer, {
    scene, outdoorScene, garage, loading,
    pause() {
      computer.hideLockScreen()
      renderer.setAnimationLoop(null)
      resetTimer()
      warm?.dispose()
      deskWarm?.dispose()
      deskWarm = null
      stats?.dispose()
      stats = null
    },
    resume(repeated) {
      if (disposed) return
      // Repeated context loss is stronger evidence than hardware hints.
      // Auto may shed allocations; pinned visitor settings stay intact.
      if (repeated && touch && quality.automatic) {
        if (quality.tier>0) quality.shift(-quality.tier)
        resolution.emergency()
        bufferPending = true
      }
      warm = warmUp(false)
      if (overlay.checked) showStats()
      syncLoop()
      if (repeated) budget.reset(15)
    },
  })
  document.addEventListener('visibilitychange', syncLoop)
  window.addEventListener('pageshow', event => { if (event.persisted) syncLoop() })
  resize()
  warm = warmUp(primed)
  let downstairs = garage.active, pausedSampling = false, startupPending = true
  if (!garage.busy && resolution.enterRoom(resolutionZone(),quality.value)) bufferPending = true
  function draw(now) {
    if (document.hidden || context.lost || garage.busy || disposed) return
    if (downstairs !== garage.active) {
      downstairs = garage.active
      if (resolution.enterRoom(resolutionZone(),quality.value)) bufferPending = true
      resetClocks()
    } else if (!game.state.transition && resolution.enterRoom(resolutionZone(),quality.value)) {
      bufferPending = true
    }
    const covered = computer.zoomed && compactReader.matches
    // The portfolio scrolls natively. Pace the locked 3D backdrop at the
    // reading rate on every tier, even before focus enters the iframe.
    const reading = computer.zoomed || menu.open || computer.readingDesk ||
      ((touch || quality.tier <= 1) && !game.interacting && game.readingPhone)
    const idleHz = touch ? (quality.tier===0 || (quality.tier===1 && budget.constrained) ? 20 : 30) : 60
    const elapsed = frames.step(now, reading && (!game.deskZooming || computer.zoomed), covered, game.interacting,idleHz,touch && quality.tier <= 1 && !quality.automatic)
    if (elapsed === null) return
    const paused = reading || frames.idle
    if (paused !== pausedSampling) {
      resetTimer()
      if (!paused) resolution.reset()
      pausedSampling = paused
    }
    if (covered) {
      // Freeze scene time and physics. Use wall time for the audio mixer so
      // it can follow weather changes while the visitor reads.
      sound.update(game.state, downstairs ? null : environment(time, elapsed, true), now * 0.001, time)
      return
    }
    const dt = Math.min(0.085, elapsed)
    stats?.begin()
    // Measure all scene passes together. Use the same timer for telemetry
    // and adaptive settings so simultaneous TIME_ELAPSED queries can never overlap.
    let gpuMs
    if ((stats || (touch && (quality.automatic || quality.tier <= 1) && !paused)) && now >= nextSample) {
      gpu ??= timer(renderer.getContext())
      gpuMs = gpu.start()
      nextSample = now + 145
    }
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
      } else if (resolution.sample(elapsed,quality.value,game.interacting,gpuMs)) sizeBuffer()
    }
    if (!downstairs) quality.constrain(budget.constrained)
    const low = quality.tier <= 1
    game.update(dt)
    if (garage.active) {
      // Resolve door pushes before placing hands and feet relative to the eye.
      garageTime += dt
      garage.update(camera,game.state.player,dt,low,budget.constrained)
      const avatar = player(camera,game.state,garageTime,dt,garage.scene)
      garage.draw(camera,avatar)
      sound.update(game.state,null,now*.001,time)
    } else {
      time += dt
      apartmentFrame(now, dt, time)
      exterior.userData.startingAtDesk = false
      deskWarm?.schedule()
      warm.schedule()
    }
    // A static DOM copy of the existing artwork is safe only around the
    // unoccluded resting desk pose. Immediately use the real depth-tested
    // 3D screen when moving, turning, reading, or carrying a cat.
    const { player: visitor, carry } = game.state
    const sharpLock = touch && computer.sleepingDesk && !game.interacting && !menu.open &&
      !game.state.walking && !game.state.inspectingPC && !carry.cat &&
      Math.abs(Math.atan2(Math.sin(visitor.yaw), Math.cos(visitor.yaw))) < .25 && Math.abs(visitor.pitch + .15) < .25
    computer.project(width, height, touch && (quality.tier === 0 || (low && quality.constrained)), !game.deskZooming, sharpLock)
    const gpuTime = gpu?.stop()
    stats?.end(now, gpuTime, elapsed, paused)
    if (startupPending && !context.lost && !renderer.getContext().isContextLost()) {
      startupPending = false
      recovery.finish()
    }
  }
  draw(performance.now())
  if (!context.lost && !garage.busy && !garage.active) {
    // Compile the same glass material that will sample the first reflection.
    // No camera capture or GPU mirror allocation is needed yet.
    if (touch) mirror.prepareOutput(renderer)
    warm.prime()
    loading.finish()
    game.showDeskHint()
  }
  document.querySelector('#controls').hidden = false
  if (!document.hidden && !context.lost) renderer.setAnimationLoop(draw)
  window.addEventListener('pagehide', event => {
    // A bfcache entry can be resumed with the same WebGL context.
    if (disposed) return
    clearTimeout(backgroundRelease)
    if (event.persisted) {
      renderer.setAnimationLoop(null)
      resetClocks()
      retireBackgroundTargets(true)
      return
    }
    disposed = true
    resetTimer()
    context.dispose()
    companionGeometry?.dispose()
    warm.dispose()
    deskWarm?.dispose()
    renderer.setAnimationLoop(null)
    observer?.disconnect()
    window.removeEventListener('resize',resize)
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
}

if (window.WebGL2RenderingContext) start().catch((error) => {
  console.error(error)
  loading.startupFailed()
})
