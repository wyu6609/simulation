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
  const weather = new T.Group()
  weather.name = 'Window weather'
  scene.add(weather)
  const exterior = new T.Group()
  const { apply } = createVisibility(scene, { solids: [] }, exterior, pocket, cats, bedroomPocket)
  const camera = new T.PerspectiveCamera(64, 390 / 844, 0.018, 3000)
  const shown = (name) => scene.getObjectByName(name).visible
  function look(x, z, yaw, baking = false) {
    camera.position.set(x, 1.62, z)
    camera.rotation.y = yaw
    apply(camera, baking)
  }
  return { apply, camera, exterior, look, shown, scene }
}

function bounds(x, y, z, endX, endY, endZ) {
  return new T.Box3(new T.Vector3(x, y, z), new T.Vector3(endX, endY, endZ))
}

test('only identical static passes reuse room ranges, including after a mirror or shadow bake', t => {
  const { look, apply, camera, scene } = room()
  const geometry = scene.getObjectByName('Apartment').geometry
  const writes = t.mock.method(geometry, 'setDrawRange').mock
  look(0, 2.8, 0)
  assert.ok(writes.callCount() > 0)
  writes.resetCalls()
  apply(camera)
  assert.equal(writes.callCount(), 0)
  camera.fov += 2
  camera.updateProjectionMatrix()
  apply(camera)
  assert.ok(writes.callCount() > 0)
  const range = { ...geometry.drawRange }
  apply(camera, true)
  assert.equal(geometry.drawRange.count, Infinity)
  apply(camera)
  assert.deepEqual(geometry.drawRange, range)
  apply(camera, false, true)
  writes.resetCalls()
  apply(camera)
  assert.ok(writes.callCount() > 0)
  assert.deepEqual(geometry.drawRange, range)
})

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
  const { apply, updateShore } = createVisibility(scene, { solids: [solid] }, exterior)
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
  apply(camera, false, false, true)
  assert.ok(!far.visible, "wide capture can leave narrow flags unchanged")
  updateShore()
  assert.ok(!near.visible && partial.visible && far.visible)
  camera.position.y = 1.62
  apply(camera, true, false, true)
  assert.ok(near.visible && partial.visible && far.visible, "shadow bake retains eager visibility")
  // At both apartment clip distances the pier and its child batches
  // remain eligible. The returned frustum must keep its indoor range.
  const pier = new T.Group()
  const lamps = new T.Group()
  pier.boundingBox = lamps.userData.shoreBounds = far.boundingBox
  pier.add(lamps)
  exterior.userData.buildings.push(pier)
  camera.position.set(1.85,1.62,.5)
  camera.rotation.set(-.88,-.05,0,'YXZ')
  for (const distance of [48,3000]) {
    camera.far = distance
    camera.updateProjectionMatrix()
    pier.visible = lamps.visible = false
    const room = apply(camera)
    assert.equal(room.intersectsBox(pier.boundingBox),distance===3000)
    assert.ok(exterior.visible && pier.visible && lamps.visible)
    assert.ok(near.visible && partial.visible && far.visible)
  }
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
  look(5.92, layout.toiletZ, Math.PI)
  assert.ok(!shown('Laundry closet'))
  look(0, 1.63, 0)
  assert.ok(!shown('Laundry closet'))
})

