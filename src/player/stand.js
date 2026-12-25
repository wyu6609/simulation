import { MathUtils } from 'three'

const { lerp, smoothstep } = MathUtils
const { atan2, sin, cos } = Math

// Capture the rendered eye and chair swivel, including when looking to the side.
export function startStand(camera, cushion) {
  return {
    origin: camera.position.clone(), yaw: camera.rotation.y, pitch: camera.rotation.x,
    fov: camera.fov, swivel: cushion.rotation.y,
    t: 0, turn: 0, rise: 0, release: 0, lean: 0,
  }
}

export function advanceStand(motion, camera, cushion, player, targetFov, dt) {
  const { origin, yaw, pitch, fov, swivel } = motion
  motion.t = Math.min(1, motion.t + dt / 0.8)
  const { t } = motion
  // Draw both hands in, tip forward to take the weight off the seat,
  // then straighten the legs before stepping around the chair back.
  motion.release = smoothstep(t, 0, 0.26)
  motion.rise = smoothstep(t, 0.16, 0.68)
  motion.lean = motion.release * (1 - motion.rise)
  const { rise, lean } = motion
  const lateral = smoothstep(t, 0.23, 0.93)
  const retreat = smoothstep(t, 0.39, 1)
  const turn = smoothstep(t, 0.14, 1)
  // A drag can cross the angle wrap mid-turn. Follow the continuous
  // heading instead of suddenly taking the long way around.
  const delta = player.yaw - yaw - motion.turn
  motion.turn += atan2(sin(delta), cos(delta))
  cushion.rotation.y = swivel * (1 - smoothstep(t, 0.25, 0.88))
  camera.position.set(
    lerp(origin.x, player.x, lateral) - sin(swivel) * lean * 0.044,
    lerp(origin.y, player.y, rise) - lean * 0.029,
    lerp(origin.z, player.z, retreat) - cos(swivel) * lean * 0.044,
  )
  camera.rotation.set(
    Math.max(-1.42, lerp(pitch, player.pitch, turn) - 0.087 * lean),
    yaw + motion.turn * turn,
    0, 'YXZ',
  )
  camera.fov = lerp(fov, targetFov, smoothstep(t, 0, 0.87))
  camera.updateProjectionMatrix()
  return t === 1
}
