import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createCompanion, kitchenCompanion } from '../src/companion.js'
import { laptop, typingActivity } from '../src/island.js'

test('typing reaches the key plane with alternating hands and clears it during both pauses', () => {
  const scene = new THREE.Scene()
  const update = createCompanion(scene)
  const hands = scene.getObjectsByProperty('name','Companion hand')
  assert.equal(hands.length,2)
  const contacts = [new Set(),new Set()]
  const point = new THREE.Vector3()
  for (let i = 0; i < 13.8 * 30; i++) {
    const time = i / 30
    update(time)
    scene.updateMatrixWorld()
    for (const [side, hand] of hands.entries()) {
      let clearance = Infinity
      for (let j = 0; j < hand.geometry.attributes.position.count; j++) {
        hand.getVertexPosition(j,point).applyMatrix4(hand.matrixWorld).sub(laptop)
        const gap = point.y - .0146
        if (gap < .001) {
          assert.ok(Math.abs(point.x) <= .15 && Math.abs(point.z - .044) <= .0595)
        }
        clearance = Math.min(clearance,gap)
      }
      assert.ok(clearance > -.0001, 'finger passed through the keyboard')
      if (!typingActivity(time)) assert.ok(clearance > .002, 'hands rest above the keys')
      if (clearance < .0003) {
        const finger = hand.morphTargetInfluences.findIndex(n => n > .95)
        assert.ok(finger >= 0)
        contacts[side].add(finger)
      }
    }
  }
  for (const digits of contacts) assert.equal(digits.size,4)
})

test('the kitchen rig can still build on first sight after a direct garage launch', () => {
  const scene = new THREE.Scene()
  const tick = kitchenCompanion(scene)
  const anchor = scene.getObjectByName('Companion')
  anchor.visible = false
  tick(0,.016,false)
  assert.equal(anchor.children.length,0)
  tick(1,.016,true)
  const rig = anchor.children[0]
  assert.ok(rig.getObjectByName('Companion hand'))
  tick(2,.016,false)
  anchor.visible = true
  tick(3,.016,false)
  assert.equal(anchor.children.length,1)
  assert.equal(anchor.children[0],rig)
})

test('preparing the kitchen before walking does not animate hidden hands or rebuild the rig', () => {
  const scene = new THREE.Scene()
  const tick = kitchenCompanion(scene)
  const anchor = scene.getObjectByName('Companion')
  anchor.visible = false
  tick.prepare()
  const rig = anchor.children[0]
  const hand = rig.getObjectByName('Companion hand')
  const pose = hand.morphTargetInfluences.slice()
  tick.prepare()
  tick(3, .016, false)
  assert.deepEqual(hand.morphTargetInfluences, pose)
  tick(4, .016, true)
  assert.equal(anchor.children.length, 1)
  assert.equal(anchor.children[0], rig)
})

test('a staged face after a B1 launch stays private until the complete rig is visible',()=>{
  const scene = new THREE.Scene()
  const tick = kitchenCompanion(scene)
  const anchor = scene.getObjectByName('Companion')
  tick.prepareFace()
  tick.prepareFace()
  assert.equal(anchor.children.length,0)
  const eye = new THREE.Vector3(7,1.6,6)
  assert.equal(tick(1,.016,false,eye),true)
  const hand = anchor.getObjectByName('Companion hand')
  assert.ok(hand)
  const pose = hand.morphTargetInfluences.slice()
  tick(1.01,.01,false,eye)
  assert.deepEqual(hand.morphTargetInfluences,pose)
  tick.prepareFace()
  tick.prepare()
  assert.equal(anchor.children.length,1)
  assert.equal(anchor.getObjectByName('Companion hand'),hand)
})

test('a turn during idle preparation finishes the same actor before the first pose',()=>{
  const scene = new THREE.Scene()
  const tick = kitchenCompanion(scene)
  const anchor = scene.getObjectByName('Companion')
  const face = tick.prepareFace.idle()
  face.next().value()
  assert.equal(anchor.children.length,0)
  tick.prepareFace()
  assert.ok(face.next().done)
  const body = tick.prepare.idle()
  body.next().value()
  assert.equal(anchor.children.length,0)
  assert.ok(tick(2,.016,false))
  assert.ok(body.next().done)
  assert.equal(anchor.children.length,1)
  assert.ok(anchor.getObjectByName('Companion hand'))
})

test('refined seated idle retains the original geometry and animation budget', () => {
  const scene = new THREE.Scene()
  const update = createCompanion(scene)
  const root = scene.getObjectByName('Companion')
  const meshes = []
  root.traverse(o => { if (o.isMesh) meshes.push(o) })
  assert.equal(meshes.length, 20)
  assert.equal(meshes.reduce((n,o) => n + o.geometry.attributes.position.count, 0), 31930)
  assert.equal(meshes.reduce((n,o) => n + o.geometry.drawRange.count / 3, 0), 57024)
  const eyes = root.getObjectByName('Companion eyes')
  const hair = root.getObjectByName('Companion hair')
  const geometry = meshes.map(o => o.geometry)
  const versions = geometry.map(g => g.attributes.position.version)
  const bones = hair.skeleton.bones.slice()
  assert.equal(bones.length, 2)
  let blink = 0, open = Infinity, minSway = Infinity, maxSway = -Infinity
  for (let i = 0; i < 420; i++) {
    update(i / 30)
    scene.updateMatrixWorld()
    blink = Math.max(blink, eyes.morphTargetInfluences[0])
    open = Math.min(open, eyes.morphTargetInfluences[0])
    minSway = Math.min(minSway, hair.morphTargetInfluences[0])
    maxSway = Math.max(maxSway, hair.morphTargetInfluences[0])
    assert.ok(eyes.morphTargetInfluences.every(Number.isFinite))
    assert.ok(hair.morphTargetInfluences.every(Number.isFinite))
    assert.ok(eyes.morphTargetInfluences[0] >= 0 && eyes.morphTargetInfluences[0] <= 1)
  }
  assert.ok(blink > .9 && open === 0)
  assert.ok(maxSway - minSway > .05 && Math.max(Math.abs(minSway), Math.abs(maxSway)) < .15)
  assert.deepEqual(hair.skeleton.bones, bones)
  assert.deepEqual(meshes.map(o => o.geometry), geometry)
  assert.deepEqual(geometry.map(g => g.attributes.position.version), versions)
})
