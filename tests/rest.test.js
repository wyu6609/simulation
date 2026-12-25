import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { bed, bedside } from '../src/bedroomLayout.js'
import { restSpots } from '../src/navigation.js'
import { createPlayerBody } from '../src/player/body.js'
import { advanceRest, startRest } from '../src/player/rest.js'

const home = { x: bed.x - bedside.offset, y: 1.62, z: 2.96, yaw: -Math.PI / 2, pitch: -0.28 }
const view = () => {
  const camera = new THREE.PerspectiveCamera(64, 390 / 844, 0.018, 3000)
  camera.position.set(home.x, home.y, home.z)
  camera.rotation.set(home.pitch, home.yaw, 0, 'YXZ')
  return camera
}

test('resting and standing settle on the exact target at different refresh rates', () => {
  for (const spot of Object.values(restSpots)) {
    for (const hz of [15, 30, 60, 120]) {
      const camera = view()
      for (const entering of [true, false]) {
        const motion = startRest(camera, spot, entering)
        const point = entering ? spot.view : home
        const fov = entering && spot === restSpots.bed ? 86 : 64
        let done = false
        for (let i = 0; i <= hz && !done; i++) {
          const height = camera.position.y
          const yaw = camera.rotation.y
          done = advanceRest(motion, camera, point, fov, 1 / hz)
          assert.ok(entering ? camera.position.y <= height : camera.position.y >= height)
          assert.ok(Math.abs(camera.rotation.y - yaw) < 0.6)
        }
        assert.ok(done)
        assert.ok(camera.position.distanceTo(point) < 1e-6)
        assert.equal(camera.fov, fov)
        assert.equal(motion.progress, entering ? 1 : 0)
      }
    }
  }
})

test('a head turn across the back of the bed does not reverse the camera mid-turn', () => {
  const camera = view()
  // Approach from the footboard. The drag below carries the turn past pi.
  camera.position.set(bed.x, home.y, 1.35)
  camera.rotation.y = -Math.PI + 0.03
  const motion = startRest(camera, restSpots.bed, true)
  const player = { ...restSpots.bed.view }
  advanceRest(motion, camera, player, 86, 0.52)
  const before = camera.rotation.y
  player.yaw += 0.06
  advanceRest(motion, camera, player, 86, 1 / 60)
  assert.ok(camera.rotation.y > before && camera.rotation.y - before < 0.2)
  advanceRest(motion, camera, player, 86, 1)
  assert.ok(Math.abs(camera.rotation.y - player.yaw) < 1e-6)
})

test('the eye stays clear of the jacket when reclining, reversing and getting up', () => {
  const scene = new THREE.Scene()
  const body = createPlayerBody(scene)
  const jacket = scene.getObjectByName('Driver full-zip fleece')
  const ray = new THREE.Raycaster()
  const center = new THREE.Vector2()
  const spot = restSpots.bed
  const camera = view()
  const state = { walking: true, player: { ...home }, gait: { steps: 0, pace: 0, stride: 0 } }
  for (const interrupt of [0.16, 0.48, 0.66, 0.9, 1]) {
    for (const entering of [true, false]) {
      const motion = startRest(camera, spot, entering, state.restMotion)
      state.restMotion = motion
      state.resting = entering ? spot : null
      Object.assign(state.player, entering ? spot.view : home)
      for (let i = 0; i < 70; i++) {
        const done = advanceRest(motion, camera, state.player, entering ? 86 : 64, 1 / 60)
        camera.updateMatrixWorld()
        body(camera, state, i / 60, 1 / 60)
        scene.updateMatrixWorld()
        ray.setFromCamera(center, camera)
        assert.equal(ray.intersectObject(jacket, false).length, 0, 'blocked view at ' + motion.progress)
        if (done) {
          state.restMotion = null
          break
        }
        if (entering && motion.elapsed >= interrupt) break
      }
    }
    assert.ok(camera.position.distanceTo(home) < 1e-6)
    assert.equal(scene.getObjectByName('Left sock').visible, true)
  }
})
