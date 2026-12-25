import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { staticRanges } from '../src/staticRanges.js'
import { createVisibility } from '../src/visibility.js'

function strip() {
  const g = new T.BufferGeometry()
  const coords = []
  for (const x of [-8, 0, 8]) coords.push(x, 1, -4, x + 0.1, 1, -4, x, 1.1, -4)
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  const indices = []
  for (let i = 0; i < 96; i++) indices.push(0, 1, 2)
  for (let i = 0; i < 96; i++) indices.push(3, 4, 5)
  indices.push(6, 7, 8)
  g.setIndex(indices)
  return g
}

test('indexed and non-indexed batches keep the complete visible triangles in one draw', () => {
  for (const geometry of [strip(), strip().toNonIndexed()]) {
    const trim = staticRanges(geometry)
    const startVersion = geometry.attributes.position.version
    assert.ok(trim(box => box.containsPoint(new T.Vector3(0, 1, -4))))
    assert.deepEqual(geometry.drawRange, { start: 288, count: 288 })
    assert.ok(trim(box => box.min.x > 7))
    assert.deepEqual(geometry.drawRange, { start: 576, count: 3 })
    assert.ok(!trim(() => false))
    assert.ok(trim(box => box.min.x < -7 || box.min.x > 7))
    assert.deepEqual(geometry.drawRange, { start: 0, count: 579 })
    assert.equal(geometry.attributes.position.version, startVersion)
  }
})

test('a culled wall still renders its children and shadow bakes restore every index', () => {
  const scene = new T.Scene()
  const shell = new T.Mesh(strip())
  shell.name = 'Apartment'
  const child = new T.Mesh(new T.BoxGeometry(1, 1, 1).translate(0, 1, 4))
  child.geometry.computeBoundingBox()
  shell.add(child)
  scene.add(shell)
  const camera = new T.PerspectiveCamera(52, 1, 0.018, 50)
  camera.position.set(0, 1, 0)
  const { apply } = createVisibility(scene, { solids: [] }, new T.Group())
  camera.rotation.y = Math.PI
  apply(camera)
  assert.ok(shell.visible && child.visible)
  assert.equal(shell.geometry.drawRange.count, 0)
  apply(camera, true)
  assert.deepEqual(shell.geometry.drawRange, { start: 0, count: Infinity })
  camera.rotation.y = 0
  apply(camera)
  assert.ok(shell.visible && !child.visible)
  assert.deepEqual(shell.geometry.drawRange, { start: 288, count: 288 })
})
