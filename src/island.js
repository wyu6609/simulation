import { MathUtils } from 'three'

// Shared contact points in world metres for the kitchen scene. The bar faces +Z.
export const islandSeat = { x: -0.806, y: 0.809, z: 4.345, yaw: Math.PI / 2 }
export const laptop = { x: islandSeat.x, y: 0.9305, z: 4.876 }
export const islandCat = { x: -0.37, y: laptop.y, z: 4.998 }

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
