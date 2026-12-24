import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'
import { createCompanion } from '../src/companion.js'
import { islandSeat, laptop } from '../src/island.js'

test('Miso stays seated facing the typist and follows her hands', () => {
  const { cats } = createCats(new THREE.Scene())
  const miso = cats.find((cat) => cat.name === 'Miso')
  const { root } = miso
  const facing = new THREE.Vector3().copy(islandSeat).sub(root.position).setY(0).normalize()
  assert.ok(root.getWorldDirection(new THREE.Vector3()).dot(facing) > 0.99)
  assert.equal(root.position.y, laptop.y)
  assert.ok(root.position.x - laptop.x > 0.35)
  const head = root.getObjectByProperty('isSkinnedMesh', true).skeleton.bones[1]
  const pitch = []
  for (let i = 0; i < 90; i++) {
    miso.update(i / 10, 0.1)
    assert.ok(head.getWorldPosition(new THREE.Vector3()).y > laptop.y + 0.22)
    pitch.push(head.rotation.x)
  }
  assert.ok(Math.min(...pitch) < -0.28 && Math.max(...pitch) > 0.38)
})

test('the companion looks from the MacBook to Miso between typing bursts', () => {
  const scene = new THREE.Scene()
  const update = createCompanion(scene)
  const face = scene.getObjectByName('passenger-face')
  function gaze(t) {
    update(t)
    face.parent.updateWorldMatrix(true, false)
    return new THREE.Vector3(-1, 0, 0).transformDirection(face.parent.matrixWorld)
  }
  const typing = gaze(1)
  const glance = gaze(8.4)
  assert.ok(typing.z > 0.68 && typing.y < -0.4)
  assert.ok(glance.x > 0.42)
  assert.ok(gaze(11).dot(typing) > 0.99)
})
