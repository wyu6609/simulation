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

test('the kitchen rig is built only on first sight and survives room transitions', () => {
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
