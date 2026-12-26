import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { blocksRay, staticRanges } from '../src/staticRanges.js'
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

test('a custom block must contain a positive whole number of triangles', () => {
  for (const count of [0, -1, .5]) assert.throws(() => staticRanges(strip(), undefined, count), RangeError)
})

test('blocker rays prune batches while preserving the live range, layers, sides and world distances', () => {
  for (const g of [strip(), strip().toNonIndexed()]) {
    const mesh = new T.Mesh(g)
    mesh.position.set(1, 3, -2)
    mesh.rotation.y = .65
    mesh.scale.set(1, .5, 2)
    mesh.updateMatrixWorld()
    const trim = staticRanges(g, box => -box.min.x, 4)
    const ray = new T.Raycaster()
    const check = (x, side, near, far) => {
      mesh.material.side = side
      ray.near = near
      ray.far = far
      ray.ray.origin.set(x, 1.02, -2).applyMatrix4(mesh.matrixWorld)
      ray.ray.direction.set(0, 0, -1).transformDirection(mesh.matrixWorld)
      const before = { ...g.drawRange }
      const expected = ray.intersectObject(mesh, false).length > 0
      assert.equal(blocksRay(mesh, ray, []), expected)
      assert.deepEqual(g.drawRange, before)
      return expected
    }
    for (const side of [T.FrontSide, T.BackSide, T.DoubleSide]) {
      for (const x of [-7.98, .02, 4, 8.02]) {
        check(x, side, 0, 3.99)
        check(x, side, 0, 4.01)
        check(x, side, 4.01, Infinity)
      }
    }
    trim(box => box.max.x > 7)
    assert.equal(check(.02, T.FrontSide, 0, Infinity), false)
    assert.equal(check(8.02, T.FrontSide, 0, Infinity), true)
    mesh.layers.set(1)
    assert.equal(check(8.02, T.FrontSide, 0, Infinity), false)
    mesh.layers.set(0)
    g.setDrawRange(0, 0)
    assert.equal(check(8.02, T.FrontSide, 0, Infinity), false)
    g.setDrawRange(0, Infinity)
    let submitted = 0
    const intersect = ray.intersectObject.bind(ray)
    ray.intersectObject = (...args) => {
      submitted += g.drawRange.count
      return intersect(...args)
    }
    assert.ok(blocksRay(mesh, ray, []))
    assert.ok(submitted <= 12, 'only the matching block reaches Three')
    assert.deepEqual(g.drawRange, {start:0, count:Infinity})
  }
})

test('modified geometry and custom raycasts bypass the original static boxes', () => {
  const g = strip()
  const mesh = new T.Mesh(g)
  const ray = new T.Raycaster(new T.Vector3(4.02, 1.02, 0), new T.Vector3(0, 0, -1))
  staticRanges(g)
  assert.ok(!blocksRay(mesh, ray, []))
  mesh.raycast = (_, hits) => hits.push({distance:1})
  assert.ok(blocksRay(mesh, ray, []))
  delete mesh.raycast
  g.translate(4, 0, 0)
  assert.ok(blocksRay(mesh, ray, []))
})

test('separate desk contact patches preserve transparency order and restore for a shadow bake', () => {
  const scene = new T.Scene()
  const shell = new T.Group()
  shell.name = 'Apartment'
  const labels = new T.Group()
  labels.name = 'Laptop labels'
  labels.position.set(0, 1, 4)
  labels.add(new T.Mesh(new T.PlaneGeometry(.3, .2)))
  const blinds = new T.InstancedMesh(new T.BoxGeometry(6, .1, .1), new T.MeshBasicMaterial(), 1)
  blinds.name = 'Gathered window blinds'
  blinds.setMatrixAt(0, new T.Matrix4().makeTranslation(0, 2.7, 0))
  const geometry = new T.BufferGeometry()
  const positions = []
  for (const z of [0, 4]) positions.push(-.1, 0, z, .1, 0, z, .1, 0, z+.1, -.1, 0, z+.1)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
  const masks = new T.Mesh(geometry)
  masks.name = 'Desk shadows'
  scene.add(shell, labels, blinds, masks)
  const camera = new T.PerspectiveCamera(72, .5, .018, 48)
  camera.position.set(0, 1, 2)
  const { apply } = createVisibility(scene, { solids: [] }, new T.Group())
  camera.rotation.y = Math.PI
  apply(camera)
  assert.ok(labels.visible && !blinds.visible)
  assert.deepEqual(geometry.drawRange, { start: 6, count: 6 })
  camera.rotation.y = 0
  apply(camera)
  assert.ok(!labels.visible && !blinds.visible)
  assert.deepEqual(geometry.drawRange, { start: 0, count: 6 })
  apply(camera, true)
  assert.ok(labels.visible && blinds.visible)
  assert.deepEqual(geometry.drawRange, { start: 0, count: Infinity })
  assert.equal(geometry.index.version, 0)
})
