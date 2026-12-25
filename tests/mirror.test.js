import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createMirror, mirrorInSight } from '../src/mirror.js'
import { createPlayerBody } from '../src/player/body.js'

test('the bathroom mirror is occluded in the bedroom and outside the foyer sightline', () => {
  assert.equal(mirrorInSight({ x: 0, z: 1.63 }), false)
  assert.equal(mirrorInSight({ x: 5.45, z: 3.8 }), false)
  assert.equal(mirrorInSight({ x: 4, z: 7.12 }), false)
  assert.equal(mirrorInSight({ x: 4, z: 5.06 }), false)
  assert.equal(mirrorInSight({ x: 4, z: 5.99 }), true)
  assert.equal(mirrorInSight({ x: 5.4, z: 6.32 }), true)
})

test('mirror tracks the eye and reveals the walking player without obstructing first person', () => {
  const scene = new THREE.Scene()
  const mirror = createMirror(scene, true)
  const surface = scene.getObjectByName('Vanity mirror')
  const body = createPlayerBody(scene)
  const eye = new THREE.PerspectiveCamera()
  eye.rotation.y = -Math.PI / 2
  assert.equal(surface.position.z, 5.87)
  const state = { walking: true, gait: { steps: 0, pace: 0, stride: 0 }, player: { x: 5.6, z: 5.87 } }
  let passes = 0
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget() {},
    render(world, camera) {
      passes++
      assert.equal(surface.visible, false)
      assert.ok(Math.abs(camera.position.x + eye.position.x - 2 * surface.position.x) < 1e-6)
      camera.updateMatrixWorld()
      const center = surface.position.clone().project(camera)
      assert.ok(Math.hypot(center.x, center.y) < 1e-6, 'mirror stays aligned at oblique angles')
      assert.ok(Math.abs(center.z + 1) < 1e-6, 'glass clips geometry behind it')
      assert.ok(camera.layers.test(world.getObjectByName('Left hand').layers))
      const head = world.getObjectByName('Player head')
      assert.ok(head.children.length)
      head.traverse((part) => {
        assert.equal(camera.layers.test(part.layers), true)
        assert.equal(eye.layers.test(part.layers), false)
      })
    },
  }
  for (const z of [5.87, 6.2]) {
    state.player.z = z
    eye.position.set(5.6, 1.62, z)
    body(eye, state, 0, 1 / 60)
    mirror.render(renderer, eye.position, true)
    assert.equal(surface.visible, true)
  }
  mirror.render(renderer, eye.position, false)
  assert.equal(passes, 2)
  assert.equal(surface.visible, false)
})
