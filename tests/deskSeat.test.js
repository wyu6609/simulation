import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createDesk } from '../src/desk.js'
import { disposeRooms } from '../src/disposeRooms.js'
import { deskChair, seatedEyeOffset } from '../src/navigation.js'
import { blocksRay } from '../src/staticRanges.js'
import { createVisibility } from '../src/visibility.js'

function workstation(t, touch = true) {
  const ctx = new Proxy({}, { get: (obj, key) => obj[key] ?? (() => ({ addColorStop() {}, width: 20 })) })
  const { document, Path2D } = globalThis
  t.after(() => {
    if (document === undefined) delete globalThis.document
    else globalThis.document = document
    if (Path2D === undefined) delete globalThis.Path2D
    else globalThis.Path2D = Path2D
  })
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  globalThis.Path2D = class {}
  const scene = new T.Scene()
  const room = new T.Group()
  room.name = 'Apartment'
  scene.add(room)
  const desk = createDesk(scene, { main: new T.Texture(), portrait: new T.MeshBasicMaterial() }, touch)
  scene.updateMatrixWorld(true)
  const { apply } = createVisibility(scene, desk, new T.Group())
  const camera = new T.PerspectiveCamera(58, 1, .018, 48)
  const center = desk.screen.getWorldPosition(new T.Vector3())
  camera.position.set(deskChair.x, center.y + .115, deskChair.z - seatedEyeOffset)
  camera.lookAt(center)
  const edge = desk.screen.geometry.attributes.position
  const d = camera.position.z - center.z
  const width = 2 * Math.abs(edge.getX(0)) * d / (d - edge.getZ(0))
  const batches = ['Desk', 'Desk hammocks'].map(name => scene.getObjectByName(name))
  function view(tier, aspect = 390 / 844) {
    scene.userData.tier = tier
    camera.aspect = aspect
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.max(width / (aspect * .9), .374 / .39) / (2 * d)))
    camera.updateProjectionMatrix()
    apply(camera)
    return batches.map(mesh => mesh.geometry)
  }
  return { camera, scene, apply, batches, view }
}

test('Safe Mode at the phone seat submits fewer triangles and preserves nearest hits and blockers', t => {
  const { camera, view, batches } = workstation(t)
  const ray = new T.Raycaster()
  function sample() {
    const result = []
    for (const x of [-.98, -.87, -.6, -.2, 0, .32, .65, .91, .98]) {
      for (const y of [-.95, -.72, -.41, 0, .42, .9]) {
        ray.setFromCamera(new T.Vector2(x, y), camera)
        for (const mesh of batches) {
          assert.ok(mesh.visible)
          const range = { ...mesh.geometry.drawRange }
          const first = ray.intersectObject(mesh, false)[0]
          assert.equal(blocksRay(mesh, ray, []), !!first)
          assert.deepEqual(mesh.geometry.drawRange, range)
          result.push(first?.distance)
        }
      }
    }
    return result
  }
  for (const aspect of [390 / 844, 844 / 390]) {
    const full = view(1, aspect)
    const counts = full.map(g => g.drawRange.count)
    const hits = sample()
    const seated = view(0, aspect)
    for (const [i, g] of seated.entries()) {
      assert.equal(g.attributes.position, full[i].attributes.position)
      assert.ok(g.drawRange.count > 0 && g.drawRange.count < counts[i])
      assert.ok(g.drawRange.start + g.drawRange.count <= g.index.count)
    }
    assert.ok(seated[0].drawRange.count < counts[0] / 3)
    assert.deepEqual(sample(), hits)
  }
})

test('the phone seat reuses its indices across tier, camera, mirror and shadow changes and releases both variants', t => {
  const { scene, camera, view, batches, apply } = workstation(t)
  const full = view(1)
  const seated = view(0)
  const ranges = seated.map(g => ({ ...g.drawRange }))
  const versions = seated.map(g => g.index.version)
  function check(geometries) {
    batches.forEach((mesh, i) => assert.equal(mesh.geometry, geometries[i]))
  }
  apply(camera, true)
  check(full)
  assert.ok(full.every(g => g.drawRange.count === Infinity))
  apply(camera)
  check(seated)
  apply(camera, false, true)
  check(full)
  apply(camera)
  check(seated)
  camera.position.x += .001
  apply(camera)
  check(full)
  camera.position.x -= .001
  view(0)
  check(seated)
  view(2)
  check(full)
  view(0)
  check(seated)
  assert.deepEqual(seated.map(g => g.drawRange), ranges)
  assert.deepEqual(seated.map(g => g.index.version), versions)
  const disposed = [...full, ...seated].map(g => t.mock.method(g, 'dispose').mock)
  disposeRooms(scene)
  assert.ok(disposed.every(mock => mock.callCount() === 1))
})

test('desktop Safe Mode retains the original geometry even at the exact phone eye', t => {
  const { view } = workstation(t, false)
  const full = view(1)
  view(0).forEach((g, i) => assert.equal(g, full[i]))
})
