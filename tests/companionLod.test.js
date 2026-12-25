import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createCompanion } from '../src/companion.js'
import { distantGrid } from '../src/companionLod.js'
import { alignReflection } from '../src/mirror.js'
import { islandSeat } from '../src/island.js'

test('coarser sheets stop on their own last row and column and retain winding', () => {
  const ids = []
  distantGrid(ids, 20, 5, 3, 2, 2)
  assert.equal(ids.length, 36)
  assert.deepEqual(ids.slice(-6), [36, 37, 42, 37, 43, 42])
  assert.ok(ids.every(i => i >= 20 && i < 44))
})

test('packing keeps unit normals at the eyelids and lips, rig weights and bright knit highlights', () => {
  const scene = new T.Scene()
  createCompanion(scene)
  const n = new T.Vector3(), t = new T.Vector3(), tint = new T.Vector3()
  let brightest = 0, bytes = 0, vertices = 0
  scene.traverse(mesh => {
    if (!mesh.isMesh) return
    const { position, normal, color, tangent, skinWeight } = mesh.geometry.attributes
    assert.ok(position.array instanceof Float32Array)
    assert.equal(normal.normalized, true)
    bytes += normal.array.byteLength + color.array.byteLength
    vertices += position.count
    for (let i = 0; i < position.count; i++) {
      n.fromBufferAttribute(normal, i)
      assert.ok(Math.abs(n.length() - 1) < .00004, mesh.name)
      tint.fromBufferAttribute(color, i)
      brightest = Math.max(brightest, tint.x, tint.y, tint.z)
      if (mesh.isSkinnedMesh) {
        t.fromBufferAttribute(tangent, i)
        assert.ok(Math.abs(n.dot(t)) < .0001)
        assert.ok(Math.abs(skinWeight.getX(i) + skinWeight.getY(i) - 1) < .0001)
      }
    }
  })
  assert.ok(brightest > 1 && brightest < 1.2)
  assert.equal(bytes, vertices * 12)
})

test('the mirror and a distant lounge view reuse the animated rig and restore close detail', () => {
  const scene = new T.Scene()
  const update = createCompanion(scene)
  const parts = []
  scene.traverse(mesh => {
    if (mesh.isMesh) parts.push({
      mesh, index: mesh.geometry.index, count: mesh.geometry.drawRange.count,
      position: mesh.geometry.attributes.position, morph: mesh.geometry.morphAttributes.position,
    })
  })
  const camera = new T.PerspectiveCamera(69, 1.6, 0.018, 3000)
  const mirror = new T.PerspectiveCamera()
  alignReflection(mirror, new T.Vector3(6.3, 1.62, 6))
  function draw(view, height) {
    view.updateMatrixWorld()
    const renderer = { getCurrentViewport: v => v.set(0, 0, height * view.aspect, height) }
    let triangles = 0
    for (const { mesh, index, count, position, morph } of parts) {
      const geo = mesh.geometry
      mesh.onBeforeRender(renderer, scene, view, geo, mesh.material)
      assert.equal(geo.index, index)
      assert.equal(index.version, 0)
      assert.equal(geo.attributes.position, position)
      assert.equal(geo.morphAttributes.position, morph)
      const range = geo.drawRange
      assert.ok(range.count > 0 && range.count % 3 === 0)
      assert.ok(range.start + range.count <= index.count)
      if (!range.start) assert.equal(range.count, count)
      else assert.equal(range.start, count)
      triangles += range.count / 3
    }
    return triangles
  }
  const { x, z } = islandSeat
  camera.position.set(x, 1.62, z + 1.12)
  camera.lookAt(x, 1.16, z)
  const original = draw(camera, 720)
  assert.ok(original >= 50000)
  const reflected = draw(mirror, 384)
  assert.ok(reflected < original * 0.45)
  update(8.4)
  assert.equal(draw(camera, 720), original)
  camera.position.set(x, 1.62, z + 3.2)
  camera.lookAt(x, 1.16, z)
  assert.equal(draw(camera, 720), reflected)
  // A high resolution close-up from the same position needs full detail.
  assert.equal(draw(camera, 1440), original)
})
