import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { deskOverviewFov, deskFocusStep, deskLens } from '../src/deskCamera.js'
import { deskChair, seatedEyeOffset } from '../src/navigation.js'
import { hammocks } from '../src/hammocks.js'

test('the seated overview frames the lateral desk equipment and both cat hammocks', () => {
  for (const aspect of [1152/720, 16/9, 844/390, 390/844, 320/568]) {
    const camera = new PerspectiveCamera(deskOverviewFov(aspect, 77), aspect, .018, 48)
    const mobile = aspect < 1 || aspect > 2
    const y = mobile ? 1.114 + .115 : 1.295
    const z = deskChair.z - seatedEyeOffset
    camera.position.set(deskChair.x, y, z)
    camera.rotation.x = -Math.atan2(y - 1.114, z - .475) - (mobile ? 0 : .069)
    camera.updateMatrixWorld()
    const points = [
      new Vector3(-.625, 1.156, .638),
      new Vector3(.015, 1.114, .475),
      ...hammocks.map(({ x, y, z }) => new Vector3(x, y + .08, z)),
      new Vector3(.646, .4, .71),
    ]
    for (const point of points) {
      const projection = point.clone().project(camera)
      assert.ok(Math.abs(projection.x) < 1 && Math.abs(projection.y) < 1, `${aspect}: ${point.toArray()} projected to ${projection.toArray()}`)
    }
    assert.ok(camera.fov < 180)
  }
})

test('desk focus reaches both endpoints, reverses cleanly and honors reduced motion', () => {
  let amount = deskFocusStep(0, true, .16, false)
  assert.equal(amount, .5)
  assert.equal(deskLens(110, 50, amount), 80)
  amount = deskFocusStep(amount, false, .08, false)
  assert.equal(amount, .25)
  assert.equal(deskFocusStep(amount, false, .16, false), 0)
  assert.equal(deskFocusStep(amount, true, .32, false), 1)
  assert.equal(deskFocusStep(0, true, 0, true), 1)
  assert.equal(deskFocusStep(1, false, 0, true), 0)
  assert.equal(deskLens(110, 50, 0), 110)
  assert.equal(deskLens(110, 50, 1), 50)
})
