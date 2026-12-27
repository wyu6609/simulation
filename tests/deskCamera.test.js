import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { deskOverviewFov, deskOverviewYaw, deskOverviewPitch, deskGazeFov, deskFocusStep, deskLens } from '../src/deskCamera.js'
import { deskChair, seatedEyeOffset } from '../src/navigation.js'
import { hammocks } from '../src/hammocks.js'

const verticalFov = (horizontal, aspect) => 2 * Math.atan(Math.tan(horizontal * Math.PI / 360) / aspect) * 180 / Math.PI
const oldOverview = (aspect, previousFov = 77) => {
  const t = Math.min(1, Math.max(0, (aspect - .47) / .08))
  const cap = aspect < 1 ? 140 - 5 * t * t * (3 - 2 * t) : 150
  return Math.max(previousFov, 100, Math.min(cap, verticalFov(125, aspect)))
}

test('the touchscreen portrait overview prioritizes a bigger monitor and near cat without changing other views', () => {
  for (const aspect of [1152/720, 16/9, 844/390, 1, .9, .8, .55, .47, 390/844, 440/748]) {
    assert.ok(Math.abs(deskOverviewFov(aspect, 77, false) - oldOverview(aspect)) < 1e-8, `unchanged desktop at ${aspect}`)
    if (aspect >= .9) assert.ok(Math.abs(deskOverviewFov(aspect, 77, true) - oldOverview(aspect)) < 1e-8, `unchanged wide touchscreen at ${aspect}`)
  }
  for (const aspect of [390/844, 440/956, 440/748, 320/568]) {
    const fov = deskOverviewFov(aspect, 77, true)
    assert.ok(Math.abs(fov - verticalFov(91, aspect)) < 1e-8)
    assert.ok(fov < oldOverview(aspect))
  }
  assert.equal(deskOverviewFov(.47, 138, true), 138, 'never narrow past the pre-existing fit lens')
  // Fade the new composition out before the near-square/landscape range.
  const expected = (verticalFov(91, .775) + oldOverview(.775)) / 2
  assert.ok(Math.abs(deskOverviewFov(.775, 77, true) - expected) < 1e-8)
})

test('portrait desk aim favors the cat, relaxes on swivel and becomes centered for reading or phone use', () => {
  const aspect = 440 / 956, offset = 8 * Math.PI / 180
  assert.ok(Math.abs(deskOverviewYaw(aspect, true, 0, 0) + offset) < 1e-8)
  assert.equal(deskOverviewYaw(aspect, true, 0, 1), 0)
  assert.ok(Math.abs(deskOverviewYaw(aspect, true, 0, .5) + offset / 2) < 1e-8)
  assert.equal(deskOverviewYaw(aspect, true, 0, 0, 1), 0)
  assert.ok(Math.abs(deskOverviewYaw(aspect, true, 0, 0, .5) + offset / 2) < 1e-8)
  for (const yaw of [-Math.PI, -.7, .7, Math.PI]) assert.equal(deskOverviewYaw(aspect, true, yaw, 0), yaw)
  assert.ok(Math.abs(deskOverviewYaw(aspect, true, .45, 0) - (.45 - offset / 2)) < 1e-8)
  assert.ok(Math.abs(deskOverviewYaw(aspect, true, 2 * Math.PI, 0) - (2 * Math.PI - offset)) < 1e-8)
  for (const yaw of [0, .2, .45, Math.PI]) {
    assert.equal(deskOverviewYaw(aspect, false, yaw, 0), yaw)
    assert.equal(deskOverviewYaw(844/390, true, yaw, 0), yaw)
  }
  assert.ok(Math.abs(deskOverviewYaw(.775, true, 0, 0) + offset / 2) < 1e-8)
})

test('portrait desk pitch follows the composition and leaves direct looking and focus unchanged', () => {
  const aspect = 440 / 956, seatPitch = -.145, offset = 12 * Math.PI / 180
  const aim = (pitch = seatPitch, yaw = 0, focus = 0, phone = 0, a = aspect, touch = true) =>
    deskOverviewPitch(a, touch, pitch, seatPitch, yaw, focus, phone)
  assert.ok(Math.abs(aim() - (seatPitch + offset)) < 1e-8)
  assert.ok(Math.abs(aim(seatPitch, 0, .5) - (seatPitch + offset / 2)) < 1e-8)
  assert.equal(aim(seatPitch, 0, 1), seatPitch)
  assert.equal(aim(seatPitch, 0, 0, 1), seatPitch)
  assert.equal(aim(seatPitch, Math.PI), seatPitch)
  assert.ok(Math.abs(aim(seatPitch, .45) - (seatPitch + offset / 2)) < 1e-8)
  assert.ok(Math.abs(aim(seatPitch, 2 * Math.PI) - (seatPitch + offset)) < 1e-8)
  assert.ok(Math.abs(aim(seatPitch - .31) - (seatPitch - .31 + offset / 2)) < 1e-8)
  assert.equal(aim(seatPitch + .5), seatPitch + .5)
  assert.equal(aim(seatPitch - .5), seatPitch - .5)
  assert.ok(Math.abs(aim(seatPitch, 0, 0, 0, .555) - (seatPitch + 11 * Math.PI / 180)) < 1e-8)
  assert.ok(Math.abs(aim(seatPitch, 0, 0, 0, .59) - (seatPitch + 10 * Math.PI / 180)) < 1e-8)
  assert.equal(aim(seatPitch, 0, 0, 0, aspect, false), seatPitch)
  assert.equal(aim(seatPitch, 0, 0, 0, 844/390), seatPitch)
})

