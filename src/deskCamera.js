import { MathUtils } from 'three'

// Only a tall touch viewport needs the desk reframed. Mixed-aspect
// tablets ease back into the previous composition near square, while
// desktop (even a narrow browser window) and landscape remain identical.
function portraitWeight(aspect, touch) {
  return touch && aspect < 1 ? 1 - MathUtils.smoothstep(aspect, .65, .90) : 0
}

export function deskOverviewFov(aspect, previousFov, touch = false) {
  const verticalFor = horizontal => MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(horizontal) / 2) / aspect))
  const cap = aspect < 1
    ? MathUtils.lerp(140, 135, MathUtils.smoothstep(aspect, .47, .55))
    : 150
  const previous = Math.min(cap, verticalFor(125))
  // Fit the main curved monitor and the inward-facing cat instead of
  // stretching the entire desk, letting the left monitor crop naturally.
  const portrait = Math.min(previous, verticalFor(91))
  return Math.max(previousFov, 100, MathUtils.lerp(previous, portrait, portraitWeight(aspect, touch)))
}

// Fade the portrait composition on a deliberate look away or when raising
// the phone or opening the portfolio. Other camera modes keep their aim.
function overviewAmount(aspect, touch, yaw, focus, phoneAmount) {
  const weight = portraitWeight(aspect, touch)
  if (!weight) return 0
  const angle = Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw)))
  return weight * (1 - MathUtils.smoothstep(angle, .2, .7)) *
    (1 - MathUtils.smoothstep(focus, 0, 1)) * (1 - MathUtils.smoothstep(phoneAmount, 0, 1))
}

// Keep the curved glass slightly left of center and the cat at the right.
// This changes only the camera aim, never the chair or player's pose.
export function deskOverviewYaw(aspect, touch, yaw, focus, phoneAmount = 0) {
  return yaw - MathUtils.degToRad(8) * overviewAmount(aspect, touch, yaw, focus, phoneAmount)
}

// Raise the resting gaze so the keyboard fills the bottom of the frame,
// instead of the knees and floor. Taper the tilt in shorter browser views
// to keep the monitor tappable and the keyboard clear of the bottom HUD.
export function deskOverviewPitch(aspect, touch, pitch, seatPitch, yaw, focus, phoneAmount = 0) {
  const amount = overviewAmount(aspect, touch, yaw, focus, phoneAmount)
  if (!amount) return pitch
  const tilt = MathUtils.lerp(12, 10, MathUtils.smoothstep(aspect, .52, .59))
  return pitch + MathUtils.degToRad(tilt) * amount * (1 - MathUtils.smoothstep(Math.abs(pitch - seatPitch), .12, .5))
}

// The wide portrait lens is only useful while looking at the desk. Ease
// into a regular room perspective as the visitor swivels away from it.
// Keep the seated position, input sensitivity and locked monitor lens.
export function deskGazeFov(overview, aspect, yaw) {
  if (aspect >= 1) return overview
  const angle = Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw)))
  const narrow = MathUtils.clamp((1.65 - aspect) / 1.2, 0, 1)
  const room = MathUtils.lerp(77, 85, narrow)
  return MathUtils.lerp(overview, room, MathUtils.smoothstep(angle, .35, 1.45))
}

export function deskFocusStep(amount, reading, dt, reducedMotion) {
  const target = Number(reading)
  if (reducedMotion) return target
  const step = Math.max(0, dt) / 0.32
  return target > amount ? Math.min(target, amount + step) : Math.max(target, amount - step)
}

export function deskLens(overview, focus, amount) {
  return MathUtils.lerp(overview, focus, MathUtils.smoothstep(amount, 0, 1))
}
