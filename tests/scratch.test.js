import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'
import { createPocket, createBedroomPocket } from '../src/pocket.js'

// The toe tips, not the ankle pivots, should make contact with the panel.
function toeVertices(mesh, index) {
  const { position, skinIndex } = mesh.geometry.attributes
  const points = []
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) === index) points.push(new THREE.Vector3().fromBufferAttribute(position, i))
  }
  return points
}

for (const room of ['bedroom', 'bathroom']) {
  test('Loki alternates paws at the ' + room + ' door, thanks the player and moves on', () => {
    const bath = createPocket(), bedroom = createBedroomPocket()
    const door = room === 'bedroom' ? bedroom : bath
    const face = door.obstacle.x - (door === bedroom ? 0.023 : 0.034)
    const loki = createCats(new THREE.Scene(), () => 0.25, bath, bedroom).cats[2]
    const { root } = loki
    const mesh = root.getObjectByProperty('isSkinnedMesh', true)
    const bones = mesh.skeleton.bones
    const paws = [8, 11].map(i => ({ bone: bones[i], toes: toeVertices(mesh, i), contact: false }))
    const point = new THREE.Vector3()
    const eye = new THREE.Vector3(face - 0.8, 1.62, door === bedroom ? 3.1 : 6.2)
    let closed = false, rubbing = 0, left = false, right = false, heart = false
    for (let i = 0; i < 110 * 30; i++) {
      const { x, z } = root.position
      const near = door === bedroom ? x > 2.54 && z > 2.45 && z < 3.2 : x > 3.97 && z > 5.5 && z < 6.4
      if (!closed && near) closed = door.toggle(null, root.position)
      door.update(1 / 30, null, root.position)
      loki.update(i / 30, 1 / 30, eye)
      if (!closed) continue
      if (door.open) {
        if (bones[3].scale.x > 0.95) heart = true
        if (root.position.x > face + 0.4 && heart && !loki.reacting) return
      } else if (paws.every(({ bone }) => bone.position.y > 10)) {
        root.updateMatrixWorld()
        for (const paw of paws) {
          let furthest = -Infinity
          for (const toe of paw.toes) {
            furthest = Math.max(furthest, point.copy(toe).applyMatrix4(paw.bone.matrixWorld).x)
          }
          assert.ok(furthest <= face + 0.0001, 'toes stay on the room side of the panel')
          if (furthest > face - 0.001) paw.contact = true
        }
        const offset = paws[0].bone.position.y - paws[1].bone.position.y
        left ||= offset > 6
        right ||= offset < -6
        assert.ok(root.position.x + 0.24 < face, 'head clearance')
        for (const i of [14, 17]) assert.ok(Math.abs(bones[i].position.y - 2.24) < 0.1, 'rear paws grounded within 1 mm')
        if (++rubbing === 34) {
          assert.ok(left && right && paws.every(p => p.contact))
          assert.ok(!loki.reacting)
          assert.ok(door.toggle(null, root.position))
        }
      }
    }
    assert.fail('Loki should resume her route after the heart fades')
  })
}
