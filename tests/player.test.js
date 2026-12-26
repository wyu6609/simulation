import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { bed, bedside } from '../src/bedroomLayout.js'
import { createPlayerBody } from '../src/player/body.js'
import { deskView } from '../src/player/deskView.js'
import { makeAirMax } from '../src/player/airMax.js'
import { disposeRooms } from '../src/disposeRooms.js'
import { layout } from '../src/entryLayout.js'
import { advanceGait, deskChair, deskSwivel, restSpots, seatedEyeOffset, walkSpeed } from '../src/navigation.js'

function setup() {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(75, 390 / 844, 0.018, 3000)
  const update = createPlayerBody(scene)
  const state = { walking: false, transition: null, gait: { steps: 0, pace: 0, stride: 0 }, player: { x: 0, z: 1.63 } }
  const mesh = (name) => scene.getObjectByName(name)
  const position = (name) => mesh(name).getWorldPosition(new THREE.Vector3())
  function frame(time = 0) {
    camera.position.set(state.player.x, state.resting?.view.y ?? (state.walking ? 1.62 : 1.295), state.player.z)
    camera.updateMatrixWorld()
    update(camera, state, time, 1 / 60)
    scene.updateMatrixWorld()
  }
  return { camera, state, mesh, position, frame }
}

test('the chair stays under the hips and the arms keep their walking lengths as the player swivels', () => {
  const { state, frame, position, camera, mesh } = setup()
  for (const yaw of [0, 0.23, -0.66, 0.82, 1.4, Math.PI, -Math.PI / 2]) {
    const pivot = deskSwivel(yaw)
    state.player.x = deskChair.x - seatedEyeOffset * Math.sin(pivot)
    state.player.z = deskChair.z - seatedEyeOffset * Math.cos(pivot)
    camera.rotation.set(-1.42, yaw, 0, 'YXZ')
    frame()
    const hips = position('Player')
    assert.ok(Math.hypot(hips.x - deskChair.x, hips.z - deskChair.z) < 1e-6)
    assert.ok(Math.abs(hips.y - 0.5115 - 0.09) < 0.01)
    for (const side of ['Left', 'Right']) {
      assert.equal(mesh(side + ' upper sleeve').scale.y, 1)
      assert.equal(mesh(side + ' cuff').scale.y, 1)
    }
    if (pivot !== 0) continue
    const left = position('Left hand'),
      right = position('Right hand')
    assert.ok(Math.abs(left.x + 0.145) < 0.015 && Math.abs(left.z - 0.973) < 0.015)
    assert.ok(Math.abs(right.x - 0.275) < 0.025 && Math.abs(right.z - 0.92) < 0.025)
    assert.ok(Math.min(left.y, right.y) > 0.82 && Math.max(left.y, right.y) < 0.86)
  }
})

test('looking down shows both hands and grounded feet on narrow screens at any heading', () => {
  const { camera, state, mesh, frame } = setup()
  state.walking = true
  for (const yaw of [0, 1.17, Math.PI, -Math.PI / 2]) {
    camera.rotation.set(-1.42, yaw, 0, 'YXZ')
    frame()
    for (const name of ['Left hand', 'Right hand', 'Left sock', 'Right sock']) {
      const bounds = new THREE.Box3().setFromObject(mesh(name), true)
      const center = bounds.getCenter(new THREE.Vector3()).project(camera)
      assert.ok(Math.abs(center.x) < 0.95 && Math.abs(center.y) < 0.95 && Math.abs(center.z) < 1, name)
      if (name.endsWith('sock')) assert.ok(Math.abs(bounds.min.y) < 0.003)
    }
  }
})

