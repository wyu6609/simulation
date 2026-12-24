import { MathUtils } from 'three'
import { restSpots } from '../navigation.js'

const { lerp, smoothstep, clamp } = MathUtils
const { atan2, sin, cos } = Math

// The virtual player switches to its safe destination immediately. The eye
// and skeleton follow a separate, interruptible path to that destination.
export function startRest(camera, spot, entering, previous) {
  const start = previous?.progress ?? (entering ? 0 : 1)
  const bed = spot === restSpots.bed
  const duration = entering ? (bed ? 0.98 : 0.69) : (bed ? 0.77 : 0.52)
  return {
    spot, start, entering, elapsed: 0, progress: start,
    duration: duration * (entering ? 1 : Math.max(0.24, Math.sqrt(start))),
    origin: camera.position.clone(), pitch: camera.rotation.x, yaw: camera.rotation.y,
    turn: undefined,
    fromFov: camera.fov,
  }
}

export function advanceRest(motion, camera, player, targetFov, dt) {
  const { spot, origin, entering, start, duration } = motion
  const bed = spot === restSpots.bed
  motion.elapsed += dt
  const t = clamp(motion.elapsed / duration, 0, 1)
  // Turn before descending. Rise before stepping clear of the furniture.
  const turn = smoothstep(t, 0, entering ? 0.88 : 1)
  const travel = entering ? smoothstep(t, 0.06, 0.97) : smoothstep(t, 0.09, 1)
  const lower = entering ? smoothstep(t, 0.23, 1) : smoothstep(t, 0, 0.8)
  motion.progress = lerp(start, entering ? 1 : 0, lower)
  // A reclining head traces an arc about the hips and loses most of
  // its height near the end. Invert that same arc when rising midway.
  const height = !bed ? lower : entering ? lower * lower : lower * (2 - lower)
  // Unwrap relative to the last frame, so a small drag around the point
  // directly behind the player cannot reverse an in-progress turn.
  const oldTurn = motion.turn ?? 0
  const yaw = player.yaw - motion.yaw - oldTurn
  motion.turn = oldTurn + atan2(sin(yaw), cos(yaw))
  const dip = sin(Math.PI * lower) * (entering ? 1 : start)
  camera.position.set(
    lerp(origin.x, player.x, travel),
    lerp(origin.y, player.y, height),
    lerp(origin.z, player.z, travel),
  )
  camera.rotation.set(
    lerp(motion.pitch, player.pitch, lower) - dip * (bed ? 0.22 : 0.11),
    motion.yaw + motion.turn * turn,
    0, 'YXZ',
  )
  const fov = lerp(motion.fromFov, targetFov, lower)
  if (camera.fov !== fov) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
  return t === 1
}
