import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { layout } from '../src/entryLayout.js'
import { createShoeCloset } from '../src/shoeCloset.js'

const { landingLeft: x, closetZ: z } = layout

test('the closet conceals the shoe collection while shut and reverses without snapping', () => {
  const scene = new THREE.Scene()
  const closet = createShoeCloset(scene, x, z)
  const doors = scene.getObjectByName('Closet louvers')
  const contents = scene.getObjectByName('Shoe collection')
  const start = doors.instanceMatrix.array.slice()
  assert.ok(!closet.open && !contents.visible)
  assert.equal(contents.children.length, 0, 'build the organizer only on opening')
  closet.setOpen(true)
  assert.ok(closet.open)
  closet.update(0.22)
  assert.ok(contents.visible)
  const organizer = contents.getObjectByName('Hanging shoe organizer')
  assert.ok(organizer)
  const partial = doors.instanceMatrix.array.slice()
  assert.notDeepEqual(partial, start)
  closet.setOpen(false)
  assert.ok(!closet.open)
  assert.deepEqual(doors.instanceMatrix.array, partial)
  closet.update(0.11)
  assert.ok(contents.visible)
  closet.update(0.13)
  assert.deepEqual(doors.instanceMatrix.array, start)
  assert.ok(!contents.visible)
  const version = doors.instanceMatrix.version
  closet.update(0.1)
  assert.equal(doors.instanceMatrix.version, version)
  closet.setOpen(true)
  closet.update(1)
  assert.ok(contents.visible)
  assert.ok(contents.getObjectByName('Hanging shoe organizer') === organizer, 'reuse the organizer on re-entry')
})

test('all folds and pulls stay inside the jambs and out of the hallway path', () => {
  const scene = new THREE.Scene()
  const closet = createShoeCloset(scene, x, z)
  const bounds = new THREE.Box3()
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(-1, 0, 0))
  function hit(offset, height) {
    ray.ray.origin.set(x + 0.8, height, z + offset)
    return ray.intersectObjects(scene.children, true)[0]
  }
  scene.updateMatrixWorld()
  for (const offset of [-0.61, -0.07, 0.07, 0.37, 0.61]) {
    assert.equal(hit(offset, 1.3).object.name, 'Closet louvers')
  }
  for (const opening of [true, false]) {
    closet.setOpen(opening)
    for (let i = 0; i < 50; i++) {
      closet.update(1 / 60)
      scene.updateMatrixWorld()
      for (const mesh of scene.getObjectByName('Shoe closet').children) {
        if (mesh.isInstancedMesh) mesh.computeBoundingBox()
        bounds.setFromObject(mesh)
        assert.ok(bounds.min.x >= x - layout.closetDepth - 1e-5 && bounds.max.x < x + 0.25)
        assert.ok(bounds.min.z >= z - 0.901 && bounds.max.z <= z + 0.901)
        assert.ok(bounds.min.y >= 0 && bounds.max.y <= 2.341)
      }
    }
  }
})

test('five pairs hang in a room-lit organizer clear of the floor and side walls', () => {
  const scene = new THREE.Scene()
  const closet = createShoeCloset(scene, x, z)
  closet.setOpen(true)
  closet.update(1)
  scene.updateMatrixWorld()
  const contents = scene.getObjectByName('Hanging shoe organizer')
  assert.ok(contents.material.isMeshLambertMaterial)
  assert.equal(contents.material.emissive.getHex(), 0)
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(-1, 0, 0))
  function depth(offset, height) {
    ray.ray.origin.set(x + 0.8, height, z + offset)
    return x - ray.intersectObject(contents)[0].point.x
  }
  for (const [height, center] of [[0.61, 0.195], [0.61, -0.195], [1.11, 0.195], [1.445, 0.195], [1.445, -0.195]]) {
    for (const foot of [-1, 1]) assert.ok(depth(center + foot * 0.074, height) < 0.31)
  }
  assert.ok(depth(-0.195, 1.11) > 0.4, 'one cubby stays empty')
  assert.ok(depth(0, 0.32) > 0.44, 'no feet or shelves on the floor')
  for (const side of [-1, 1]) {
    assert.ok(depth(side * 0.56, 1.11) > 0.44, 'open space beside the organizer')
    assert.ok(depth(side * 0.56, 2.015) < 0.25, 'rail spans the closet')
    assert.ok(depth(side * 0.293, 1.88) < 0.23, 'straps run down from the rail')
  }
})
