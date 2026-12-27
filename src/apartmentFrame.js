import * as THREE from 'three'
import { deskView } from './player/deskView.js'
import { deskSweep } from './deskSweep.js'
import { prepareTransforms } from './sceneTransforms.js'
import { createWeather } from './weather.js'
import { createPrecipitation } from './precipitation.js'

export function createEnvironment(scene, touch, clock, sky) {
  // Particles can pass right outside the glass, inside the distant camera's
  // near clip. Keep them in the room pass but cull with the same windows.
  const weatherLayer = new THREE.Group()
  weatherLayer.name = 'Window weather'
  weatherLayer.userData.reusePose = true
  scene.add(weatherLayer)
  const precipitate = createPrecipitation(weatherLayer, touch)
  const getWeather = createWeather()
  clock.onMinute((time) => {
    document.querySelector('#localTime').textContent = 'Jersey City · ' + time
  })
  const outside = { ...getWeather() }
  const factors = ['day', 'dusk', 'night', 'clouds', 'wind', 'windSpeed', 'fog', 'rain', 'snow']
  let last, settled = false
  return function update(time, dt, covered = false, windowVisible = true) {
    const target = getWeather()
    if (last !== target) {
      settled = false
      last = target
      const status =
        target.source === 'offline'
          ? 'Weather unavailable'
          : target.label + ' · ' + target.temperature + '°F' + (target.source === 'cached' ? ' (cached)' : '')
      clock.update()
      document.querySelector('#weather').textContent = status
    }
    // Snap imperceptible tails of the weather transition. Stable light
    // values can reuse the same room uniforms. Wind and time still advance.
    if (!settled) {
      const blend = 1 - Math.exp(-dt * 1.65)
      settled = true
      for (const key of factors) {
        const delta = target[key] - outside[key]
        if (Math.abs(delta) < 1e-6) outside[key] = target[key]
        else {
          outside[key] += delta * blend
          settled = false
        }
      }
    }
    if (covered) return outside
    sky(time, dt, outside, windowVisible)
    precipitate(time, outside)
    return outside
  }
}

// One scheduler for the apartment and its two mirrors. A reflected
// character may enter view before the main eye sees it. Each rig poses
// once, even on a frame that refreshes both mirrors and the window.
export function createApartmentFrame({
  scene, renderer, camera, game, exterior, renderWindow, visibility, player, companion,
  pets, desk, deskMask, textures, updateNetwork, stationFlow, environment, light, probe,
  mirror, cabinet, sound, effects, quality, touch,
}) {
  const gaze = new THREE.Vector3(), sweep = deskSweep()
  let seatedBody, trimBody = false
  const beginTransforms = prepareTransforms(scene, () => {
    visibility.afterPose()
    if (trimBody) seatedBody.apply(camera)
  })
  let time = 0, deferShore = false
  function renderApartment(eye) {
    if (exterior.visible) renderWindow(eye, deferShore ? visibility.updateShore : undefined)
    else renderer.render(scene,eye)
  }
  let reflecting, playerPosed, companionPosed, poseDt, distantEye
  function prepareReflection(view, shadows) {
    reflecting = true
    visibility.apply(view, shadows, true)
    if (!playerPosed) {
      player(camera, game.state, time, poseDt, scene)
      playerPosed = true
    }
    if (!companionPosed) companionPosed = companion(time, poseDt, false, distantEye)
  }
  return function frame(now, dt, seconds) {
    time = seconds
    const low = quality.tier <= 1
    const balanced = touch && quality.tier === 2
    // Exact seat occlusion works at every mobile resolution. Keep the
    // distant panorama and reduced pose rates specific to the lower tiers.
    const atDesk = touch && !game.state.walking && !game.state.inspectingPC
    const seatedWindow = atDesk && low
    const paceDesk = seatedWindow && (quality.tier === 0 || quality.constrained)
    // The wide desk overview puts the hammock cats in the periphery at
    // every mobile budget tier. Restore full geometry on sustained focus;
    // keep the cheaper panorama and pose pacing independent of gaze LOD.
    const gazeDesk = atDesk && (low || balanced)
    const deskGaze = gazeDesk ? gaze.set(0,0,-1).applyQuaternion(camera.quaternion) : null
    if (!gazeDesk) sweep.reset()
    const sweeping = gazeDesk && sweep.update(camera.quaternion, time, .18)
    pets.update(time, dt, camera.position, low, balanced, deskGaze, sweeping)
    exterior.userData.atDesk = paceDesk
    scene.userData.seatedWindow = atDesk
    if (exterior.userData.seatedWindow && !seatedWindow) renderWindow.releaseSeat()
    exterior.userData.seatedWindow = seatedWindow
    deferShore = seatedWindow
    const frustum = visibility.apply(camera, renderer.shadowMap.needsUpdate, false, deferShore)
    updateNetwork(time)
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
    distantEye = low || balanced ? camera.position : null
    playerPosed = false
    companionPosed = companion(time, dt, false, distantEye)
    beginTransforms()
    reflecting = false
    try {
      cabinet.render(renderer, camera.position, frustum, prepareReflection, now)
      mirror.render(renderer, camera.position, inMirror, prepareReflection, now, camera.quaternion)
    } finally {
      if (reflecting) visibility.apply(camera, false, false, deferShore)
    }
    // A cached mirror already contains its pose. Defer the player until
    // the first live pass and step the gait exactly once across all views.
    if (!playerPosed) player(camera, game.state, time, dt, scene, true)
    deskMask.visible = !game.state.walking && desk.screen.parent.visible && desk.portrait.parent.visible
    if (!atDesk) return effects.draw(camera,renderApartment)
    seatedBody ??= deskView(scene.getObjectByName('Player'), desk.cushion)
    trimBody = true
    try {
      effects.draw(camera,renderApartment)
    } finally {
      trimBody = false
      seatedBody.restore()
    }
  }
}
