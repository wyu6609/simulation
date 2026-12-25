import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { deskChair, deskSwivel, seatedEyeOffset } from '../src/navigation.js'
import { createPlayerBody } from '../src/player/body.js'
import { startStand, advanceStand } from '../src/player/stand.js'

function setup(yaw) {
  const camera = new THREE.PerspectiveCamera(yaw ? 51 : 77)
  const cushion = new THREE.Group()
  const swivel = cushion.rotation.y = deskSwivel(yaw)
  camera.position.set(deskChair.x - Math.sin(swivel) * seatedEyeOffset, 1.295,
    deskChair.z - Math.cos(swivel) * seatedEyeOffset)
  camera.rotation.set(-0.3, yaw, 0, 'YXZ')
  const player = { x: 0.76, y: 1.62, z: 2.02, yaw: 2.12, pitch: -0.26 }
  const motion = startStand(camera, cushion)
  const advance = (dt) => advanceStand(motion, camera, cushion, player, 69, dt)
  return { camera, cushion, motion, player, advance }
}

test('stand starts at the rendered eye and finishes at the walking pose at any frame rate', () => {
  for (const yaw of [0, 0.735, -1.34, Math.PI]) {
    for (const hz of [15, 60, 120]) {
      const { camera, cushion, motion, player, advance } = setup(yaw)
      assert.equal(advance(0), false)
      assert.ok(camera.position.equals(motion.origin))
      assert.equal(camera.fov, motion.fov)
      assert.equal(camera.rotation.y, yaw)
      assert.equal(cushion.rotation.y, motion.swivel)
      let frames = 1
      while (!advance(1 / hz)) {
        assert.ok(++frames <= hz)
        assert.ok(camera.position.z > 1.18)
        assert.ok(camera.position.y >= motion.origin.y - 0.03)
        assert.ok(camera.position.y <= player.y)
      }
      assert.ok(Math.abs(frames / hz - 0.8) <= 1 / hz + 1e-6)
      assert.ok(camera.position.distanceTo(player) < 1e-6)
      assert.ok(Math.cos(camera.rotation.y - player.yaw) > 0.99999)
      assert.equal(camera.rotation.x, player.pitch)
      assert.equal(camera.fov, 69)
      assert.equal(Math.abs(cushion.rotation.y), 0)
    }
  }
})

test('standing clears the keyboard before rising and keeps the arms at their normal lengths', () => {
  const { camera, motion, player, advance } = setup(0)
  const scene = new THREE.Scene()
  const update = createPlayerBody(scene)
  const state = { walking: true, player, transition: motion, gait: { steps: 0, pace: 0, stride: 0 } }
  const mesh = (name) => scene.getObjectByName(name)
  const position = (name) => mesh(name).getWorldPosition(new THREE.Vector3())
  for (let i = 0; i <= 48; i++) {
    advance(i ? 1 / 60 : 0)
    update(camera, state, i / 60, 1 / 60)
    if (i === 12) {
      assert.ok(camera.position.y < motion.origin.y)
      assert.ok(position('Left hand').z > 1.1 && position('Right hand').z > 1.1)
    }
    for (const side of ['Left', 'Right']) {
      assert.equal(mesh(side + ' upper sleeve').scale.y, 1)
      assert.equal(mesh(side + ' cuff').scale.y, 1)
    }
    const planted = Math.min(position('Left Air Max').y, position('Right Air Max').y)
    assert.ok(Math.abs(planted) < 0.003)
  }
  assert.ok(position('Player').y > 0.89)
})

test('a look input crossing the angle wrap during a stand never reverses the turn', () => {
  const { camera, player, advance } = setup(0)
  player.yaw = Math.PI - 0.05
  advance(0.4)
  const yaw = camera.rotation.y
  player.yaw = -Math.PI + 0.05
  advance(0.01)
  const delta = camera.rotation.y - yaw
  assert.ok(delta > 0 && delta < 0.2)
})
