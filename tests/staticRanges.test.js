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

test('sorting opaque blocks keeps every face, including a partial block moved to the beginning', () => {
  const g = strip()
  const ids = g.index
  const trim = staticRanges(g, box => -box.max.x)
  const version = ids.version
  assert.ok(trim(box => box.min.x > 7))
  assert.deepEqual(g.drawRange, { start: 0, count: 3 })
  assert.deepEqual([...ids.array.slice(0, 3)], [6, 7, 8])
  assert.ok(trim(box => box.min.x < -7))
  assert.deepEqual(g.drawRange, { start: 291, count: 288 })
  assert.ok(trim(() => true))
  assert.deepEqual(g.drawRange, { start: 0, count: ids.count })
  for (let i = 3; i < ids.count; i += 3) {
    assert.deepEqual([...ids.array.slice(i, i + 3)], i < 291 ? [3, 4, 5] : [0, 1, 2])
  }
  assert.equal(g.index.version, version, 'camera motion never reuploads the reordered index')
})

test('coarse groups trim the same faces as testing the fine blocks alone', () => {
  const g = new T.BufferGeometry()
  const points = [], ids = []
  for (let i = 0; i < 61; i++) {
    const x = (i * 17) % 61
    points.push(x, 0, 0, x, 1, 0, x, 1, 1)
    for (let j = 0; j < 24; j++) ids.push(3 * i, 3 * i + 1, 3 * i + 2)
  }
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setIndex(ids)
  const trim = staticRanges(g, box => box.min.x)
  for (let x = 0; x < 61; x++) {
    assert.ok(trim(box => box.min.x <= x && box.max.x >= x))
    assert.deepEqual(g.drawRange, { start: 72 * x, count: 72 })
  }
  assert.ok(!trim(() => false))
})

test('preordered coastline draws can reject long runs of off-screen batches without a second sort', () => {
  const g = new T.BufferGeometry()
  const p = [], ids = []
  for (let i = 0; i < 120; i++) {
    p.push(i,0,0, i,1,0, i,1,1)
    for (let j = 0; j < 96; j++) ids.push(3*i, 3*i+1, 3*i+2)
  }
  g.setAttribute('position', new T.Float32BufferAttribute(p,3))
  g.setIndex(ids)
  const trim = staticRanges(g)
  let checks = 0
  assert.ok(trim(box => {
    checks++
    return box.min.x <= 60 && box.max.x >= 60
  }))
  assert.deepEqual(g.drawRange,{start:60 * 288,count:288})
  assert.ok(checks < 30)
  assert.equal(g.index.version,0)
})
