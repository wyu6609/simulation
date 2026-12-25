import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createInterior } from '../src/interior.js'
import { createVisibility } from '../src/visibility.js'
import { alignReflection, mirrorInSight } from '../src/mirror.js'
import { restSpots } from '../src/navigation.js'
import { createBedroomPocket, createPocket } from '../src/pocket.js'

function room(pocket, cats, bedroomPocket) {
  const scene = new T.Scene()
  createInterior(scene, undefined, pocket, undefined, bedroomPocket)
  const exterior = new T.Group()
  const { apply } = createVisibility(scene, { solids: [] }, exterior, pocket, cats, bedroomPocket)
  const camera = new T.PerspectiveCamera(64, 390 / 844, 0.018, 3000)
  const shown = (name) => scene.getObjectByName(name).visible
  function look(x, z, yaw, baking = false) {
    camera.position.set(x, 1.62, z)
    camera.rotation.y = yaw
    apply(camera, baking)
  }
  return { apply, camera, exterior, look, shown }
}

test('only a fully closed bathroom door hides the fixtures from the hall', () => {
  const pocket = createPocket()
  const { look, shown } = room(pocket)
  const eye = { x: 4.32, z: 5.87 }
  pocket.toggle(eye)
  for (const dt of [0, 0.31, 0.6]) {
    pocket.update(dt, eye)
    look(eye.x, eye.z, -Math.PI / 2)
    assert.equal(shown('Bathroom'), dt !== 0.6)
    assert.equal(shown('Tub slider'), dt !== 0.6)
  }
  look(5.6, 5.88, -Math.PI / 2)
  assert.ok(shown('Bathroom'))
  look(5.6, 5.88, Math.PI / 2)
  assert.ok(!shown('Kitchen'))
  pocket.toggle(eye)
  pocket.update(0.1, eye)
  look(eye.x, eye.z, -Math.PI / 2)
  assert.ok(shown('Bathroom'))
})

test('both rooms stay visible until the bedroom panel closes completely', () => {
  const door = createBedroomPocket()
  const { look, shown } = room(undefined, [], door)
  const visitor = { x: 2.7, z: 2.96 }
  function checkView(visible) {
    look(visitor.x, visitor.z, -Math.PI / 2)
    assert.equal(shown('Bedroom'), visible)
    look(4.15, visitor.z, Math.PI / 2)
    assert.equal(shown('Lounge'), visible)
    assert.ok(shown('Bedroom door'))
  }
  checkView(true)
  door.toggle(visitor)
  door.update(0.24, visitor)
  checkView(true)
  door.update(0.6, visitor)
  checkView(false)
  door.toggle(visitor)
  door.update(0.01, visitor)
  checkView(true)
})

test('hammock cats outside the portrait view return on turn or reaction', () => {
  const root = new T.Group()
  root.position.set(0.744, 0.88, 0.726)
  const cat = { root, hammock: true, reacting: false }
  const { look } = room(undefined, [cat])
  look(0, 1.63, 0)
  assert.ok(!root.visible)
  look(0, 1.63, -0.65)
  assert.ok(root.visible)
  cat.reacting = true
  look(0, 1.63, 0)
  assert.ok(root.visible)
})

test('the shadow bake includes offscreen furniture, then only draw rooms in sight', () => {
  const { look, shown, exterior } = room()
  look(0, 1.63, 0, true)
  for (const name of ['Kitchen', 'Bathroom', 'Bedroom', 'Cat pole']) assert.ok(shown(name))
  look(0, 1.63, 0)
  assert.ok(exterior.visible)
  for (const name of ['Kitchen', 'Bathroom', 'Bedroom', 'Cat pole']) assert.ok(!shown(name))
  look(0, 2.35, Math.PI)
  assert.ok(shown('Kitchen') && shown('Island'))
  assert.ok(!shown('Bathroom') && !exterior.visible)
  look(4.1, 2.9, 0)
  assert.ok(shown('Bedroom') && exterior.visible)
  assert.ok(!shown('Bathroom') && !shown('Island'))
})

test('trays are visible across from the toilet but culled when facing the mirror', () => {
  const { camera, apply, look, shown } = room()
  look(5.4, 5.87, -Math.PI / 2)
  assert.ok(shown('Bathroom') && !shown('Litter trays'))
  const { x, y, z } = restSpots.toilet.view
  camera.position.set(x, y, z)
  camera.lookAt(4.92, 0.15, 7.55)
  apply(camera)
  assert.ok(shown('Bathroom') && shown('Litter trays'))
  camera.lookAt(5.785, 1.35, 5.17)
  apply(camera)
  assert.ok(!shown('Litter trays'))
})

test('room contents persist while crossing the bedroom, foyer and bath thresholds', () => {
  const { look, shown } = room()
  for (let x = 2.7; x < 4.3; x += 0.05) {
    look(x, 2.9, -Math.PI / 2)
    assert.ok(shown('Bedroom'))
    look(x, 2.9, Math.PI / 2)
    assert.ok(shown('Lounge'))
  }
  for (let x = 2.7; x < 6; x += 0.05) {
    look(x, 5.92, -Math.PI / 2)
    assert.ok(shown('Bathroom'))
    look(x, 5.92, Math.PI / 2)
    assert.ok(shown('Kitchen'))
  }
})

test('oblique mirror sight lines start at the glass, even with a virtual eye behind the bedroom', () => {
  const { camera, apply, shown } = room()
  const eye = new T.Vector3(-1.5, 1.62, 4.1)
  assert.ok(mirrorInSight(eye))
  alignReflection(camera, eye)
  apply(camera, false, true)
  assert.ok(shown('Bathroom') && shown('Kitchen'))
  assert.ok(!shown('Bedroom'))
})