test('seated hips stay on the stool and toilet when looking to either side', () => {
  const { camera, state, frame, position } = setup()
  state.walking = true
  for (const [spot, x, z, seat] of [
    [restSpots.stool, 0.806, 4.579, 0.715],
    [restSpots.toilet, 6.854, layout.toiletZ, 0.505],
  ]) {
    state.resting = spot
    state.player = { ...spot.view }
    for (const offset of [-1, 1]) {
      camera.rotation.set(-0.45, spot.facing + offset, 0, 'YXZ')
      frame()
      const hips = position('Player')
      assert.ok(Math.hypot(x - hips.x, z - hips.z) < 0.15, spot.id)
      assert.ok(Math.abs(hips.y - seat - 0.11) < 0.03, spot.id)
    }
  }
})

test('lying on the bed reclines the whole body toward the footboard and getting up restores it', () => {
  const { camera, state, mesh, position, frame } = setup()
  state.walking = true
  state.resting = restSpots.bed
  state.player = { ...state.resting.view }
  camera.fov = 86
  camera.updateProjectionMatrix()
  camera.rotation.set(state.player.pitch, state.player.yaw, 0, 'YXZ')
  frame()
  const head = position('Player head')
  const hips = position('Player')
  assert.ok(head.z > bed.z + 0.35 && head.z < bed.z + bed.d / 2 && head.y < 1.15)
  assert.ok(hips.y > 0.67 && hips.y < 1 && head.z - hips.z > 0.5)
  for (const side of ['Left', 'Right']) {
    assert.equal(mesh(side + ' Air Max'), undefined)
    assert.equal(mesh(side + ' sock').visible, true)
    const foot = new THREE.Box3().setFromObject(mesh(side + ' sock'), true)
    assert.ok(foot.min.z > bed.z - bed.d / 2 && hips.z - foot.max.z > 0.65)
    assert.ok(foot.min.x > bed.x - bed.w / 2 && foot.max.x < bed.x + bed.w / 2)
    assert.ok(foot.min.y >= 0.704 && foot.max.y < 1.15)
    for (const point of [foot.getCenter(new THREE.Vector3()), position(side + ' hand')]) {
      const screen = point.project(camera)
      assert.ok(Math.abs(screen.x) < 1 && Math.abs(screen.y) < 1 && Math.abs(screen.z) < 1)
    }
  }
  state.resting = null
  state.player = { x: bed.x - bedside.offset, z: 2.96 }
  frame()
  assert.ok(position('Player head').y > 1.5)
  for (const side of ['Left', 'Right']) {
    assert.equal(mesh(side + ' sock').visible, true)
    assert.ok(position(side + ' sock').y < 0.09)
  }
})

test('a planted foot stays on its mark at slow and full walking speeds', () => {
  for (const speed of [0.36, 1.2, walkSpeed, -walkSpeed]) {
    const { state, frame, position } = setup()
    state.walking = true
    let lastStep, contact
    for (let i = 0; i <= 150; i++) {
      const dz = speed / 60
      advanceGait(state.gait, Math.abs(dz), 1 / 60)
      state.player.z -= dz
      frame(i / 60)
      if (i < 40) continue
      const step = Math.floor(state.gait.steps)
      const foot = position(step % 2 ? 'Right sock' : 'Left sock')
      if (lastStep !== step) contact = foot
      assert.ok(Math.abs(foot.y) < 0.003, `speed ${speed}, height ${foot.y}`)
      assert.ok(foot.distanceTo(contact) < 0.002, `speed ${speed}, slip ${foot.distanceTo(contact)}`)
      lastStep = step
    }
  }
})

test('the feet stay separated and clear of the floor while shuffling and reversing', () => {
  const { state, frame, position } = setup()
  state.walking = true
  for (const angle of [0, Math.PI, Math.PI / 4, -Math.PI / 4, Math.PI * 0.75]) {
    for (let i = 0; i < 60; i++) {
      const distance = walkSpeed / 60
      advanceGait(state.gait, distance, 1 / 60)
      state.player.x += Math.cos(angle) * distance
      state.player.z += Math.sin(angle) * distance
      frame(i / 60)
      const left = position('Left sock'), right = position('Right sock')
      assert.ok(right.x - left.x > 0.115, `foot clearance ${right.x - left.x}`)
      assert.ok(Math.abs(Math.min(left.y, right.y)) < 0.004, `heights ${left.y}, ${right.y}`)
    }
  }
})

