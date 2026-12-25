import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'
import { createCompanion } from '../src/companion.js'
import { islandSeat, laptop } from '../src/island.js'

test('Snowball stays seated facing the typist and follows her hands', () => {
  const { cats } = createCats(new THREE.Scene())
  const snowball = cats.find((cat) => cat.name === 'Snowball')
  const { root } = snowball
  const facing = new THREE.Vector3().copy(islandSeat).sub(root.position).setY(0).normalize()
  assert.ok(root.getWorldDirection(new THREE.Vector3()).dot(facing) > 0.99)
  assert.equal(root.position.y, laptop.y)
  assert.ok(root.position.x - laptop.x > 0.35)
  const head = root.getObjectByProperty('isSkinnedMesh', true).skeleton.bones[1]
  const pitch = []
  for (let i = 0; i < 90; i++) {
    snowball.update(i / 10, 0.1)
    assert.ok(head.getWorldPosition(new THREE.Vector3()).y > laptop.y + 0.22)
    pitch.push(head.rotation.x)
  }
  assert.ok(Math.min(...pitch) < -0.28 && Math.max(...pitch) > 0.38)
})

test('the companion looks from the MacBook to Snowball between typing bursts', () => {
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

test('both feet rest on the stool rail with the toes tucked below the island', () => {
  const scene = new THREE.Scene()
  createCompanion(scene)
  const feet = scene.getObjectsByProperty('name', 'Companion foot')
  assert.equal(feet.length, 2)
  const point = new THREE.Vector3()
  for (const foot of feet) {
    foot.geometry.computeBoundingBox()
    assert.ok(Math.abs(foot.geometry.boundingBox.getSize(point).x - 0.241) < 0.001)
    const bounds = new THREE.Box3().setFromObject(foot, true)
    assert.ok(bounds.getSize(point).z < 0.21, 'compact seated profile')
    const vertices = foot.geometry.attributes.position
    let gap = Infinity
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i).applyMatrix4(foot.matrixWorld)
      if (Math.abs(point.x - islandSeat.x) <= 0.176)
        gap = Math.min(gap, Math.hypot(point.y - 0.275, point.z - 4.72) - 0.015)
    }
    assert.ok(Math.abs(gap) < 0.001, 'sole touches the brass footrest')
  }
})
