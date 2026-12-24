import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'
import { createCompanion } from '../src/companion.js'
import { laptop } from '../src/island.js'

const bones = (cat) => cat.root.getObjectByProperty('isSkinnedMesh', true).skeleton.bones

test('Miso looks between the keys and the companion through repeated typing cycles', () => {
  const scene = new THREE.Scene()
  const update = createCompanion(scene)
  const miso = createCats(scene).cats.find((cat) => cat.name === 'Miso')
  const head = bones(miso)[1]
  const face = scene.getObjectByName('passenger-face')
  const keys = new THREE.Vector3().copy(laptop)
  for (const start of [0, 13.8, 27.6]) {
    for (const t of [1, 8.4, 11]) {
      // Large time steps exercise the typist coming back into view.
      update(start + t)
      miso.update(start + t)
      const target = t === 8.4 ? face.getWorldPosition(new THREE.Vector3()) : keys.clone()
      const direction = target.sub(head.getWorldPosition(new THREE.Vector3())).normalize()
      assert.ok(head.getWorldDirection(new THREE.Vector3()).dot(direction) > 0.96)
    }
  }
})

test('repeated pets keep Bean seated and the heart rising at 30 and 60 fps', () => {
  const bean = createCats(new THREE.Scene()).cats.find((cat) => cat.name === 'Bean')
  const [torso, , , heart] = bones(bean)
  for (const fps of [30, 60]) {
    bean.pet()
    for (let i = 0; i < fps; i++) bean.update(i / fps, 1 / fps)
    const before = bean.root.position.clone()
    const height = heart.position.y
    bean.pet()
    bean.update(1, 1 / fps)
    assert.ok(bean.root.position.equals(before))
    assert.ok(Math.abs(torso.rotation.x + 0.49) < 1e-6)
    assert.ok(heart.position.y >= height && heart.scale.x > 0.95)
    for (let i = 1; i <= 2 * fps; i++) bean.update(1 + i / fps, 1 / fps)
    assert.ok(heart.scale.x < 0.01)
    assert.ok(bean.root.position.distanceTo(before) > 0.05)
  }
})
