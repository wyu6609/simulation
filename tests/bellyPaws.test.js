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
    if (id > 11) {
      assert.ok(toes.z < 0 && pads.y < -0.5, `${label} hind soles should turn away`)
      continue
    }
    assert.ok(pads.y > 0.32 && pads.x > 0.5, `${label} front pads face away from the open flank`)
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

test('four toe beans and a palm face the player on each front paw, with fur on the rear paws', () => {
  // Sample the actual visible surface. A correct bone direction alone would
  // miss a pad buried in the cuff or another paw blocking the view.
  const ray = new THREE.Raycaster(), target = new THREE.Vector3(), paint = new THREE.Color()
  function checkView(cat, eye) {
    cat.update(0.61, 0.61, eye)
    cat.root.updateMatrixWorld(true)
    const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
    const { color, skinIndex } = mesh.geometry.attributes
    const pad = cat.name === 'Loki' ? 0x79605f : 0xd7979a
    for (const index of [8, 11, 14, 17]) {
      const foot = mesh.skeleton.bones[index]
      for (const x of [-1.99, -0.69, 0, 0.69, 1.99]) {
        const z = x === 0 ? 0 : Math.abs(x) > 1 ? 1.87 : 2.56
        foot.localToWorld(target.set(x, -1.8, z))
        ray.set(eye, target.sub(eye).normalize())
        const { face } = ray.intersectObject(mesh)[0]
        const label = cat.name + ' paw ' + index + ', toe ' + x
        assert.equal(skinIndex.getX(face.a), index, label)
        assert.equal(paint.fromBufferAttribute(color, face.a).getHex() === pad, index < 12, label)
      }
    }
  }
  for (const cat of createCats(new THREE.Scene(), () => 0.8).cats) {
    if (cat.name === 'Shadow') checkView(cat, new THREE.Vector3(1.56, 1.62, 0.76))
    assert.ok(cat.carry())
    cat.root.position.set(0, 0, 0)
    // Typical desktop, looking down, and phone cradles.
    for (const [height, distance, angle] of [[0.44, 0.407, 0.16], [0.68, 0.245, 0.16], [0.51, 0.52, 0.28]]) {
      cat.root.rotation.set(0, -Math.PI / 2 - angle, 0)
      checkView(cat, new THREE.Vector3(0, height, distance))
    }
  }
})
