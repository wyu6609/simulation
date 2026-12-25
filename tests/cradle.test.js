import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createCats } from '../src/cats.js'
import { createCatReturn } from '../src/catReturn.js'

const cats = () => createCats(new THREE.Scene(), () => 0.8).cats
const bones = cat => cat.root.getObjectByProperty('isSkinnedMesh', true).skeleton.bones

test('all four cats cradle belly up, look up at the player, lick and blink without moving the arms', () => {
  for (const cat of cats()) {
    const { root } = cat
    const [body, head, lids] = bones(cat)
    const tongue = root.getObjectByName('Tongue')
    const shadow = root.children.find(child => child.isMesh && !child.isSkinnedMesh)
    const position = new THREE.Vector3(2.1, 1.27, 4.64)
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14, -1.2, -0.02))
    assert.equal(cat.carry(), true)
    assert.equal(cat.held, true)
    assert.equal(cat.canCarry, false)
    assert.equal(cat.carry(), false)
    assert.equal(cat.release(), false)
    root.position.copy(position)
    root.quaternion.copy(rotation)
    let licked = false, blinked = false
    for (let i = 1; i <= 90; i++) {
      cat.update(i / 30, 1 / 30)
      assert.ok(root.position.equals(position) && root.quaternion.equals(rotation))
      assert.equal(shadow.visible, false)
      if (i < 10) continue
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(head.quaternion)
      assert.ok(forward.x > 0.4 && forward.y > 0.65)
      assert.ok(body.rotation.z > 2.7)
      licked ||= tongue.scale.y > 0.9
      blinked ||= lids.scale.y < 0.03
    }
    assert.ok(licked && blinked)
    assert.ok(tongue.scale.y < 0.01 && lids.scale.y > 0.99)
  }
})

test('the held cat looks toward the viewer and her paws leave the lick visible', () => {
  const ray = new THREE.Raycaster()
  const point = new THREE.Vector3()
  for (const cat of cats()) {
    cat.carry()
    const mesh = cat.root.getObjectByProperty('isSkinnedMesh', true)
    const head = bones(cat)[1]
    const tongue = cat.root.getObjectByName('Tongue')
    cat.update(0.7, 0.7)
    // Desktop, portrait and looking straight down.
    for (const [height, distance, angle] of [[0.39, 0.435, 0.16], [0.434, 0.545, 0.28], [0.71, 0.225, 0.16]]) {
      cat.root.position.set(0, 0, 0)
      cat.root.rotation.set(0, -Math.PI / 2 - angle, 0)
      const eye = new THREE.Vector3(0, height, distance)
      cat.update(0.7, 0, eye)
      cat.root.updateMatrixWorld()
      const target = eye.clone().sub(head.getWorldPosition(point)).normalize()
      assert.ok(head.getWorldDirection(point).dot(target) > 0.98)
      const tip = tongue.localToWorld(point.set(0, -0.7, 0))
      ray.set(eye, tip.sub(eye).normalize())
      const hit = ray.intersectObject(mesh)[0]
      assert.equal(mesh.geometry.attributes.skinIndex.getX(hit.face.a), tongue.userData.index)
    }
  }
})

test('release walks each cat home upright and restores its own pose for repeated pickups', () => {
  const { route } = createCatReturn([], [])
  for (const [id, cat] of cats().entries()) {
    const { root, home } = cat
    const [body, , lids] = bones(cat)
    let time = 0
    const tick = () => cat.update(time += 1 / 60, 1 / 60)
    for (let trip = 0; trip < 2; trip++) {
      assert.equal(cat.lower(), false)
      assert.ok(cat.canCarry && cat.carry())
      for (let i = 0; i < 21; i++) tick()
      root.position.set(-1.7, 0.9, 3.6)
      root.rotation.set(0, 0, 0)
      assert.ok(cat.lower() && cat.held)
      assert.equal(cat.lower(), false)
      tick()
      assert.ok(body.rotation.z > 2.7, 'descent should blend out the cradled pose gradually')
      for (let i = 1; i < 28; i++) tick()
      assert.equal(root.position.y, 0.9, 'the arms still control placement')
      assert.ok(Math.abs(body.rotation.z) < 0.01 && Math.abs(body.rotation.x) < 0.01)
      for (const index of [8, 11, 14, 17]) assert.equal(bones(cat)[index].position.y, 2.24)
      root.position.y = 0
      assert.ok(cat.release(route(id, root, home)))
      assert.ok(cat.returning && !cat.held && !cat.canCarry && !cat.carry())
      for (let i = 0; i < 50; i++) tick()
      assert.ok(body.position.y > 16 && Math.abs(body.rotation.z) < 0.01)
      for (let i = 0; i < 600 && cat.returning; i++) tick()
      assert.ok(!cat.returning && cat.canCarry)
      assert.ok(root.position.equals(home.position))
      assert.ok(Math.abs(root.rotation.y - home.yaw) < 0.001)
      for (let i = 0; i < 22; i++) tick()
      if (cat.name === 'Loki') assert.ok(root.position.distanceTo(home.position) > 0.1)
      if (cat.name === 'Shadow') assert.ok(body.rotation.z > 2.9 && lids.scale.y < 0.01)
      if (cat.name === 'Snowball') assert.ok(body.rotation.x < -0.48)
      if (cat.name === 'Ninja') assert.ok(body.position.y < 10)
    }
  }
})

