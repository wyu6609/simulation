import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createStationFlow } from '../src/catStation.js'

test('the fountain runs between portions and the feeder drops one short burst into the dish', () => {
  const scene = new THREE.Scene()
  const station = new THREE.Group()
  station.name = 'Cat feeding station'
  scene.add(station)
  const update = createStationFlow(scene)
  const drops = station.getObjectByName('Fountain and automatic feeder')
  const matrix = new THREE.Matrix4()
  const hall = { x: 3.8, z: 8.36 }
  update(0, hall)
  assert.ok(drops.visible && drops.count === 4)
  drops.getMatrixAt(3, matrix)
  const start = new THREE.Vector3().setFromMatrixPosition(matrix)
  update(0.18, hall)
  drops.getMatrixAt(3, matrix)
  const end = new THREE.Vector3().setFromMatrixPosition(matrix)
  assert.ok(start.y > end.y && start.x < end.x)
  update(1, hall)
  assert.equal(drops.count, 3)
  update(18.02, hall)
  assert.equal(drops.count, 4)
  update(72, { x: 0, z: 1.5 })
  assert.equal(drops.visible, false)
})
