import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { bed, bedside } from '../src/bedroomLayout.js'
import { createCats } from '../src/cats.js'
import { createLaundryCloset } from '../src/laundryCloset.js'
import { createShoeCloset } from '../src/shoeCloset.js'
import { layout } from '../src/entryLayout.js'
import { createInterior } from '../src/interior.js'
import { belowDesk, createVisibility } from '../src/visibility.js'
import { alignReflection, mirrorInSight } from '../src/mirror.js'
import { deskChair, restSpots, seatedEyeOffset } from '../src/navigation.js'
import { createBedroomPocket, createPocket } from '../src/pocket.js'

function room(pocket, cats, bedroomPocket) {
  const scene = new T.Scene()
  createInterior(scene, undefined, pocket, undefined, bedroomPocket)
  createShoeCloset(scene, layout.landingLeft, layout.closetZ)
  createLaundryCloset(scene, layout.landingRight, layout.laundryZ)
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

function bounds(x, y, z, endX, endY, endZ) {
  return new T.Box3(new T.Vector3(x, y, z), new T.Vector3(endX, endY, endZ))
}

test('only boxes entirely hidden by the desk surface can be skipped', () => {
  const eye = new T.Vector3(deskChair.x, 1.229, deskChair.z - seatedEyeOffset)
  const under = bounds(-0.12, 0, 0.22, 0.12, 0.5, 0.55)
  assert.ok(belowDesk(eye, under))
  for (const [edge, axis, value] of [
    ['min', 'x', -1.7], ['max', 'x', 1.7],
    ['min', 'z', -0.5], ['max', 'z', 0.67],
    ['max', 'y', 0.77],
  ]) {
    const peekingOut = under.clone()
    peekingOut[edge][axis] = value
    assert.ok(!belowDesk(eye, peekingOut), edge + '.' + axis)
  }
  assert.ok(!belowDesk(eye.clone().setY(0.72), under))
  assert.ok(!belowDesk(eye.clone().setZ(0.4), under))
  assert.ok(!belowDesk(eye.clone().setX(1.9), under))
})

test('the desk and sill hide separate shoreline sections and restore them when the eye moves', () => {
  const scene = new T.Scene()
  const structure = new T.Group()
  structure.name = 'Apartment'
  scene.add(structure)
  const solid = { geometry: { boundingBox: bounds(-0.12, 0, 0.22, 0.12, 0.5, 0.55) } }
  const exterior = new T.Group()
  const near = { boundingBox: bounds(-8, -120, -124, 8, -113, -110) }
  const partial = { boundingBox: bounds(-8, -120, -140, 8, -113, -110) }
  const far = { boundingBox: bounds(-8, -120, -200, 8, -113, -185) }
  exterior.userData.buildings = [near, partial, far]
  const { apply } = createVisibility(scene, { solids: [solid] }, exterior)
  const camera = new T.PerspectiveCamera(110, 390 / 844, 0.018, 3000)
  camera.position.set(deskChair.x, 1.229, deskChair.z - seatedEyeOffset)
  camera.rotation.x = -0.5
  const frustum = apply(camera)
  assert.ok(exterior.visible && frustum.intersectsBox(solid.geometry.boundingBox))
  assert.ok(exterior.userData.buildings.every(block => frustum.intersectsBox(block.boundingBox)))
  assert.ok(!solid.visible && !far.visible)
  apply(camera, true)
  assert.ok(solid.visible, 'include hidden desk objects in the shadow bake')
  // Move clear of the desk. The far edge of one block just clears the sill.
  camera.position.x = 2.3
  apply(camera)
  assert.ok(!near.visible && partial.visible && far.visible)
  camera.position.y = 1.62
  apply(camera)
  assert.ok(near.visible && partial.visible && far.visible)
})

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

test('the laundry appears on the walk to the exit and stays hidden behind the bathroom wall', () => {
  const { look, shown } = room()
  look(4.1, 7.25, Math.PI)
  assert.ok(shown('Laundry closet'))
  look(layout.exitX, layout.laundryZ, -Math.PI / 2)
  assert.ok(shown('Laundry closet') && !shown('Shoe closet'))
  look(5.4, 8.1, Math.PI)
  assert.ok(!shown('Laundry closet'))
  look(0, 1.63, 0)
  assert.ok(!shown('Laundry closet'))
})

test('the sneaker shelves stay in view inside the closet and frame the laundry across the hall', () => {
  const { look, shown } = room()
  const x = layout.landingLeft - 0.7
  look(x, layout.closetZ, Math.PI / 2)
  assert.ok(shown('Shoe closet') && !shown('Laundry closet'))
  look(x, layout.closetZ, -Math.PI / 2)
  assert.ok(shown('Shoe closet') && shown('Laundry closet'))
})

test('the foyer closet remains visible through the open bathroom doorway', () => {
  const pocket = createPocket()
  const { camera, apply, shown } = room(pocket)
  camera.position.set(5.6, 1.62, 5.5)
  camera.lookAt(layout.landingLeft, 1.2, layout.closetZ)
  apply(camera)
  assert.ok(shown('Shoe closet'))
  pocket.toggle(camera.position)
  pocket.update(1, camera.position)
  apply(camera)
  assert.ok(!shown('Shoe closet'))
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

test('both hammock rigs clear the phone desk view but still draw on a turn, rotation or mirror pass', () => {
  const scene = new T.Scene()
  const cats = createCats(scene).cats.filter(cat => cat.hammock)
  const { camera, apply } = room(undefined, cats)
  function visibleRigs(reflected = false) {
    const frustum = apply(camera, false, reflected)
    scene.updateMatrixWorld(true)
    let count = 0
    for (const { root } of cats) root.traverseVisible(mesh => {
      if (mesh.isSkinnedMesh && (!mesh.frustumCulled || frustum.intersectsObject(mesh))) count++
    })
    return count
  }
  // Match the 390 x 844 seated lens, including the monitor's curved edges.
  camera.position.set(deskChair.x, 1.229, deskChair.z - seatedEyeOffset)
  camera.rotation.set(-Math.atan2(0.115, 0.785), 0, 0, 'YXZ')
  camera.fov = 111.37
  camera.updateProjectionMatrix()
  assert.equal(visibleRigs(), 0)
  // Check actual animated vertices, including the tails, against the frame.
  const point = new T.Vector3()
  for (const cat of cats) {
    const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
    for (let t = 0; t < 6; t += 0.5) {
      cat.update(t, 0.5, camera.position)
      cat.root.updateMatrixWorld(true)
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(camera)
        assert.ok(point.x > 1, 'a hidden cat would be visible at the right edge')
      }
    }
  }
  camera.rotation.y = -0.07
  assert.equal(visibleRigs(), 2, 'bring both cats back before their noses enter the view')
  camera.rotation.y = 0
  camera.aspect = 844 / 390
  camera.fov = 62.83
  camera.updateProjectionMatrix()
  assert.equal(visibleRigs(), 2)
  alignReflection(camera, new T.Vector3(6, 1.62, 6.6))
  assert.equal(visibleRigs(true), 2)
})

test('held and perched cats use their current positions until back in their hammocks', () => {
  const cat = createCats(new T.Scene()).cats.find(cat => cat.hammock)
  const { look } = room(undefined, [cat])
  const check = visible => {
    look(0, 1.63, 0)
    assert.equal(cat.root.visible, visible)
  }
  check(false)
  assert.ok(cat.carry())
  cat.root.position.set(0, 1.2, 1)
  check(true)
  let done = false
  assert.ok(cat.release(() => ({ walk: 0, sit: 1, phase: 0, done })))
  cat.root.position.set(0, 0.76, 0.8)
  cat.update(1, 0.1)
  check(true)
  done = true
  cat.update(2, 0.1)
  check(false)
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

test('portrait views from the far bedside retain the skyline through the extended glass', () => {
  const { look, shown, exterior } = room()
  const x = bed.x + bedside.offset
  look(x, 1.45, 0)
  assert.ok(shown('Bedroom') && exterior.visible)
  assert.ok(!shown('Lounge') && !shown('Bathroom'))
  look(x, 1.45, Math.PI)
  assert.ok(shown('Bedroom') && !exterior.visible)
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
