import * as T from 'three'
import { makeWalker } from './walker.js'
import { restSpots, stepLength } from '../navigation.js'

const { sin, cos, PI, hypot } = Math
const { clamp, lerp, smoothstep } = T.MathUtils
const down = new T.Vector3(0, -1, 0)
const sole = 0.083

// Pearl Garage's walker faces local -X. Convert to the camera's -Z
// convention only at the hips, keeping every joint in the original frame.
export function createPlayerBody(scene) {
  const { root, spine, look, left, right } = makeWalker()
  const limbs = [left, right]
  scene.add(root)
  const end = new T.Vector3()
  const joint = new T.Vector3()
  const direction = new T.Vector3()
  const axis = new T.Vector3()
  const first = new T.Quaternion()
  const second = new T.Quaternion()
  const orientation = new T.Quaternion()
  const inverse = new T.Quaternion()
  const angles = new T.Euler(0, 0, 0, 'YZX')
  const pose = new T.Quaternion()
  const previous = new T.Vector2()
  let speed = 0
  let forward = 0
  let sideways = 0
  let wasWalking = false

  // Orient adjacent segments in their common parent frame. The hand and
  // shoe keep their own orientation as the elbow and knee bend.
  function articulate(a, b, c, weight = 1) {
    first.setFromUnitVectors(down, joint.normalize())
    second.setFromUnitVectors(down, direction.normalize())
    a.quaternion.slerp(first, weight)
    b.quaternion.slerp(first.invert().multiply(second), weight)
    c.quaternion.slerp(second.invert().multiply(orientation), weight)
  }

  function leg(limb, side, stride, lift, tilt, standing, height, resting) {
    const { hip, knee, ankle } = limb
    const rest = 1 - speed
    const stool = resting === restSpots.stool
    const floor = stool ? 0.23 : resting === restSpots.toilet ? 0.014 : 0
    end.set(
      lerp((stool ? -0.31 : -0.52) + side * 0.038, -0.06 * rest - forward * stride, standing),
      sole + lift + floor - height,
      lerp(side * 0.178, side * 0.137 - 0.32 * sideways * stride, standing),
    )
    const thigh = -knee.position.y
    const calf = -ankle.position.y
    direction.subVectors(end, hip.position)
    const length = clamp(direction.length(), 0.02, thigh + calf - 0.00001)
    direction.normalize()
    const along = (thigh * thigh - calf * calf + length * length) / (2 * length)
    // Project the forward bend direction onto the knee's swivel plane.
    joint.set(-1, 0, side * 0.1)
    joint.addScaledVector(direction, -joint.dot(direction)).normalize()
    joint.multiplyScalar(Math.sqrt(Math.max(0, thigh * thigh - along * along)))
    joint.addScaledVector(direction, along)
    direction.multiplyScalar(length).sub(joint)
    orientation.setFromEuler(angles.set(0, side * 0.105, tilt))
    articulate(hip, knee, ankle)
  }

  function arm(limb, side, stride, standing, reach, time) {
    const { shoulder, elbow, wrist, upper, lower, hand } = limb
    // Relaxed hands swing opposite the legs while the elbows stay bent.
    shoulder.rotation.set(
      -side * (0.084 + 0.074 * speed) - 0.2 * sideways * stride,
      0,
      -0.04 + forward * stride * 1.35 + 0.012 * sin(time * 1.63),
    )
    elbow.rotation.set(0.095 * side * (1 - speed), 0, -0.39 - 0.1 * speed + 0.24 * forward * stride)
    wrist.rotation.set(0, side * 1.23, -0.04 - 0.16 * forward * stride)
    const keys = side === 1
    hand.morphTargetInfluences[1] = keys ? 0 : reach
    if (standing === 1) {
      elbow.position.y = -0.315
      wrist.position.y = -0.265
      upper.scale.y = lower.scale.y = 1
      hand.morphTargetInfluences[0] = 0.61
      return
    }
    const idle = 1 - standing
    // Keep the keyboard and mouse contacts in world space even as the
    // camera moves to fit the ultrawide monitor on different devices.
    if (keys) end.set(-0.145, 0.844, 0.973)
    else end.set(0.271, 0.841, 0.931)
    end.sub(root.position).applyQuaternion(inverse)
    // Lift clear of the keycaps and desk edge before resting on the lap.
    const arc = 4 * reach * (1 - reach)
    end.lerp(axis.set(-0.246, 0.131, side * 0.137), 1 - reach)
    end.y += 0.11 * arc
    orientation.setFromEuler(angles.set(0, lerp(-0.24 * side, keys ? 0.08 : -0.145, reach), -PI / 2))
    orientation.premultiply(pose)
    end.applyQuaternion(pose)
    // Project the elbow between the fixed wrist and shoulder. The sleeve
    // lengths absorb the extra perspective distance of a portrait camera.
    joint.set(
      lerp(shoulder.position.x, end.x, 0.44),
      lerp(0.17, 0.24, reach) + 0.05 * arc,
      side * (keys ? 0.226 : 0.288),
    )
    direction.subVectors(end, joint)
    joint.sub(shoulder.position)
    elbow.position.y = -lerp(0.315, joint.length(), idle)
    wrist.position.y = -lerp(0.265, direction.length(), idle)
    upper.scale.y = -elbow.position.y / 0.315
    lower.scale.y = -wrist.position.y / 0.265
    hand.morphTargetInfluences[0] = lerp(0.61, keys ? 0.255 : 0, reach)
    articulate(shoulder, elbow, wrist, idle)
  }

  // Rotate the skeleton onto its back. Local +Y now runs along the
  // mattress toward the pillow, and the chest faces the ceiling.
  function recline(camera, time) {
    root.rotation.set(0, 0, -PI / 2)
    root.position.set(5.74, 0.812, restSpots.bed.view.z)
    spine.rotation.set(0, 0, 0.13 + 0.004 * sin(time * 1.45))
    look(camera.rotation.x - PI / 2, time)
    for (const limb of limbs) {
      const { hip, knee, ankle, shoulder, elbow, wrist, upper, lower, hand } = limb
      const side = limb === left ? 1 : -1
      const bend = side === 1 ? 0.13 : 0.072
      hip.rotation.set(-side * 0.076, 0, -bend)
      knee.rotation.set(0, 0, 2 * bend + 0.115)
      ankle.rotation.set(0, side * 0.31, 0.16)
      // Rest the elbows on the duvet and turn the palms toward the lap.
      joint.set(0.115, 0.213, side * 0.236)
      end.set(-0.14, 0.087, side * 0.106)
      direction.subVectors(end, joint)
      joint.sub(shoulder.position)
      elbow.position.y = -joint.length()
      wrist.position.y = -direction.length()
      upper.scale.y = -elbow.position.y / 0.315
      lower.scale.y = -wrist.position.y / 0.265
      orientation.setFromEuler(angles.set(side * 0.31, 0, 0.06))
      articulate(shoulder, elbow, wrist)
      hand.morphTargetInfluences[0] = 0.26
      hand.morphTargetInfluences[1] = 0
    }
  }

  return function update(camera, state, time, dt) {
    const { player, walking, distance, transition, resting } = state
    const standing = !walking || resting ? 0 : transition ? smoothstep(transition.t, 0, 0.49) : 1
    const yaw = camera.rotation.y
    const turn = Math.atan2(sin(yaw), cos(yaw))
    const swivel = smoothstep(Math.abs(turn), 0.38, 1.34)
    const facing = resting?.facing ?? turn * lerp(swivel, 1, standing)
    const reach = resting ? 0 : (1 - swivel) * (1 - smoothstep(standing, 0, 0.3))
    const release = smoothstep(standing, 0.1, 1)
    const free = walking && !transition && !resting
    const dx = player.x - previous.x
    const dz = player.z - previous.y
    const travel = free && wasWalking ? hypot(dx, dz) : 0
    previous.set(player.x, player.z)
    wasWalking = free
    const ease = 1 - Math.exp(-dt * 17)
    if (travel > 0.00001) {
      const f = -(dx * sin(yaw) + dz * cos(yaw)) / travel
      const s = (dx * cos(yaw) - dz * sin(yaw)) / travel
      forward = lerp(forward, f, speed < 0.05 ? 1 : ease)
      sideways = lerp(sideways, s, speed < 0.05 ? 1 : ease)
    }
    speed = free ? lerp(speed, clamp(travel / Math.max(dt * 1.8, 0.001), 0, 1), ease) : 0
    if (speed < 0.001) speed = 0
    const inBed = resting === restSpots.bed
    if (left.sock.visible !== inBed) {
      for (const limb of limbs) {
        limb.shoe.visible = !inBed
        limb.sock.visible = inBed
      }
    }
    if (inBed) return recline(camera, time)

    const phase = (distance / (2 * stepLength)) % 1
    const height = lerp(resting?.height ?? 0.599, 0.902 - speed * (0.014 + 0.014 * cos(4 * PI * phase)), standing)
    const offset = lerp(0.195, 0.204, standing)
    root.position.set(camera.position.x + offset * sin(facing), height, camera.position.z + offset * cos(facing))
    root.rotation.set(0, facing - PI / 2, 0)
    inverse.copy(root.quaternion).invert()
    spine.rotation.set(
      0.012 * speed * sin(2 * PI * phase),
      -0.065 * speed * cos(2 * PI * phase),
      lerp(0.085, 0.035, standing) + 0.004 * sin(time * 1.65),
    )
    if (walking) look(camera.rotation.x, time)
    pose.copy(spine.quaternion).invert()
    for (const limb of limbs) {
      const side = limb === left ? 1 : -1
      const step = (phase + (side === 1 ? 0 : 0.5)) % 1
      const swing = Math.max(0, 2 * step - 1)
      // During stance the shoe travels back exactly as far as the camera
      // travels forward. Swing it clear of the floor on the return.
      const stride = speed * stepLength * (step < 0.5 ? 0.5 - 2 * step : smoothstep(swing, 0, 1) - 0.5)
      const lift = 0.086 * speed * sin(PI * swing)
      const tilt = 0.16 * speed * sin(2 * PI * swing)
      leg(limb, side, stride, lift, tilt, standing, height, resting)
      arm(limb, side, stride, release, reach, time)
    }
  }
}
