import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'
import { createCompanion } from '../src/companion.js'
import { laptop } from '../src/island.js'

const bones = (cat) => cat.root.getObjectByProperty('isSkinnedMesh', true).skeleton.bones

test('Mochi follows the eye and relaxes instead of snapping at the rear angle wrap', () => {
  for (const hz of [20, 60]) {
    const mochi = createCats(new THREE.Scene()).cats[0]
    const head = bones(mochi)[1]
    const eye = new THREE.Vector3()
    let before = 0
    for (let i = 0; i <= hz * 8; i++) {
      const angle = mochi.root.rotation.y + Math.PI * i / (4 * hz)
      eye.set(Math.sin(angle), 0.46, Math.cos(angle)).add(mochi.root.position)
      mochi.update(i / hz, 1 / hz, eye)
      if (i === 2 * hz) assert.ok(head.rotation.y > 0.78)
      if (i === 6 * hz) assert.ok(head.rotation.y < -0.78)
      if (Math.abs(i - 4 * hz) < hz / 4) {
        assert.ok(Math.abs(head.rotation.y) < 0.23)
        assert.ok(Math.abs(head.rotation.y - before) < 0.02)
      }
      before = head.rotation.y
    }
  }
})

test('Bean stretches on the floor, keeps her paws down and settles when petted', () => {
  const bean = createCats(new THREE.Scene(), () => 0.8).cats[2]
  const rig = bones(bean)
  const [body, head] = rig
  let peak = false
  for (let i = 0; i < 60 * 90; i++) {
    bean.update(i / 60, 1 / 60)
    if (body.rotation.x < 0.4) continue
    assert.ok(bean.root.position.y < 0.02)
    assert.ok(head.position.y < body.position.y)
    for (const index of [8, 11, 14, 17]) {
      const paw = rig[index].position
      assert.equal(paw.y, 2.24)
      assert.ok(index < 12 ? paw.z > 20 && paw.z < 22 : paw.z < -10)
    }
    bean.pet()
    for (let n = 1; n < 24; n++) bean.update((i + n) / 60, 1 / 60)
    assert.ok(body.rotation.x < -0.48 && head.position.y > 25)
    peak = true
    break
  }
  assert.ok(peak, 'expected a floor stretch')
})

test('sleeping Yuzu curls her paws without waking, and the pet heart faces the viewer', () => {
  const yuzu = createCats(new THREE.Scene()).cats[3]
  const rig = bones(yuzu)
  const eye = new THREE.Vector3(0, 1.295, 1.63)
  let low = Infinity, high = -Infinity
  for (let i = 0; i < 300; i++) {
    if (i === 220) yuzu.pet()
    yuzu.update(i / 60, 1 / 60, eye)
    assert.ok(rig[2].scale.y < 0.01)
    low = Math.min(low, rig[8].rotation.x)
    high = Math.max(high, rig[8].rotation.x)
  }
  assert.ok(high - low > 0.25)
  const heart = rig[3]
  const direction = eye.clone().sub(heart.getWorldPosition(new THREE.Vector3())).normalize()
  assert.ok(heart.getWorldDirection(new THREE.Vector3()).dot(direction) > 0.995)
})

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
