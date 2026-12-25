import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'

// On the rendered mesh compare exact points, distances, normals, face indices,
// and barycentric coordinates with Three's full skinned triangle scan.
function compare(mesh, ray) {
  const sentinel = { object: null }
  const actual = [sentinel]
  const expected = []
  THREE.SkinnedMesh.prototype.raycast.call(mesh, ray, expected)
  mesh.raycast(ray, actual)
  assert.equal(actual.shift(), sentinel)
  assert.equal(actual.length, expected.length)
  for (let i = 0; i < actual.length; i++) {
    assert.equal(actual[i].object, mesh)
    assert.deepEqual(actual[i], expected[i])
  }
  return actual
}

function aim(target, offset) {
  const origin = target.clone().add(offset)
  return new THREE.Raycaster(origin, target.clone().sub(origin).normalize(), 0, 3.75)
}

test('picking animated cats preserves hit order and geometry across upright and carried poses', () => {
  const pets = createCats(new THREE.Scene(), () => 0.73)
  for (const cat of pets.cats) {
    const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
    const [torso, head] = mesh.skeleton.bones
    cat.update(0.23, 0.23)
    cat.root.updateMatrixWorld(true)
    const initial = { ...mesh.geometry.drawRange }
    const ray = aim(torso.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0.89, 0.34, 0.17))
    const hits = compare(mesh, ray)
    assert.ok(hits.length)
    ray.far = Math.min(...hits.map(hit => hit.distance)) - 1e-5
    assert.equal(compare(mesh, ray).length, 0)
    assert.ok(cat.carry())
    cat.root.rotation.set(0.15, -1.32, 0.14, 'YXZ')
    cat.root.scale.x *= 0.89
    cat.update(0.84, 0.61)
    cat.root.updateMatrixWorld(true)
    assert.ok(compare(mesh, aim(head.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0.7, 0.48))).length)
    assert.deepEqual(mesh.geometry.drawRange, initial)
  }
})

test('picking misses gaps in a rig and respects restricted draw ranges and near planes', () => {
  const { root } = createCats(new THREE.Scene()).cats[0]
  root.updateMatrixWorld(true)
  const mesh = root.getObjectByProperty('isSkinnedMesh', true)
  const torso = mesh.skeleton.bones[0].getWorldPosition(new THREE.Vector3())
  const top = torso.clone().add(new THREE.Vector3(0, 0.48, 0))
  assert.equal(compare(mesh, aim(top, new THREE.Vector3(1, 0, 0))).length, 0)
  const ray = aim(torso, new THREE.Vector3(0.71, 0.13, 0.42))
  const [first] = compare(mesh, ray)
  assert.ok(first)
  ray.near = first.distance + 1e-5
  compare(mesh, ray)
  ray.near = 0
  mesh.geometry.setDrawRange(first.faceIndex * 3, 3)
  assert.equal(compare(mesh, ray).length, 1)
  assert.deepEqual(mesh.geometry.drawRange, { start: first.faceIndex * 3, count: 3 })
})

test('several cats on one ray keep the same nearest pet and sorted intersections', () => {
  const { cats } = createCats(new THREE.Scene(), () => 0.73)
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0.12, 1), new THREE.Vector3(0, 0, -1), 0, 3.75)
  const roots = cats.slice(0, 2).map(({ root }, i) => {
    root.position.set(0, 0, -0.7 * (1 - i))
    root.rotation.set(0, 0, 0)
    root.updateMatrixWorld(true)
    return root
  })
  const expected = []
  for (const root of roots) {
    const mesh = root.getObjectByProperty('isSkinnedMesh', true)
    THREE.SkinnedMesh.prototype.raycast.call(mesh, ray, expected)
  }
  expected.sort((a, b) => a.distance - b.distance)
  const hits = ray.intersectObjects(roots, true)
  assert.deepEqual(hits, expected)
  assert.equal(hits[0].object.parent, roots[1])
  assert.equal(hits.at(-1).object.parent, roots[0])
})

test('meowing retains precise rigid picking, while arbitrary position edits still fall back', () => {
  const cat = createCats(new THREE.Scene()).cats[0]
  const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
  const original = mesh.getVertexPosition
  let skinned = 0
  mesh.getVertexPosition = function (index, point) {
    skinned++
    return original.call(this, index, point)
  }
  cat.meow(.5)
  for (const [time, dt] of [[1, .15], [2, 1]]) {
    cat.update(time, dt)
    cat.root.updateMatrixWorld(true)
    const center = mesh.skeleton.bones[1].getWorldPosition(new THREE.Vector3())
    const ray = aim(center, new THREE.Vector3(.3, .1, .54))
    assert.ok(compare(mesh, ray).length)
    skinned = 0
    mesh.raycast(ray, [])
    assert.equal(skinned, 0, 'a known jaw edit stays on the rigid path')
  }
  mesh.geometry.attributes.position.needsUpdate = true
  cat.meow(.5)
  cat.update(3, .15)
  cat.root.updateMatrixWorld(true)
  const head = mesh.skeleton.bones[1].getWorldPosition(new THREE.Vector3())
  mesh.raycast(aim(head, new THREE.Vector3(.3, .1, .54)), [])
  assert.ok(skinned > 0, 'a jaw edit must not mask a previous unrelated change')
})