test('Loki cannot be picked up mid-jump or from a tree', () => {
  const loki = cats()[2]
  let perched = false
  for (let i = 1; i < 1800; i++) {
    loki.update(i / 60, 1 / 60)
    if (loki.root.position.y > 0.05) {
      assert.ok(!loki.canCarry && !loki.carry())
      perched ||= loki.root.position.y > 1
    } else if (perched && loki.canCarry) {
      assert.ok(loki.carry())
      return
    }
  }
  assert.fail('expected a visit to the tree and a safe landing')
})

test('a drop reserves its destination, tucks the legs, then plants all four paws and absorbs impact', () => {
  for (const surface of [0, 0.92]) {
    const pets = cats()
    const refs = pets.map(cat => cat.others)
    for (const [id, cat] of pets.entries()) {
      const { root, home } = cat
      const shadow = root.children.find(child => child.isMesh && !child.isSkinnedMesh)
      const goal = new THREE.Vector3(0.6, surface, 3.21)
      const [body] = bones(cat)
      const feet = [8, 11, 14, 17].map(i => bones(cat)[i])
      assert.ok(cat.carry())
      root.position.set(0, 1.18, 3.21)
      cat.update(0.5, 0.5)
      assert.ok(cat.lower(goal))
      for (const [j, list] of refs.entries()) {
        assert.equal(list, pets[j].others)
        assert.equal(list.includes(goal), id !== j)
        assert.equal(list.includes(root.position), id !== j)
      }
      cat.flight(0, 0, surface)
      cat.update(0.73, 0.23)
      assert.ok(!shadow.visible)
      for (const t of [0.4, 0.94, 1]) {
        const pitch = 0.26 * Math.sin(Math.PI * t)
        root.position.set(0.6 * t, surface + (1 - t) * 1.1, goal.z)
        root.rotation.set(pitch, 1.1, 0, 'YXZ')
        cat.flight(t, pitch, surface)
        if (t === 1) assert.ok(cat.release(createCatReturn([], []).route(id, root, home)))
        cat.update(0.73 + t * 0.5, 1 / 60)
        if (t < 0.5) {
          assert.ok(feet.every(foot => foot.position.y > 6))
          continue
        }
        assert.ok(feet.every(foot => foot.position.y === 2.24))
        assert.ok(shadow.visible && shadow.material.opacity > 0.7)
        assert.ok(Math.abs(shadow.getWorldPosition(new THREE.Vector3()).y - surface - 0.004) < 1e-6)
      }
      const height = body.position.y
      cat.update(1.3, 0.06)
      assert.ok(body.position.y < height - 1)
      assert.ok(feet.every(foot => foot.position.y === 2.24))
      assert.ok(refs.every((list, j) => !list.includes(goal) && list.includes(root.position) === (j !== id)))
    }
  }
})

test('the return jump exposes its target to other cats only until touchdown', () => {
  const [ninja, , loki] = cats()
  const others = loki.others
  assert.ok(ninja.carry() && ninja.lower())
  ninja.root.position.set(1.4, 0, 2.47)
  const route = createCatReturn([], []).route(0, ninja.root, ninja.home, ninja.others)
  assert.ok(ninja.release(route))
  let jumped = false
  for (let i = 1; ninja.returning && i <= 600; i++) {
    ninja.update(i / 60, 1 / 60)
    assert.ok(others.includes(ninja.root.position))
    assert.equal(others.includes(ninja.home.position), !!route.landing)
    jumped ||= !!route.landing
  }
  assert.ok(jumped && !ninja.returning)
  assert.equal(others.length, 3)
})

test('meow opens the jaw for the clip duration and retracts the tongue afterward', () => {
  const cat = cats()[0]
  const mouth = cat.root.getObjectByName('Mouth')
  const tongue = cat.root.getObjectByName('Tongue')
  cat.meow(0.8)
  cat.update(0.4, 0.4)
  assert.ok(mouth.scale.y > 0.95 && tongue.scale.y > 0.3)
  cat.update(0.8, 0.4)
  assert.ok(mouth.scale.y < 0.01 && tongue.scale.y < 0.01)
})
