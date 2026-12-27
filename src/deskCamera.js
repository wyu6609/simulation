import { MathUtils } from 'three'

// Frame the portrait display, main monitor and both hammocks from the
// same seated eye. Portrait windows trade some peripheral coverage for
// natural perspective: 135° on ordinary phone viewports, easing toward
// 140° only on particularly tall fullscreen displays. Desktop and
// landscape keep the existing horizontal overview.
export function deskOverviewFov(aspect, previousFov) {
  const horizontal = MathUtils.degToRad(125)
  const vertical = MathUtils.radToDeg(2 * Math.atan(Math.tan(horizontal / 2) / aspect))
  const cap = aspect < 1
    ? MathUtils.lerp(140, 135, MathUtils.smoothstep(aspect, .47, .55))
    : 150
  return Math.max(previousFov, 100, Math.min(cap, vertical))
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
