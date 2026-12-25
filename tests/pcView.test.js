import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createPCView } from '../src/pcView.js'

test('the tower fits the close-up on phones and desktops throughout the orbit', () => {
  const chassis = new THREE.Group()
  chassis.position.set(0.646, 0, 0.71)
  chassis.rotation.y = -Math.PI / 2
  const glass = new THREE.Group()
  chassis.add(glass)
  const inspect = createPCView(glass)
  for (const aspect of [390 / 844, 1, 16 / 9]) {
    const camera = new THREE.PerspectiveCamera(62, aspect, 0.018, 3000)
    inspect.reset()
    for (const [dx, dy] of [[0, 0], [-10, -10], [10, 10], [-10, 10], [10, -10]]) {
      inspect.turn(dx, dy)
      inspect.apply(camera)
      camera.updateMatrixWorld()
      for (const x of [-0.225, 0.225]) for (const y of [0, 0.49]) for (const z of [-0.145, 0.145]) {
        const corner = chassis.localToWorld(new THREE.Vector3(x, y, z)).project(camera)
        assert.ok(Math.abs(corner.x) < 1 && Math.abs(corner.y) < 1 && Math.abs(corner.z) < 1)
      }
    }
  }
})