test('during a stride each arm swings opposite its leg and one foot stays planted', () => {
  const { state, frame, position } = setup()
  state.walking = true
  for (let i = 0; i <= 78; i++) {
    advanceGait(state.gait, i ? 0.02 : 0, 1 / 60)
    state.player.z = 2 - i * 0.02
    frame(i / 60)
    if (i < 35) continue
    const left = position('Left sock'),
      right = position('Right sock')
    assert.ok(Math.abs(Math.min(left.y, right.y)) < 0.007)
    if (Math.abs(left.z - right.z) < 0.23) continue
    const handDelta = position('Left hand').z - position('Right hand').z
    assert.ok(handDelta * (left.z - right.z) < 0)
  }
})

test('one player rig follows B1 door corrections, then sits back at the desk on every return', () => {
  const apartment = new THREE.Scene(), bay = new THREE.Scene()
  bay.userData.makeAirMax = makeAirMax
  const body = createPlayerBody(apartment)
  const original = apartment.getObjectByName('Player')
  const state = { gait: { steps:0, pace:0, stride:0 }, player:{ x:-2.65, z:6.6 } }
  for (const [fov,aspect] of [[59,1.6],[75,390/844]]) {
    const camera = new THREE.PerspectiveCamera(fov,aspect,.018,3000)
    state.walking = state.garage = true
    camera.rotation.set(-.103,-.299,0,'YXZ')
    body(camera,state,0,1/60,bay)
    assert.equal(original.visible,false)
    camera.rotation.set(-1.42,-.299,0,'YXZ')
    for (const x of [-2.65,-2.42]) {
      state.player.x = x
      camera.position.set(x,1.62,state.player.z)
      camera.updateMatrixWorld()
      assert.equal(body(camera,state,0,1/60,bay),original)
      assert.equal(original.parent,bay)
      assert.equal(original.visible,true)
      assert.equal(apartment.getObjectByName('Player'),undefined)
      assert.equal(bay.children.length,1)
      bay.updateMatrixWorld()
      const frustum = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      for (const side of ['Left','Right']) {
        assert.equal(original.getObjectByName(side+' sock'),undefined)
        for (const part of ['Air Max','hand','cuff']) {
          const mesh = original.getObjectByName(side+' '+part)
          const bounds = new THREE.Box3().setFromObject(mesh,true)
          const center = bounds.getCenter(new THREE.Vector3()).project(camera)
          assert.ok(mesh.visible && mesh.layers.test(camera.layers))
          assert.ok(frustum.intersectsBox(bounds),mesh.name)
          if (part!=='cuff') assert.ok(Math.abs(center.x)<1 && Math.abs(center.y)<1 && Math.abs(center.z)<1,mesh.name)
          if (part==='Air Max') {
            assert.deepEqual(mesh.position.toArray(),[.055,-.083,0])
            assert.equal(mesh.scale.z,1)
            assert.ok(Math.abs(bounds.min.y)<1e-6)
          }
        }
      }
    }
    state.walking = state.garage = false
    camera.rotation.set(0,0,0)
    camera.position.set(deskChair.x,1.295,deskChair.z-seatedEyeOffset)
    body(camera,state,1,1/60)
    assert.equal(original.parent,apartment)
    assert.equal(original.visible,true)
    assert.equal(bay.children.length,0)
    for (const side of ['Left','Right']) {
      const sock = original.getObjectByName(side+' sock')
      assert.equal(original.getObjectByName(side+' Air Max'),undefined)
      assert.deepEqual(sock.position.toArray(),[0,-.083,0])
      assert.equal(sock.scale.z,side==='Left' ? 1 : -1)
    }
    assert.ok(Math.abs(original.position.z-deskChair.z)<1e-6)
  }
})