test('the seated overview fits the curved monitor and near cat face on portrait and retains the full landscape desk', () => {
  for (const aspect of [1152/720, 16/9, 844/390, 390/844, 440/956, .5192, 440/748, 320/568]) {
    const mobile = aspect < 1 || aspect > 2, portrait = mobile && aspect < 1
    const camera = new PerspectiveCamera(deskOverviewFov(aspect, 77, mobile), aspect, .018, 48)
    const y = mobile ? 1.114 + .115 : 1.295
    const z = deskChair.z - seatedEyeOffset
    camera.position.set(deskChair.x, y, z)
    const pitch = -Math.atan2(y - 1.114, z - .475) - (mobile ? 0 : .069)
    camera.rotation.set(deskOverviewPitch(aspect, mobile, pitch, pitch, 0, 0), deskOverviewYaw(aspect, mobile, 0, 0), 0, 'YXZ')
    camera.updateMatrixWorld()
    const inside = point => {
      const projection = point.clone().project(camera)
      assert.ok(Math.abs(projection.x) < 1 && Math.abs(projection.y) < 1, `${aspect}: ${point.toArray()} projected to ${projection.toArray()}`)
      return { x: (1 + projection.x) / 2, y: (1 - projection.y) / 2 }
    }
    // Actual glass dimensions/1.8 m curvature from desk.js, including
    // all 48 curved segments; the closer side panel is intentionally peripheral.
    const top = [], bottom = []
    for (let i = 0; i <= 48; i++) {
      const angle = (.898 * i / 48 - .449) / 1.8
      const x = .015 + 1.798 * Math.sin(angle)
      const z = .473 + 1.8 - 1.798 * Math.cos(angle)
      top.push(inside(new Vector3(x, 1.114 + .187, z)))
      bottom.push(inside(new Vector3(x, 1.114 - .187, z)))
    }
    if (portrait) {
      const points = [...top, ...bottom]
      const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x))
      const minY = Math.min(...points.map(p => p.y)), maxY = Math.max(...points.map(p => p.y))
      const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2
      assert.ok(maxX - minX > .62 && maxX - minX < .66, 'main monitor fills almost two-thirds of portrait width')
      assert.ok(Math.abs(centerX - .4) < .02 && Math.abs(centerY - .56) < .02, 'composition centers the desk slightly lower and left')
      // The screen's curve means its bounding box alone cannot establish an
      // unobstructed center tap. Interpolate the actual projected top edge.
      const right = top.findIndex(p => p.x >= .5)
      assert.ok(right > 0)
      const a = top[right - 1], b = top[right]
      const topAtCenter = a.y + (b.y - a.y) * (.5 - a.x) / (b.x - a.x)
      assert.ok(topAtCenter < .496, 'the center tap lands inside the glass, not above its curved top edge')
      // Ninja's resting face is in front of the hammock center: local head
      // position is roughly (0,14.6,14.35) cm, and the rig faces inward.
      const near = hammocks[0]
      const face = new Vector3(near.x + Math.sin(near.yaw) * .1435, near.y + .146, near.z + Math.cos(near.yaw) * .1435)
      inside(face)
      // Eye centers approximate the skull looking at the player, using
      // inward-rotated forehead and iris positions. Fur may crop, but
      // both eyes and the center of the face remain on screen.
      for (const x of [-.03, .03]) inside(face.clone().add(new Vector3(x, .002, .058)
        .applyAxisAngle(new Vector3(0, 1, 0), near.yaw + .55)))
    } else {
      for (const point of [new Vector3(-.625, 1.156, .638), new Vector3(.646, .4, .71), ...hammocks.map(cat => new Vector3(cat.x, cat.y + .08, cat.z))]) inside(point)
    }
  }
})

test('the seated portrait gaze eases to a natural room lens as the user turns away from the desk', () => {
  const aspect = 440 / 956
  const overview = deskOverviewFov(aspect, 77, true)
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
