import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'

// The rigid rig models toes along local +Z and pads along local -Y.
// Bones share a parent, so these measurements are in cat-local centimetres.
function checkPaws(bones, label) {
  for (const id of [8, 11, 14, 17]) {
    const foot = bones[id], shin = bones[id - 1]
    const limb = foot.position.clone().sub(shin.position)
    const toes = new THREE.Vector3(0, 0, 1).applyQuaternion(foot.quaternion)
    const pads = new THREE.Vector3(0, -1, 0).applyQuaternion(foot.quaternion)
    assert.ok(toes.dot(limb) > 0, `${label} paw ${id} points back into the limb`)
    assert.ok(pads.y > 0, `${label} paw ${id} has upside-down pads`)
    if (id > 11) continue
    assert.ok(toes.z > 0, `${label} front toes point toward the tail`)
    assert.ok(limb.length() >= 4.5, `${label} forearm collapsed to ${limb.length()} cm`)
    const wrist = new THREE.Vector3(0, -8, 0).applyMatrix4(shin.matrix)
    assert.ok(wrist.distanceTo(foot.position) < 0.01, `${label} wrist misses the paw`)
  }
}

function checkPoseCycle(cat) {
  const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
  const { bones } = mesh.skeleton
  const { skinIndex } = mesh.geometry.attributes
  const forelimbs = []
  for (let i = 0; i < skinIndex.count; i++) {
    if ([7, 8, 10, 11].includes(skinIndex.getX(i))) forelimbs.push(i)
  }
  // Transform the rendered forearms and toes into the head oval from sculpt().
  const radii = new THREE.Vector3(cat.name === 'Ninja' ? 9.9 : 10.6, 8.7, 8.6)
  const vertex = new THREE.Vector3()
  const tongue = cat.root.getObjectByName('Tongue')
  let reacted = false
  // Skip the pickup blend, then sample both sides' curl peaks and the lick.
  for (let frame = 4; frame <= 80; frame++) {
    if (!cat.held && (frame === 15 || frame === 53)) cat.pet()
    const t = frame / 8
    cat.update(t, frame === 4 ? t : 1 / 8)
    cat.root.updateMatrixWorld(true)
    reacted ||= cat.held ? tongue.scale.y > 0.9 : cat.reacting
    const label = `${cat.name} at ${t}s`
    checkPaws(bones, label)
    const toHead = bones[1].matrix.clone().invert()
    for (const i of forelimbs) {
      mesh.getVertexPosition(i, vertex).applyMatrix4(toHead).divide(radii)
      assert.ok(vertex.lengthSq() >= 1, `${label} vertex ${i} clips the head`)
    }
  }
  assert.ok(reacted, 'the cycle must include a lick or pet reaction')
}

test('all carried cats keep their front paws extended and clear of the face', () => {
  for (const cat of createCats(new THREE.Scene(), () => 0.8).cats) {
    assert.ok(cat.carry())
    checkPoseCycle(cat)
  }
})

test('Shadow curls both forepaws toward his chin in the hammock', () => {
  const shadow = createCats(new THREE.Scene()).cats.find(cat => cat.name === 'Shadow')
  checkPoseCycle(shadow)
})
