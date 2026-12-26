import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { deskChair, deskSwivel, restSpots, seatedEyeOffset } from '../src/navigation.js'
import { createPlayerBody } from '../src/player/body.js'

test('desk legs stay planted through a swivel and reset after standing or reclining', t => {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(108, 390 / 844, .018, 48)
  const update = createPlayerBody(scene)
  const hip = scene.getObjectByName('Left thigh').parent
  const shoulder = scene.getObjectByName('Right upper sleeve').parent
  const legSolves = t.mock.method(hip.quaternion, 'slerp').mock
  const swings = t.mock.method(shoulder.rotation, 'set').mock
  function pose(time, yaw, overrides) {
    const angle = deskSwivel(yaw)
    const player = { x: deskChair.x - seatedEyeOffset * Math.sin(angle), z: deskChair.z - seatedEyeOffset * Math.cos(angle) }
    const state = { player, walking: false, gait: { steps: 0, pace: 0, stride: 0 }, ...overrides }
    camera.position.set(player.x, 1.229, player.z)
    camera.rotation.set(-.15, yaw, 0, 'YXZ')
    update(camera, state, time, 1 / 30)
    scene.updateMatrixWorld()
    return ['Left sock', 'Right sock', 'Left hand', 'Right hand', 'Right cuff'].map(name => scene.getObjectByName(name).matrixWorld.clone())
  }
  const initial = pose(0, 0)
  const breathing = pose(.5, 0)
  assert.deepEqual(initial.slice(0, 2), breathing.slice(0, 2))
  assert.notDeepEqual(initial[4], breathing[4])
  const swivel = pose(1, 1.23)
  assert.notDeepEqual(initial[0], swivel[0])
  assert.equal(legSolves.callCount(), 1)
  assert.equal(swings.callCount(), 0)
  pose(2, 0, { walking: true, transition: { rise: .6, t: .7 } })
  assert.equal(swings.callCount(), 1)
  assert.deepEqual(pose(1, 1.23), swivel)
  assert.equal(legSolves.callCount(), 3)
  pose(3, 0, { walking: true, resting: restSpots.bed })
  assert.deepEqual(pose(0, 0), initial)
  assert.equal(legSolves.callCount(), 4)
  pose(4, 0, { carry: { weight: .5, cat: { root: new T.Group() } } })
  assert.equal(swings.callCount(), 2)
  assert.deepEqual(pose(0, 0), initial)
})
