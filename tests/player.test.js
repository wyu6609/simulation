import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createPlayerBody } from '../src/player/body.js'

function setup() {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(75, 390 / 844, 0.018, 3000)
  const update = createPlayerBody(scene)
  const state = { walking: false, transition: null, distance: 0, player: { x: 0, z: 1.63 } }
  const mesh = (name) => scene.getObjectByName(name)
  const position = (name) => mesh(name).getWorldPosition(new THREE.Vector3())
  function frame(time = 0) {
    camera.position.set(state.player.x, state.walking ? 1.62 : 1.295, state.player.z)
    camera.updateMatrixWorld()
    update(camera, state, time, 1 / 60)
    scene.updateMatrixWorld()
  }
  return { camera, state, mesh, position, frame }
}

test('seated hands stay on the keyboard and mouse when fitting the desktop to a phone', () => {
  const { state, frame, position } = setup()
  for (const z of [1.63, 1.93, 1.23]) {
    state.player.z = z
    frame()
    const left = position('Left hand'),
      right = position('Right hand')
    assert.ok(Math.abs(left.x + 0.145) < 0.015 && Math.abs(left.z - 0.973) < 0.015)
    assert.ok(Math.abs(right.x - 0.275) < 0.025 && Math.abs(right.z - 0.92) < 0.025)
    assert.ok(Math.min(left.y, right.y) > 0.82 && Math.max(left.y, right.y) < 0.86)
  }
})

test('looking down shows both hands and grounded shoes on narrow screens at any heading', () => {
  const { camera, state, mesh, frame } = setup()
  state.walking = true
  for (const yaw of [0, 1.17, Math.PI, -Math.PI / 2]) {
    camera.rotation.set(-1.42, yaw, 0, 'YXZ')
    frame()
    for (const name of ['Left hand', 'Right hand', 'Left Air Max', 'Right Air Max']) {
      const bounds = new THREE.Box3().setFromObject(mesh(name), true)
      const center = bounds.getCenter(new THREE.Vector3()).project(camera)
      assert.ok(Math.abs(center.x) < 0.95 && Math.abs(center.y) < 0.95 && Math.abs(center.z) < 1, name)
      if (name.endsWith('Air Max')) assert.ok(Math.abs(bounds.min.y) < 0.003)
    }
  }
})

test('during a stride each arm swings opposite its leg and one foot stays planted', () => {
  const { state, frame, position } = setup()
  state.walking = true
  for (let i = 0; i <= 78; i++) {
    state.distance = i * 0.02
    state.player.z = 2 - state.distance
    frame(i / 60)
    if (i < 35) continue
    const left = position('Left Air Max'),
      right = position('Right Air Max')
    assert.ok(Math.abs(Math.min(left.y, right.y)) < 0.007)
    if (Math.abs(left.z - right.z) < 0.23) continue
    const handDelta = position('Left hand').z - position('Right hand').z
    assert.ok(handDelta * (left.z - right.z) < 0)
  }
})
