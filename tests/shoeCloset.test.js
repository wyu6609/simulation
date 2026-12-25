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
  assert.equal(contents.children.length, 0, 'no sneaker mesh is built on startup')
  closet.setOpen(true)
  assert.ok(closet.open)
  closet.update(0.22)
  assert.ok(contents.visible)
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
  assert.ok(contents.visible)
  assert.ok(contents.getObjectByName('Sneaker pairs') === pairs, 'reuse the collection on re-entry')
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

test('five reach-in shelves hold 24 pairs of sneakers with one free spot', () => {
  const scene = new THREE.Scene()
  const closet = createShoeCloset(scene, x, z)
  closet.setOpen(true)
  closet.update(1)
  scene.updateMatrixWorld()
  const collection = scene.getObjectByName('Shoe collection')
  const pairs = collection.getObjectByName('Sneaker pairs')
  assert.ok(pairs.isMesh && pairs.material.vertexColors)
  assert.ok(layout.closetDepth <= 0.6)
  const ray = new THREE.Raycaster()
  for (let row = 0; row < 5; row++) {
    const height = 0.15 + row * 0.30 + 0.05
    ray.ray.origin.set(layout.exitX, height, z)
    for (let column = -2; column <= 2; column++) {
      for (const foot of [-1, 1]) {
        ray.ray.direction.set(x - 0.2 - layout.exitX, 0, column * 0.31 + foot * 0.06).normalize()
        const hit = ray.intersectObject(scene)[0]
        if (!row && !column) {
          assert.ok(hit?.object !== pairs, 'free spot at the bottom center')
        } else {
          assert.ok(hit?.object === pairs, 'both sneakers visible through the open doors')
          assert.ok(hit.point.x < x && hit.point.x > x - layout.closetDepth, 'feet stay inside the closet')
        }
      }
    }
  }
  ray.ray.origin.set(layout.exitX, 1.72, z)
  for (const offset of [-0.55, -0.26, 0.49]) {
    ray.ray.direction.set(x - 0.12 - layout.exitX, 0, offset).normalize()
    const hit = ray.intersectObject(scene)[0]
    assert.equal(hit.object.name, 'Walnut sneaker shelves')
    assert.ok(hit.point.x > x - 0.2, 'shoeboxes occupy the high shelf in front of the back panel')
  }
})
