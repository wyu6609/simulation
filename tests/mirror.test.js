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

test('the pocket panel only obscures the mirror when it crosses the foyer sightline', () => {
  const hall = { x: 4.02, z: 5.7 }
  assert.ok(mirrorInSight(hall, { edge: 5.9 }))
  assert.ok(!mirrorInSight(hall, { edge: 5.53 }))
  assert.ok(!mirrorInSight(hall, { closed: true }))
  assert.ok(mirrorInSight({ x: 5.74, z: 5.87 }, { closed: true, edge: 5.47 }))
})

function fixture(touch) {
  const scene = new THREE.Scene()
  const glass = new THREE.Group()
  glass.name = 'Tub slider'
  scene.add(glass)
  const pocket = { edge: 6.4075 }, lights = { revision: 0 }
  const mirror = createMirror(scene, touch, pocket, lights)
  const surface = scene.getObjectByName('Vanity mirror')
  const eye = new THREE.Vector3(5.74, 1.62, 5.87)
  const facing = new THREE.Quaternion()
  const previous = {}
  let target = previous, passes = 0, prepared = 0
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget(next) { target = next },
    render() {
      assert.notEqual(target, previous)
      assert.equal(surface.visible, false)
      passes++
    },
  }
  function draw(now, visible = true) {
    const before = passes
    const rendered = mirror.render(renderer, eye, visible, () => prepared++, now, facing)
    assert.equal(rendered, passes > before)
    assert.equal(surface.visible, visible)
    assert.equal(prepared, passes)
    assert.equal(target, previous)
    return rendered
  }
  return { glass, pocket, lights, mirror, eye, facing, renderer, draw }
}

test('parked reflections refresh at 15 Hz on touch and 30 Hz on desktop', () => {
  for (const touch of [true, false]) {
    const { draw } = fixture(touch)
    const interval = touch ? 4 : 2
    for (let i = 0; i < 120; i++)
      assert.equal(draw(i * 1000 / 60), i % interval === 0)
  }
})

test('the desktop mirror follows movement on the next frame', () => {
  const { eye, facing, draw } = fixture(false)
  assert.ok(draw(0))
  assert.ok(!draw(1))
  eye.x += 0.015
  assert.ok(draw(2))
  facing.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.04)
  assert.ok(draw(3))
})

test('mobile mirror movement is capped while scene changes refresh immediately', () => {
  const { glass, pocket, lights, mirror, eye, facing, renderer, draw } = fixture(true)
  assert.ok(draw(0))
  eye.x += 0.015
  assert.ok(!draw(2))
  facing.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.04)
  assert.ok(!draw(3))
  pocket.edge -= 0.1
  assert.ok(draw(4))
  lights.revision++
  assert.ok(draw(5))
  glass.position.x += 0.01
  assert.ok(draw(6))
  assert.ok(!draw(7, false))
  assert.ok(draw(8))
  assert.ok(!draw(9))
  mirror.invalidate()
  assert.ok(draw(10))
  renderer.shadowMap = { needsUpdate: true }
  assert.ok(draw(11))
})

test('a moving mobile vanity uses up to 30 passes per second at native and high refresh rates', () => {
  for (const hz of [20, 30, 60, 120]) {
    const { draw, eye, facing } = fixture(true)
    const up = new THREE.Vector3(0, 1, 0)
    let count = 0
    for (let i = 0; i < hz; i++) {
      if (i < hz / 2) eye.z += 0.001
      else facing.setFromAxisAngle(up, i / hz)
      if (draw(Math.round(i * 1000 / hz))) count++
    }
    assert.equal(count, Math.min(30, hz))
  }
})

test('a failed reflection restores the previous render target and retries immediately', () => {
  const { renderer, draw } = fixture(true)
  const initial = renderer.getRenderTarget()
  const render = renderer.render
  renderer.render = (...args) => { render(...args); throw Error('interrupted') }
  assert.throws(() => draw(0), /interrupted/)
  assert.equal(renderer.getRenderTarget(), initial)
  renderer.render = render
  assert.ok(draw(1))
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
