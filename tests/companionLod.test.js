import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createCompanion, sculptBody } from '../src/companion.js'
import { distantGrid } from '../src/companionLod.js'
import { stagedBuild } from '../src/stagedBuild.js'
import { alignReflection } from '../src/mirror.js'
import { islandSeat } from '../src/island.js'

test('coarser sheets stop on their own last row and column and retain winding', () => {
  const ids = []
  distantGrid(ids, 20, 5, 3, 2, 2)
  assert.equal(ids.length, 36)
  assert.deepEqual(ids.slice(-6), [36, 37, 42, 37, 43, 42])
  assert.ok(ids.every(i => i >= 20 && i < 44))
})

test('packing keeps unit normals at the eyelids and lips, rig weights and bright accessory highlights', () => {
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

test('each shoulder draws the arm and sleeve together without joining their surfaces', () => {
  const scene = new T.Scene()
  createCompanion(scene)
  const arms = scene.getObjectsByProperty('name', 'Companion upper arm')
  assert.equal(arms.length, 2)
  assert.equal(arms[0].geometry, arms[1].geometry)
  assert.deepEqual(arms.map(arm => arm.scale.z), [1, -1])
  for (const arm of arms) {
    assert.equal(arm.parent.children.filter(part => part.isMesh).length, 1)
    assert.ok(arm.parent.getObjectByName('Companion hand'))
  }
  const { attributes, drawRange, index } = arms[0].geometry
  // The two original sheets are a 14x19 skin grid and a 28x42 knit grid.
  // Check winding and all index references at both resolutions.
  const skin = 15 * 20
  assert.equal(attributes.position.count, skin + 29 * 43)
  assert.ok(attributes.skinMask.array.slice(0, skin).every(v => v === 255))
  assert.ok(attributes.skinMask.array.slice(skin).every(v => v === 0))
  const indices = []
  for (const step of [1, 2]) {
    distantGrid(indices, 0, 14, 19, step)
    distantGrid(indices, skin, 28, 42, step)
    if (step === 1) assert.equal(drawRange.count, indices.length)
  }
  assert.deepEqual(index.array, new Uint16Array(indices))
})

test('the full seated rig uses 20 draws and samples detail once per camera pass', () => {
  const scene = new T.Scene()
  createCompanion(scene)
  scene.updateMatrixWorld()
  const camera = new T.PerspectiveCamera(65, 1.5, .018, 48)
  camera.position.set(islandSeat.x, 1.62, 6.2)
  camera.lookAt(islandSeat.x, .91, 4.45)
  camera.updateMatrixWorld()
  const mirror = new T.PerspectiveCamera()
  alignReflection(mirror, new T.Vector3(6.3, 1.62, 6))
  mirror.updateMatrixWorld()
  let height = 720, reads = 0
  const renderer = {
    info: { render: { frame: 1 } },
    getCurrentViewport(v) { reads++; return v.set(0, 0, height * camera.aspect, height) },
  }
  function draw(view) {
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse))
    let draws = 0, triangles = 0
    reads = 0
    scene.traverseVisible(mesh => {
      if (!mesh.isMesh || !frustum.intersectsObject(mesh)) return
      mesh.onBeforeRender(renderer, scene, view)
      draws++
      triangles += mesh.geometry.drawRange.count / 3
    })
    assert.equal(draws, 20)
    assert.equal(reads, 1)
    return triangles
  }
  // Both triangle counts match the original 22-draw model.
  assert.equal(draw(camera), 57024)
  assert.equal(draw(mirror), 23224)
  renderer.info.render.frame++
  height = 128
  assert.equal(draw(camera), 23224)
  // After context restoration the counter can have the same number.
  renderer.info.render = { frame: 2 }
  height = 720
  assert.equal(draw(camera), 57024)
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

test('both detail levels keep the folded neckline, exposed shoulders and belt in the existing meshes', () => {
  const { torso, arm, waist } = stagedBuild(sculptBody)()
  // Sample only vertices actually referenced by each draw range, so a
  // missing seam or material transition in the mirror is caught too.
  function surfaces(geometry, distant) {
    const { position, color, skinMask } = geometry.attributes
    const { index, drawRange } = geometry
    const ids = distant ? index.array.subarray(drawRange.count) : index.array.subarray(0, drawRange.count)
    const spans = new Set()
    for (const i of ids) {
      const y = position.getY(i)
      const r = color.getX(i), g = color.getY(i), b = color.getZ(i)
      if (skinMask.getX(i)) {
        if (Math.abs(position.getZ(i)) > .09 && y > .38 && y < .46) spans.add('shoulder')
      } else if (Math.max(r,g,b) < .05) spans.add('knit')
      else if (r > .07 && r < .2 && r > 2*g && g > b) spans.add('leather')
      else if (r > .23 && r < .65 && r > g && g > b) spans.add('twill')
      else if (r > .8 && g > .35 && b < .3) spans.add('gold')
    }
    return spans
  }
  for (const distant of [false, true]) {
    const top = surfaces(torso, distant)
    assert.ok(top.has('shoulder') && top.has('knit') && top.has('gold'))
    assert.ok(surfaces(arm, distant).has('knit'))
    const belt = surfaces(waist, distant)
    assert.ok(belt.has('leather') && belt.has('twill') && belt.has('gold'))
  }
})
