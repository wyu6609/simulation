import * as THREE from 'three'
import { prepareTransforms } from './sceneTransforms.js'
import { createSkyline } from './skyline.js'
import { createWeather } from './weather.js'
import { createPrecipitation } from './precipitation.js'

export function createEnvironment(scene, exterior, touch, clock, renderer) {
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

// One scheduler for the apartment and its two mirrors. A reflected
// character may enter view before the main eye sees it. Each rig poses
// once, even on a frame that refreshes both mirrors and the window.
export function createApartmentFrame({
  scene, renderer, camera, game, exterior, renderWindow, visibility, player, companion,
  pets, desk, deskMask, textures, updateNetwork, stationFlow, environment, light, probe,
  mirror, cabinet, sound, effects, quality, touch,
}) {
  const beginTransforms = prepareTransforms(scene)
  let time = 0
  function renderApartment(eye) {
    if (exterior.visible) renderWindow(eye)
    else renderer.render(scene,eye)
  }
  let playerPosed, companionPosed, poseDt, distantEye
  function prepareReflection(view, shadows) {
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
    pets.update(time, dt, camera.position, low, balanced)
    const frustum = visibility.apply(camera, renderer.shadowMap.needsUpdate)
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
    const cabinetPass = cabinet.render(renderer, camera.position, frustum, prepareReflection, now)
    if (mirror.render(renderer, camera.position, inMirror, prepareReflection, now, camera.quaternion) || cabinetPass) {
      visibility.apply(camera)
    }
    // A cached mirror already contains its pose. Defer the player until
    // the first live pass and step the gait exactly once across all views.
    if (!playerPosed) player(camera, game.state, time, dt, scene, true)
    deskMask.visible = !game.state.walking && desk.screen.parent.visible && desk.portrait.parent.visible
    effects.draw(camera,renderApartment)
  }
}
