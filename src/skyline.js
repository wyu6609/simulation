import * as THREE from 'three'
import { createPromenadeCrowd } from './sky/promenadeCrowd.js'
import { createNewport } from './sky/newport.js'
import { createEsplanade } from './sky/esplanade.js'
import { createManhattan } from './sky/manhattan.js'
import { createWaterfront } from './sky/waterfront.js'
import { createSky, weatherNoise } from './sky/sky.js'
import { riverCapture, hudson } from './sky/river.js'
import { createAirTraffic } from './airTraffic.js'
import { createBoatTraffic } from './boats.js'

// Keep the player and apartment in local metres. The waterfront starts
// two metres above the river, with 37 residential levels below this one.
const RIVER = -(2 + 37 * 3.2)
const SUN = 0.308

// The shoreline atlas is only needed by the plaza and station. Build
// everything else while the texture workers finish transcoding it.
export function prepareSkyline(scene, mobile) {
  const sky = {
    resolution: { value: new THREE.Vector2() },
    noiseMap: { value: weatherNoise() },
    rain: { value: 0 },
    windSpeed: { value: 0 },
    phase: { value: new THREE.Vector3() },
    time: { value: 0 },
    tier: { value: 3 },
    bearing: { value: SUN },
    drift: { value: 0 },
    clouds: { value: 0 },
    fog: { value: 0 },
    gloom: { value: 0 },
    mist: { value: new THREE.Vector3() },
  }
  const city = new THREE.Group()
  city.name = 'Manhattan shoreline'
  city.add(createManhattan(sky, RIVER, mobile), createWaterfront(sky, RIVER, mobile))
  const capture = riverCapture(city, sky, RIVER, mobile)
  scene.add(createSky(sky), city, hudson(capture, sky, RIVER))
  const boats = createBoatTraffic(scene, RIVER, sky.noiseMap, mobile, true)
  const flights = createAirTraffic(scene, RIVER)
  const surroundings = new THREE.Group()
  const buildings = []
  scene.userData.buildings = buildings
  const newport = createNewport(sky, RIVER, buildings)
  return { sky, city, capture, boats, flights, surroundings, buildings, newport }
}

export function createSkyline(scene, renderer, mobile, prepared = prepareSkyline(scene, mobile)) {
  const { sky, city, capture, boats, flights, surroundings, buildings, newport } = prepared
  surroundings.add(
    newport,
    createEsplanade(sky, RIVER, buildings, mobile),
    createPromenadeCrowd(sky, RIVER, buildings, mobile),
  )
  // Shoreline transforms stay fixed as sunlight changes. Keep the ferry
  // lanes and aircraft outside this tree so their transforms remain live.
  city.updateMatrixWorld(true)
  city.traverse(obj => {
    obj.matrixAutoUpdate = false
    obj.matrixWorldAutoUpdate = false
  })
  surroundings.updateMatrixWorld(true)
  surroundings.traverse(object => {
    object.matrixAutoUpdate = false
    object.matrixWorldAutoUpdate = false
  })
  scene.add(surroundings)
  // Reprojecting tiers retain old frames. Advance absolute-time traffic,
  // rotor uploads and weather-dependent reflections only for new captures
  // or direct draws, always sampling the current simulation time.
  let report
  function prepareOutdoor(width,height,covered) {
    if (!report) return
    const time = sky.time.value
    flights(time,report)
    boats(time,report,covered)
    renderer.getDrawingBufferSize(sky.resolution.value)
    capture.refresh(renderer)
    // Point light radii depend on the actual render target height.
    if (width) sky.resolution.value.set(width,height)
    report = null
  }
  scene.userData.prepareOutdoor = prepareOutdoor
  scene.userData.disposeReflection = capture.dispose
  return function update(time, dt, weather, visible = true) {
    const { day, dusk, night, clouds, fog, wind, windSpeed, rain, snow } = weather
    // Time and wind must advance offscreen. Flight and ferry poses are
    // absolute, so they only need evaluating on visible frames.
    sky.drift.value += (wind * 0.00013 + 0.00008) * dt
    if (!visible) return
    const gloom = Math.max(fog, rain, snow, THREE.MathUtils.smoothstep(clouds, 0.45, 1))
    sky.rain.value = rain
    sky.windSpeed.value = windSpeed
    sky.phase.value.set(day, dusk, night)
    sky.time.value = time
    sky.tier.value = scene.userData.tier ?? 3
    scene.userData.skyTime = time
    sky.clouds.value = clouds
    sky.fog.value = fog
    sky.gloom.value = gloom
    sky.mist.value.set(
      0.73 * day + 0.92 * dusk + 0.22 * night,
      0.81 * day + 0.69 * dusk + 0.26 * night,
      0.88 * day + 0.68 * dusk + 0.42 * night,
    )
    report = weather
    if (!scene.userData.lowPower && sky.tier.value!==2) prepareOutdoor()
  }
}
