import { MathUtils } from 'three'

// Frame the portrait display, main monitor and both hammocks from the
// same seated eye. Preserve a broad horizontal view on tall phones,
// without letting very narrow windows approach a 180° vertical lens.
// Keep enough vertical room for the desktop and PC in landscape.
export function deskOverviewFov(aspect, previousFov) {
  const horizontal = MathUtils.degToRad(125)
  const vertical = MathUtils.radToDeg(2 * Math.atan(Math.tan(horizontal / 2) / aspect))
  return Math.max(previousFov, 100, Math.min(150, vertical))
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