test('the cat feeding station stays visible on the walk to the exit', () => {
  const { camera, apply, shown } = room()
  camera.position.set(4.1, 1.62, 7.65)
  camera.lookAt(2.61, 0.22, 8.48)
  apply(camera)
  assert.ok(shown('Cat feeding station'))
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

test('both hammock rigs return on a turn or rotation and stay hidden behind the bathroom wall', () => {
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
  assert.equal(visibleRigs(true), 0, 'the mirror frustum extends behind the partition')
})

test('an oblique reflection keeps the island through the opening and skips the hidden desk and skyline', () => {
  const scene = new T.Scene()
  const structure = new T.Group()
  structure.name = 'Apartment'
  const companion = new T.Group()
  companion.name = 'Companion'
  const exterior = new T.Group()
  const details = [new T.Group(), new T.Mesh(), new T.Mesh()]
  const disabled = new T.Mesh()
  disabled.visible = false
  scene.add(structure, companion, exterior, ...details, disabled)
  const desk = { geometry: { boundingBox: bounds(-1, 0, 0.15, 1, 1.55, 1.03) } }
  const { apply } = createVisibility(scene, { solids: [desk], details: [...details, disabled] }, exterior)
  const camera = new T.PerspectiveCamera()
  alignReflection(camera, new T.Vector3(6, 1.62, 6.6))
  const frustum = apply(camera, false, true)
  assert.ok(frustum.intersectsBox(desk.geometry.boundingBox), 'ordinary camera culling alone would draw the desk')
  assert.ok(companion.visible && !desk.visible && !exterior.visible)
  assert.ok(details.every(part => !part.visible), 'skip the chassis, labels and LEDs together')
  apply(camera, true, true)
  assert.ok(desk.visible && details.every(part => part.visible), 'shadow baking includes hidden desk geometry')
  apply(camera, false, true)
  camera.position.set(0, 1.62, 2.5)
  camera.lookAt(0, 1, 0.5)
  camera.updateProjectionMatrix()
  apply(camera)
  assert.ok(desk.visible && details.every(part => part.visible) && exterior.visible, 'restore the main view')
  assert.ok(!disabled.visible, 'preserve an already hidden detail')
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

test('solid returns hide the bedroom from the hall and the kitchen from the entry landing', () => {
  const { look, shown, exterior } = room()
  look(4.35, 5.8, 0)
  assert.ok(!shown('Bedroom'))
  look(2.8, 9, 0)
  assert.ok(!shown('Bedroom') && !shown('Kitchen') && !exterior.visible)
  look(4.25, 5.5, Math.PI / 2)
  assert.ok(shown('Kitchen') && shown('Island'))
})

test('wide bedroom views only include furnishings visible through the doorway', () => {
  const { camera, look, shown } = room()
  camera.aspect = 16 / 9
  camera.updateProjectionMatrix()
  look(6.15, 3.65, Math.PI / 2)
  assert.ok(shown('Lounge') && shown('Bedroom') && shown('Cat pole'))
  assert.ok(!shown('Island') && !shown('Kitchen'))
  look(6.15, 2.9, Math.PI / 2)
  assert.ok(shown('Island'))
})

test('free cats follow the camera and room changes without hiding an interaction', () => {
  const cat = { root: new T.Group() }
  const { camera, apply, look } = room(undefined, [cat])
  cat.root.position.set(0, 0.94, 5)
  look(0, 1.63, 0)
  assert.ok(!cat.root.visible)
  for (const state of ['held', 'returning', 'reacting']) {
    cat[state] = true
    apply(camera)
    assert.ok(cat.root.visible)
    cat[state] = false
  }
  look(0, 1.63, Math.PI)
  assert.ok(cat.root.visible)
  cat.root.position.set(4.4, 0, 2.8)
  look(4.4, 5.8, 0)
  assert.ok(!cat.root.visible)
  look(4.4, 4, 0)
  assert.ok(cat.root.visible)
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
  camera.lookAt(5.32, 0.15, layout.toiletZ)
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

test('the desk blocks the tower until a downward or sideways look exposes it', () => {
  const tower = bounds(0.5, 0.01, 0.44, 0.79, 0.5, 0.94)
  const camera = new T.PerspectiveCamera(77, 1.6, 0.018, 3000)
  camera.position.set(0.015, 1.295, 1.26)
  const testView = pitch => {
    camera.rotation.x = pitch
    camera.updateMatrixWorld()
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    assert.ok(frustum.intersectsBox(tower))
    return belowDesk(camera.position, tower, frustum)
  }
  assert.ok(testView(-0.295))
  assert.ok(!testView(-1))
  camera.position.x = 1.7
  assert.ok(!testView(-0.4))
})

test('a roaming cat behind the bathroom wall returns when it walks through the doorway', () => {
  const cat = createCats(new T.Scene()).cats.find(cat => cat.name === 'Loki')
  const { apply, camera, look } = room(undefined, [cat])
  cat.root.position.set(-0.87, 0, 1.1)
  look(6.12, 5.87, Math.PI / 2)
  assert.equal(cat.root.visible, false)
  alignReflection(camera, new T.Vector3(6.12, 1.62, 5.87))
  apply(camera, false, true)
  assert.equal(cat.root.visible, false)
  cat.root.position.set(5.1, 0, 5.94)
  apply(camera, false, true)
  assert.equal(cat.root.visible, true)
  cat.root.position.set(-0.87, 0, 1.1)
  camera.updateProjectionMatrix()
  look(0, 2, Math.PI)
  assert.equal(cat.root.visible, true)
})

test('rain and snow only render in views that include the windows', () => {
  const { look, shown } = room(createPocket())
  look(.76, 2.02, 0)
  assert.ok(shown('Window weather'))
  look(-2.824, 5.59, Math.PI)
  assert.ok(!shown('Window weather'))
  look(6.12, 5.87, -Math.PI/2)
  assert.ok(!shown('Window weather'))
  look(6.2, 2, 0)
  assert.ok(shown('Window weather'))
})

test('unchanged eyes reuse only static shore tests and recheck projection changes', () => {
  const scene = new T.Scene(), structure = new T.Group(), exterior = new T.Group()
  structure.name = 'Apartment'
  scene.add(structure)
  const box = bounds(-8, -120, -200, 8, -113, -185)
  let reads = 0
  const block = { get boundingBox() { reads++; return box } }
  exterior.userData.buildings = [block]
  const { apply } = createVisibility(scene, { solids: [] }, exterior)
  const camera = new T.PerspectiveCamera(45, 390 / 844, .018, 48)
  camera.position.set(1.85, 1.62, .5)
  camera.rotation.x = -.7
  apply(camera)
  assert.ok(block.visible)
  for (let i=0; i<60; i++) apply(camera)
  assert.equal(reads, 1)
  camera.position.x += .01
  apply(camera)
  assert.equal(reads, 2)
  camera.rotation.x = 0
  apply(camera)
  assert.ok(!block.visible)
  assert.equal(reads, 3)
  camera.fov = 96
  camera.updateProjectionMatrix()
  apply(camera)
  assert.ok(block.visible)
  assert.equal(reads, 4)
})

test('static print panes skip gaps between individual panels and reappear after a turn or bake', () => {
  const { scene, camera, apply } = room()
  const prints = scene.getObjectByName('Framed print glazing')
  camera.position.set(-2.65, 1.62, 5.53)
  camera.rotation.set(-.15, Math.PI, 0, 'YXZ')
  const frustum = apply(camera)
  assert.equal(frustum.intersectsObject(prints), true, 'the batch sphere alone is too loose')
  assert.equal(prints.visible, false)
  apply(camera, true)
  assert.equal(prints.visible, true)
  apply(camera)
  assert.equal(prints.visible, false)
  camera.position.set(-2, 1.62, 1.845)
  camera.rotation.y = Math.PI / 2
  apply(camera)
  assert.equal(prints.visible, true)
})

test('narrow room draws keep every triangle touching the frustum and reset fully for a shadow bake',()=>{
  const {scene,camera,apply} = room()
  const corner = new T.Vector3(), bounds = new T.Box3()
  for (const [name,x,z,yaw] of [
    ['Walnut floor',-2.65,5.53,Math.PI], ['Granite counters',-2.65,5.53,Math.PI],
    ['Light fixtures',-2.65,5.53,Math.PI], ['Contact shadows',-2.65,5.53,Math.PI],
    ['Kitchen',-2.65,5.53,Math.PI], ['Lounge',.76,2.02,1.63], ['Bathroom',6.45,5.89,-1.51],
  ]) {
    const mesh = scene.getObjectByName(name)
    const {attributes,index,drawRange} = mesh.geometry
    camera.position.set(x,1.62,z)
    camera.rotation.set(-.15,yaw,0,'YXZ')
    const frustum = apply(camera)
    assert.ok(mesh.visible,name)
    assert.ok(drawRange.count < index.count,name)
    for (let i=0; i<index.count; i+=3) {
      if (i>=drawRange.start && i<drawRange.start+drawRange.count) continue
      bounds.makeEmpty()
      for (let j=0;j<3;j++) bounds.expandByPoint(corner.fromBufferAttribute(attributes.position,index.getX(i+j)))
      assert.ok(!frustum.intersectsBox(bounds),name+' missing triangle '+i/3)
    }
    apply(camera,true)
    assert.deepEqual(drawRange,{start:0,count:Infinity})
  }
})

test('a wide lounge view clips bedroom and bathroom furniture behind solid jambs', () => {
  const scene = new T.Scene()
  const structure = new T.Group()
  structure.name = 'Apartment'
  scene.add(structure)
  function fixture(name, x, z) {
    const mesh = new T.Mesh(new T.BoxGeometry(.04,.04,.04).translate(x,1,z))
    mesh.geometry.computeBoundingBox()
    mesh.name = name
    structure.add(mesh)
    return mesh
  }
  const bed = fixture('Bedroom',5,4.15)
  const bath = fixture('Bathroom',6,6.02)
  const { apply } = createVisibility(scene, { solids: [] }, new T.Group())
  const camera = new T.PerspectiveCamera(64,16/9,.018,48)
  camera.rotation.y = -Math.PI/2
  camera.position.set(0,1.62,2.9)
  let view = apply(camera)
  assert.ok(view.intersectsBox(bed.geometry.boundingBox))
  assert.ok(!bed.visible && bath.visible)
  camera.position.z = 1.7
  view = apply(camera)
  assert.ok(view.intersectsBox(bath.geometry.boundingBox))
  assert.ok(bed.visible && !bath.visible)
  apply(camera,true)
  assert.ok(bed.visible && bath.visible)
})

test('walking cats use tighter bounds while jumps and interactions retain full reach', () => {
  const cat = { root:new T.Group(), canCarry:true }
  const { look } = room(undefined,[cat])
  cat.root.position.set(1.12,0,.7)
  look(0,2.4,0)
  assert.ok(!cat.root.visible)
  cat.canCarry = false
  look(0,2.4,0)
  assert.ok(cat.root.visible)
  cat.canCarry = true
  cat.root.position.x = .96
  look(0,2.4,0)
  assert.ok(cat.root.visible)
  look(0,1.7,Math.PI)
  assert.ok(cat.root.visible)
})


test('entrance sightlines keep the shower visible through its real jamb, not the unrelated kitchen portal',()=>{
  const door=createPocket()
  const {scene,camera,apply,shown}=room(door)
  scene.updateMatrixWorld(true)
  const shell=scene.getObjectByName('Apartment'), bath=scene.getObjectByName('Bathroom')
  const ray=new T.Raycaster(), target=new T.Vector3(5.8,1.3,4.9)
  let showerRays=0,wallRays=0
  for(const aspect of [390/844,844/390]){
    camera.aspect=aspect
    camera.updateProjectionMatrix()
    for(const [x,z] of [[2.6,9.2],[2.65,9.4],[2.8,9.6],[3,9.8],[3.4,9.8],[4.1,7.5]]){
      camera.position.set(x,1.62,z)
      camera.lookAt(target)
      const points=[new T.Vector2(0,0),new T.Vector2(-.1,.04),new T.Vector2(.1,-.04)]
      apply(camera,true)
      const full=points.map(point=>{
        ray.setFromCamera(point,camera)
        return ray.intersectObjects([shell,bath],false)[0]
      })
      apply(camera)
      for(const [i,point] of points.entries()){
        if(!full[i])continue
        ray.setFromCamera(point,camera)
        const hit=ray.intersectObjects([shell,bath].filter(mesh=>mesh.visible),false)[0]
        assert.equal(hit?.object,full[i].object,'no pop-in or wall leak at '+x+','+z)
        assert.ok(Math.abs(hit.distance-full[i].distance)<1e-6)
        if(hit.object===bath)showerRays++
        else wallRays++
      }
    }
  }
  assert.ok(showerRays>0 && wallRays>0)
  camera.position.set(2.6,1.62,9.2)
  camera.lookAt(target)
  apply(camera)
  assert.ok(shown('Bathroom') && shown('Tub slider'))
  camera.lookAt(2.6,1.62,11.1)
  apply(camera)
  assert.ok(!shown('Bathroom') && !shown('Tub slider'))
  const near={x:4.32,z:5.87}
  door.toggle(near);door.update(1,near)
  camera.lookAt(target);apply(camera)
  assert.ok(!shown('Bathroom') && !shown('Tub slider'))
  door.toggle(near);door.update(1,near);apply(camera)
  assert.ok(shown('Bathroom') && shown('Tub slider'))
})