test('the Air Max tread stays on the B1 floor through forward and backward strides', () => {
  const body = createPlayerBody(new THREE.Scene())
  const bay = new THREE.Scene()
  bay.userData.makeAirMax = makeAirMax
  const camera = new THREE.PerspectiveCamera(75,390/844,.018,48)
  camera.rotation.x = -1.42
  const state = {walking:true, garage:true, gait:{steps:0, pace:0, stride:0}, player:{x:0,z:0}}
  const box = new THREE.Box3()
  for (const speed of [walkSpeed,-walkSpeed]) {
    let highest = 0
    for (let i=0; i<60; i++) {
      advanceGait(state.gait,Math.abs(speed)/60,1/60)
      state.player.z -= speed/60
      camera.position.set(0,1.62,state.player.z)
      const avatar = body(camera,state,i/60,1/60,bay)
      bay.updateMatrixWorld()
      const soles = ['Left','Right'].map(side=>box.setFromObject(avatar.getObjectByName(side+' Air Max'),true).min.y)
      assert.ok(Math.abs(Math.min(...soles))<1e-6)
      highest = Math.max(highest,...soles)
    }
    assert.ok(highest>.08)
  }
})

test('the player builds one shared B1 shoe and releases both footwear variants from either floor', () => {
  for (const finishDownstairs of [false,true]) {
    const apartment = new THREE.Scene()
    const body = createPlayerBody(apartment)
    const camera = new THREE.PerspectiveCamera(75,390/844,.018,48)
    const state = { gait:{steps:0,pace:0,stride:0}, player:{x:0,z:0} }
    const avatar = apartment.getObjectByName('Player')
    const feet = label => ['Left','Right'].map(side=>avatar.getObjectByName(side+' '+label))
    const socks = feet('sock')
    const knit = socks[0].geometry
    let builds = 0, shoes
    const released = []
    knit.addEventListener('dispose',()=>released.push('socks'))
    for (let visit=0; visit<3; visit++) {
      const bay = new THREE.Scene()
      bay.userData.makeAirMax = material => {
        builds++
        const shoe = makeAirMax(material)
        shoes = shoe.geometry
        shoes.addEventListener('dispose',()=>released.push('shoes'))
        return shoe
      }
      state.garage = state.walking = true
      body(camera,state,0,1/60,bay)
      assert.equal(builds,1)
      assert.equal(shoes.index.count,8456*3)
      for (const [i,foot] of feet('Air Max').entries()) {
        assert.equal(foot,socks[i])
        assert.equal(foot.geometry,shoes)
        assert.equal(foot.parent.children.length,1)
      }
      if (finishDownstairs && visit===2) break
      state.garage = state.walking = false
      body(camera,state,1,1/60)
      for (const foot of feet('sock')) assert.equal(foot.geometry,knit)
    }
    assert.deepEqual(released,[])
    disposeRooms(avatar)
    assert.deepEqual(released.sort(),['shoes','socks'])
  }
})

test('a cached reflection can skip a level walking pose without losing contact on the next frame',()=>{
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(65,390/844,.018,48)
  const body = createPlayerBody(scene)
  const state = { walking:true, gait:{steps:0,pace:0,stride:0}, player:{x:5.8,z:5.87} }
  camera.position.set(5.8,1.62,5.87)
  const avatar = body(camera,state,0,1/60,scene,true)
  assert.equal(avatar.visible,false)
  assert.equal(avatar.getObjectByName('Player head').children.length,0)
  body(camera,state,.1,1/60,scene)
  assert.ok(avatar.visible)
  assert.ok(avatar.getObjectByName('Player head').children.length)
  camera.rotation.x = -1.1
  body(camera,state,.2,1/60,scene,true)
  assert.ok(avatar.visible)
  camera.rotation.x = 0
  state.carry = {weight:.5,cat:{root:new THREE.Group()}}
  body(camera,state,.3,1/60,scene,true)
  assert.ok(avatar.visible)
})

