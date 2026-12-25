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
  assert.ok(!closet.open && !closet.passable && !contents.visible)
  assert.equal(contents.children.length, 0, 'no sneaker mesh is built on startup')
  closet.setOpen(true)
  assert.ok(closet.open)
  closet.update(0.22)
  assert.ok(contents.visible && !closet.passable)
  const pairs = contents.getObjectByName('Sneaker pairs')
  assert.ok(pairs)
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
  assert.ok(closet.passable)
  assert.ok(contents.getObjectByName('Sneaker pairs') === pairs, 'reuse the collection on re-entry')
  closet.setOpen(false)
  assert.ok(!closet.passable, 'reserve the door sweep before the first closing frame')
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

test('nine tiers of sneakers face the walk-in aisle on all three walls', () => {
  const scene = new THREE.Scene()
  const closet = createShoeCloset(scene, x, z)
  closet.setOpen(true)
  closet.update(1)
  scene.updateMatrixWorld()
  const collection = scene.getObjectByName('Shoe collection')
  const pairs = collection.getObjectByName('Sneaker pairs')
  assert.ok(pairs.isMesh && pairs.material.vertexColors)
  const ray = new THREE.Raycaster()
  const rear = x - layout.closetDepth + layout.shelfDepth
  const side = 0.9 - layout.shelfDepth
  function check(dx, dz, distance) {
    ray.ray.direction.set(dx, 0, dz)
    const hit = ray.intersectObject(collection)[0]
    assert.ok(hit?.object === pairs, 'sneaker visible from aisle')
    assert.ok(hit.distance >= distance && hit.distance < distance + 0.09, 'toes sit behind the shelf edge')
  }
  for (let row = 0; row < 9; row++) {
    const height = 0.105 + row * 0.239 + 0.05
    const foot = row % 2 ? -1 : 1
    ray.ray.origin.set(1.5, height, z + 0.1275 + foot * 0.06)
    check(-1, 0, 1.5 - rear)
    ray.ray.origin.set(rear + 0.815 + foot * 0.06, height, z)
    check(0, -1, side)
    check(0, 1, side)
  }
})
