import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { layout, facingCloset, facingLaundry } from '../src/entryLayout.js'
import { createLaundryCloset } from '../src/laundryCloset.js'
import { atFrontDoor } from '../src/navigation.js'

const { landingRight: x, laundryZ: z, laundryWidth, laundrySweep } = layout
const eye = { x: layout.exitX, z, y: 1.62, pitch: -0.2, yaw: -Math.PI / 2 }

test('the recessed laundry clears the bathroom and leaves 1.12 metres of wall by the exit', () => {
  const start = z - laundryWidth / 2, end = z + laundryWidth / 2
  assert.ok(start > layout.bathBack + 0.12, 'laundry starts beyond the bathroom return')
  assert.ok(Math.abs(layout.exitWall - end - 1.12) < 1e-5)
  assert.ok(start < layout.closetZ - 0.9 && end > layout.closetZ - 0.9 && end < layout.closetZ + 0.9,
    'part of the laundry opening still faces the hanging organizer')
  assert.ok(!atFrontDoor({ ...eye, z: end, yaw: Math.PI }), 'the whole laundry opening is outside exit range')
})

test('the laundry, shoe closet and exit have distinct targets for keyboard and touch', () => {
  assert.ok(facingLaundry(eye) && !facingCloset(eye) && !atFrontDoor(eye))
  const exit = { ...eye, z: layout.exitWall - 0.75, yaw: Math.PI }
  assert.ok(atFrontDoor(exit) && !facingLaundry(exit))
  const shoes = { ...eye, yaw: Math.PI / 2, z: layout.closetZ }
  assert.ok(facingCloset(shoes) && !facingLaundry(shoes))
  const tap = new THREE.Ray(new THREE.Vector3(eye.x, eye.y, z), new THREE.Vector3(1, 0, 0))
  const towardExit = { ...eye, yaw: Math.PI }
  assert.ok(facingLaundry(towardExit, tap) && !facingCloset(towardExit, tap))
  assert.ok(!facingLaundry({ ...eye, z: z - laundryWidth / 2 - 0.05 }))
  assert.ok(!facingLaundry({ ...eye, x: 5.5 }))
  assert.ok(!facingLaundry({ ...eye, pitch: 1 }))
})

test('wood doors reveal the LG stack and reverse without entering the walking lane', () => {
  const scene = new THREE.Scene()
  const unit = createLaundryCloset(scene, x, z)
  const stack = scene.getObjectByName('Laundry stack')
  const leaves = scene.getObjectByName('Laundry louvers')
  const ray = new THREE.Raycaster(new THREE.Vector3(eye.x, 1.4, z + 0.07), new THREE.Vector3(1, 0, 0))
  scene.updateMatrixWorld()
  assert.ok(!stack.visible && !unit.open)
  assert.equal(stack.children.length,0)
  assert.equal(ray.intersectObjects(scene.children)[0].object, leaves)
  unit.setOpen(true)
  unit.update(0.3)
  const before = leaves.instanceMatrix.array.slice()
  unit.setOpen(false)
  assert.deepEqual(leaves.instanceMatrix.array, before)
  unit.update(0.1)
  assert.ok(stack.visible)
  const bounds = new THREE.Box3()
  for (const opening of [true, false]) {
    unit.setOpen(opening)
    for (let step = 0; step < 45; step++) {
      unit.update(1 / 60)
      for (const mesh of [leaves, scene.getObjectByName('Laundry pulls')]) {
        mesh.computeBoundingBox()
        bounds.setFromObject(mesh)
        assert.ok(bounds.min.x >= x - laundrySweep)
        assert.ok(bounds.min.z >= z - laundryWidth / 2 && bounds.max.z <= z + laundryWidth / 2)
      }
    }
    assert.equal(stack.visible, opening)
    if (opening) assert.equal(ray.intersectObjects(scene.children)[0].object.name, 'LG washer and dryer')
  }
  const version = leaves.instanceMatrix.version
  unit.update(0.05)
  assert.equal(leaves.instanceMatrix.version, version)
})