test('desk swivel trims only invisible jacket and chair sections and restores them after each view',()=>{
  const { mesh,state,camera,frame } = setup()
  const jacket = mesh('Driver full-zip fleece')
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(.6,.15,.65,6,6,6))
  cushion.position.set(deskChair.x,.5,deskChair.z)
  const mask = deskView(mesh('Player'),cushion)
  const clip = new THREE.Matrix4(), frustum = new THREE.Frustum()
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const box = new THREE.Box3()
  let skipped = 0, drawn = 0
  for (const yaw of [0,.4,1.2,-1.7]) for (const pitch of [-.14,-1.22]) {
    const turn=deskSwivel(yaw)
    state.player.x=deskChair.x-seatedEyeOffset*Math.sin(turn)
    state.player.z=deskChair.z-seatedEyeOffset*Math.cos(turn)
    camera.rotation.set(pitch,yaw,0,'YXZ')
    cushion.rotation.y=turn
    cushion.updateMatrixWorld()
    frame()
    mask.apply(camera)
    assert.ok(jacket.visible && jacket.getObjectByName('Fleece collar').visible)
    for (const part of [jacket,cushion]) {
      const { index, attributes:{position}, drawRange:{start,count} } = part.geometry
      clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(part.matrixWorld)
      frustum.setFromProjectionMatrix(clip)
      for (let i=0; i<index.count; i+=3) {
        if (part.layers.isEnabled(0) && i>=start && i<start+count) { drawn++; continue }
        skipped++
        a.fromBufferAttribute(position,index.getX(i))
        b.fromBufferAttribute(position,index.getX(i+1))
        c.fromBufferAttribute(position,index.getX(i+2))
        box.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c)
        assert.ok(!frustum.intersectsBox(box))
      }
    }
    mask.restore()
    assert.ok(jacket.children.every(child=>child.visible))
    for (const part of [jacket,cushion]) {
      assert.ok(part.layers.isEnabled(0))
      assert.deepEqual(part.geometry.drawRange,{start:0,count:Infinity})
    }
  }
  assert.ok(skipped && drawn)
})

test('desk culling keeps visible hands and restores hidden garment meshes before another camera or floor',()=>{
  const { mesh,state,camera,frame } = setup()
  const root=mesh('Player')
  const mask=deskView(root)
  const parts=root.getObjectsByProperty('isMesh',true).filter(part=>part.layers.isEnabled(0))
  const point=new THREE.Vector3()
  const clip=new THREE.Matrix4()
  let omitted=0, seen=0
  for (const aspect of [390/844,844/390]) {
    camera.aspect=aspect
    camera.fov=aspect<1 ? 108 : 63
    camera.updateProjectionMatrix()
    for (const yaw of [0,.12,-.31,1.34,-1.8]) for(const pitch of [-.14,-.9,-1.3]) {
      const turn=deskSwivel(yaw)
      state.player.x=deskChair.x-seatedEyeOffset*Math.sin(turn)
      state.player.z=deskChair.z-seatedEyeOffset*Math.cos(turn)
      camera.rotation.set(pitch,yaw,0,'YXZ')
      frame(.35)
      mask.apply(camera)
      for (const part of parts) {
        if (part.visible) {
          if (part.name.endsWith('hand')) seen++
          continue
        }
        omitted++
        clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(part.matrixWorld)
        for (let i=0;i<part.geometry.attributes.position.count;i++) {
          part.getVertexPosition(i,point).applyMatrix4(clip)
          assert.ok(Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))>1,part.name)
        }
      }
      mask.restore()
      assert.ok(parts.every(part=>part.visible))
    }
  }
  assert.ok(omitted>0 && seen>0)
})
