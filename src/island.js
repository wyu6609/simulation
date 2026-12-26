import { MathUtils } from 'three'

// Shared contact points in world metres for the kitchen scene. The bar faces +Z.
export const islandSeat = { x: -0.806, y: 0.809, z: 4.345, yaw: Math.PI / 2 }
export const laptop = { x: islandSeat.x, y: 0.9305, z: 4.876 }
export const islandCat = { x: -0.37, y: laptop.y, z: 4.998 }

// Both stools share the same splayed legs and foot ring. Interpolate the
// radius at the rail height so the tube actually meets all four legs.
export const stoolLeg = { lower: [0.173, 0.012, 0.165], upper: [0.108, 0.638, 0.108], radius: 0.017 }
const railY = 0.225
const t = (railY - stoolLeg.lower[1]) / (stoolLeg.upper[1] - stoolLeg.lower[1])
export const stoolFootrest = {
  y: railY,
  tube: 0.014,
  radius: Math.hypot(
    MathUtils.lerp(stoolLeg.lower[0], stoolLeg.upper[0], t),
    MathUtils.lerp(stoolLeg.lower[2], stoolLeg.upper[2], t),
  ),
}

// Both rigs sample absolute time so they stay in sync even when the typist
// has been out of view. Snowball can lag the keys without a per-frame history.
const { smoothstep } = MathUtils
const cycle = (time) => time % 13.8

export function islandGlance(time) {
  const t = cycle(time)
  return smoothstep(t, 7.36, 7.94) - smoothstep(t, 9.13, 9.76)
}

export function typingPause(time) {
  const t = cycle(time)
  return smoothstep(t, 7.01, 7.4) - smoothstep(t, 9.57, 10.08)
}

export function typingActivity(time, pause = typingPause(time)) {
  const t = cycle(time)
  const reading = smoothstep(t, 3.2, 3.48) - smoothstep(t, 4.35, 4.78)
  return 1 - pause - reading
}
