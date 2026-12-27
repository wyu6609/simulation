import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { deskOverviewFov, deskGazeFov, deskFocusStep, deskLens } from '../src/deskCamera.js'
import { deskChair, seatedEyeOffset } from '../src/navigation.js'
import { hammocks } from '../src/hammocks.js'

test('the portrait overview tightens the lens while retaining the landscape framing', () => {
  const previous = aspect => Math.max(77, 100, Math.min(150, 2 * Math.atan(Math.tan(125 * Math.PI / 360) / aspect) * 180 / Math.PI))
  for (const aspect of [1152/720, 16/9, 844/390, 1, .9, .8]) {
    assert.ok(Math.abs(deskOverviewFov(aspect, 77) - previous(aspect)) < 1e-8, `unchanged wide view at ${aspect}`)
  }
  assert.equal(deskOverviewFov(390/844, 77), 140)
  assert.equal(deskOverviewFov(440/956, 77), 140)
  assert.equal(deskOverviewFov(.47, 77), 140)
  assert.ok(Math.abs(deskOverviewFov(.51, 77) - 137.5) < 1e-8)
  assert.equal(deskOverviewFov(.55, 77), 135)
  assert.equal(deskOverviewFov(440/748, 77), 135)
  let last = 140
  for (let aspect = .47; aspect <= .55; aspect += .005) {
    const fov = deskOverviewFov(aspect, 77)
    assert.ok(fov <= last && fov >= 135)
    last = fov
  }
})

test('the seated overview frames the desk equipment and keeps both cat hammocks within reach of the portrait view', () => {
  for (const aspect of [1152/720, 16/9, 844/390, 390/844, 440/956, 440/748, 320/568]) {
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
      new Vector3(.646, .4, .71),
      new Vector3(hammocks[1].x, hammocks[1].y + .08, hammocks[1].z),
    ]
    for (const point of points) {
      const projection = point.clone().project(camera)
      assert.ok(Math.abs(projection.x) < 1 && Math.abs(projection.y) < 1, `${aspect}: ${point.toArray()} projected to ${projection.toArray()}`)
    }
    // The lower cat faces inward from its hammock. Allow the hammock's
    // center just beyond the right border on unusually tall phone viewports,
    // rather than widening to an exaggerated 150° lens to fit the whole bed.
    const lower = new Vector3(hammocks[0].x, hammocks[0].y + .08, hammocks[0].z).project(camera)
    const right = aspect <= .47 ? 1.04 : 1
    assert.ok(Math.abs(lower.x) < right && Math.abs(lower.y) < 1, `${aspect}: lower hammock projected to ${lower.toArray()}`)
    assert.ok(camera.fov <= 140)
  }
})

test('the seated portrait gaze eases to a natural room lens as the user turns away from the desk', () => {
  const aspect = 440 / 956
  const overview = deskOverviewFov(aspect, 77)
  assert.equal(deskGazeFov(overview, aspect, 0), overview)
  assert.equal(deskGazeFov(overview, aspect, .35), overview)
  const middle = deskGazeFov(overview, aspect, .9)
  const behind = deskGazeFov(overview, aspect, Math.PI)
  assert.ok(behind >= 80 && behind <= 90, `room lens: ${behind}°`)
  assert.ok(middle < overview && middle > behind, `the change eases through an intermediate lens: ${middle}°`)
  assert.equal(deskGazeFov(overview, aspect, 1.45), behind)
  assert.ok(Math.abs(deskGazeFov(overview, aspect, -.9) - middle) < 1e-8)
  assert.ok(Math.abs(deskGazeFov(overview, aspect, 2 * Math.PI - .9) - middle) < 1e-8)
  assert.equal(deskGazeFov(overview, aspect, -Math.PI), behind)
  assert.ok(Math.abs(deskGazeFov(overview, aspect, 2 * Math.PI) - overview) < 1e-8)
  for (const landscape of [1.6, 1152/720, 844/390]) {
    const wide = deskOverviewFov(landscape, 77)
    for (const gaze of [0, .9, 1.45, Math.PI]) {
      assert.equal(deskGazeFov(wide, landscape, gaze), wide)
    }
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
