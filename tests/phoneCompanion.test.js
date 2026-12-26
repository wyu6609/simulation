import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createPlayerBody } from '../src/player/body.js'
import { deskView } from '../src/player/deskView.js'
import { createCompanion, kitchenCompanion } from '../src/companion.js'
import { islandSeat } from '../src/island.js'
import { phoneDisplay } from '../src/player/smartphone.js'
import { companionPicker } from '../src/companionReaction.js'

test('handheld phone shares the existing avatar, stays hidden at rest and follows the camera',()=>{
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(69,1.5,.018,48)
  const update=createPlayerBody(scene)
  const state={player:{x:0,y:1.62,z:2},walking:true,gait:{pace:0,steps:0,stride:0},phoneAmount:0}
  camera.position.set(0,1.62,2); camera.rotation.set(-.26,2.12,0,'YXZ')
  const root=update(camera,state,0,.016,scene,true)
  assert.equal(update.phoneScreen.parent.visible,false)
  state.phoneAmount=1
  update(camera,state,.5,.016,scene,true)
  root.updateMatrixWorld(true); camera.updateMatrixWorld(true)
  const center=update.phoneScreen.getWorldPosition(new T.Vector3()).applyMatrix4(camera.matrixWorldInverse)
  assert.ok(root.visible && update.phoneScreen.parent.visible)
  assert.ok(center.z>-.30 && center.z<-.23 && Math.abs(center.x)<.03)
  assert.equal(phoneDisplay.pixelsX,390)
  assert.equal(phoneDisplay.pixelsY,844)
  const p=update.phoneScreen.parent
  assert.equal(p.children.length,3)
  state.phoneAmount=0
  update(camera,state,1,.016,scene,true)
  assert.equal(p.visible,false)
})

test('a pocketed phone skips desk bounds tests and the held arm returns to its seated pose',()=>{
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(65,1.5,.018,48)
  const update=createPlayerBody(scene)
  const state={player:{x:0,z:1.63},walking:false,gait:{pace:0,steps:0,stride:0},phoneAmount:0}
  camera.position.set(0,1.295,1.63)
  camera.updateMatrixWorld()
  const frame=()=>{update(camera,state,.4,1/60,scene,true); scene.updateMatrixWorld(true)}
  frame()
  const screen=update.phoneScreen, root=screen.parent.parent
  const hand=root.getObjectByName('Right hand')
  const rest=hand.matrixWorld.clone()
  const mask=deskView(root)
  screen.geometry.boundingBox=null
  mask.apply(camera)
  mask.restore()
  assert.equal(screen.geometry.boundingBox,null)
  for(const amount of [.3,1,.6,0]) {
    state.phoneAmount=amount
    frame()
    mask.apply(camera)
    mask.restore()
    assert.ok(screen.geometry.boundingBox)
    assert.equal(screen.parent.visible,amount>0)
    assert.equal(hand.matrixWorld.equals(rest),amount===0)
  }
})

test('companion greets a nearby visitor with one transient heart and returns to her typing idle',()=>{
  const scene=new T.Scene()
  const update=createCompanion(scene)
  const visitor=new T.Vector3(islandSeat.x+.8,1.54,islandSeat.z-.5)
  update(1)
  assert.equal(scene.getObjectByName('Companion pixel heart'),undefined)
  update.react(visitor)
  update(1.5)
  const heart=scene.getObjectByName('Companion pixel heart')
  assert.ok(heart.visible && heart.scale.x>.5)
  assert.ok(heart.geometry.index.count>0)
  update(3)
  assert.equal(heart.visible,false)
  update.react(visitor)
  update(3.5)
  assert.equal(scene.getObjectsByProperty('name','Companion pixel heart').length,1)
  assert.equal(heart.visible,true)
  update(6)
  assert.equal(heart.visible,false)
})

test('companion picking uses only the three small seated volumes and ignores hidden rooms',()=>{
  const pick=companionPicker()
  const origin=new T.Vector3(islandSeat.x,1.39,islandSeat.z-1)
  assert.ok(Number.isFinite(pick(new T.Ray(origin,new T.Vector3(0,0,1)))))
  assert.equal(pick(new T.Ray(origin,new T.Vector3(0,1,0))),Infinity)
  const scene=new T.Scene(), companion=kitchenCompanion(scene)
  scene.getObjectByName('Companion').visible=false
  assert.equal(companion.pick(new T.Ray(origin,new T.Vector3(0,0,1))),Infinity)
})
