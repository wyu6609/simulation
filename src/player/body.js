import * as T from 'three'
import { ankleHeight, makeWalker } from './walker.js'
import { createSmartphone } from './smartphone.js'
import { deskSwivel, restSpots, seatedEyeOffset, stepLength } from '../navigation.js'

const { sin, cos, PI, hypot } = Math
const { clamp, lerp, smoothstep } = T.MathUtils
const down = new T.Vector3(0, -1, 0)

// Pearl Garage's walker faces local -X. Convert to the camera's -Z
// convention only at the hips, keeping every joint in the original frame.
export function createPlayerBody(scene, prepared) {
  const { root, spine, look, prepareHead, left, right, setFootwear } = makeWalker(prepared)
  const limbs = [left, right]
  scene.add(root)
  const phone = createSmartphone()
  root.add(phone.group)
  // The local hand axes match the palm's existing grip morph. The wrist
  // approaches from the right and the fingers curl behind the glass.
  const grip = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(
    new T.Vector3(0,0,1), new T.Vector3(.45,-.893,0).normalize(), new T.Vector3(.893,.45,0).normalize()))
  const phoneTilt = new T.Quaternion()
  const phoneAngles = new T.Euler(0,0,0,'YXZ')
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
  let deskLegs = false

  // Orient adjacent segments in their common parent frame. The hand and
  // foot keep their own orientation as the elbow and knee bend.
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
    const floor = (1 - standing) * (stool ? 0.23 : resting === restSpots.toilet ? 0.014 : 0)
    // Widen the stance for a shuffle. Limit inward travel so the feet
    // never cross when moving sideways or reversing a diagonal.
    const spread = 0.137 + 0.057 * Math.abs(sideways) * speed
    const lateral = clamp(sideways * stride, 0.081 - spread, spread - 0.081)
    end.set(
      lerp((stool ? -0.31 : -0.52) + side * 0.038, -0.06 * rest - forward * stride, standing),
      ankleHeight + lift + floor - height,
      lerp(side * 0.178, side * spread - lateral, standing),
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

  function arm(limb, side, phase, standing, reach, time, carry) {
    const { shoulder, elbow, wrist, upper, lower, hand } = limb
    // At full seated reach the arm solver replaces all three rotations.
    // Transitions and pickups still blend from the walking swing.
    if (standing || carry?.weight) {
      const stride = 0.25 * speed * cos(phase)
      const follow = forward * speed * cos(phase - 0.34)
      shoulder.rotation.set(
        -side * (0.084 + 0.045 * speed) - 0.22 * sideways * stride,
        0,
        -0.04 + forward * stride * 1.35 + 0.012 * sin(time * 1.63),
      )
      elbow.rotation.set(0.095 * side * (1 - speed), 0, -0.39 - 0.1 * speed + 0.096 * follow)
      wrist.rotation.set(0, side * 1.23, -0.04 - 0.05 * forward * speed * cos(phase - 0.59))
    }
    const keys = side === 1
    hand.morphTargetInfluences[1] = keys ? 0 : reach
    if (carry?.weight) {
      // Support the shoulders and hips from underneath, palms facing up.
      // Resolve the two contact points relative to the walking spine.
      const weight = carry.weight
      const cat = carry.cat.root
      end.set(0.091, 0.033, side * 0.163).applyQuaternion(cat.quaternion)
        .add(cat.position).sub(root.position).applyQuaternion(inverse).applyQuaternion(pose)
      end.y = Math.max(0.017, end.y)
      joint.set(0.41 * end.x, Math.max(0.1, end.y - 0.11), side * 0.285)
      direction.subVectors(end, joint)
      joint.sub(shoulder.position)
      elbow.position.y = -lerp(0.315, joint.length(), weight)
      wrist.position.y = -lerp(0.265, direction.length(), weight)
      upper.scale.y = -elbow.position.y / 0.315
      lower.scale.y = -wrist.position.y / 0.265
      hand.morphTargetInfluences[0] = lerp(0.61, 0.48, weight)
      orientation.setFromEuler(angles.set(0, PI - side * 0.31, PI / 2, 'YZX')).premultiply(pose)
      articulate(shoulder, elbow, wrist, weight)
      return
    }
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
    // Bend the elbow down and out to reach the mouse, keyboard or lap
    // with the same two bone lengths as the walking pose.
    const upperLength = 0.315, lowerLength = 0.265
    elbow.position.y = -upperLength
    wrist.position.y = -lowerLength
    upper.scale.y = lower.scale.y = 1
    direction.subVectors(end, shoulder.position)
    const length = clamp(direction.length(), upperLength - lowerLength + 1e-5, upperLength + lowerLength - 1e-5)
    direction.normalize()
    const along = (upperLength ** 2 - lowerLength ** 2 + length ** 2) / (2 * length)
    joint.set(0, -1, side * 0.49)
    joint.addScaledVector(direction, -joint.dot(direction)).normalize()
    joint.multiplyScalar(Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2)))
    joint.addScaledVector(direction, along)
    direction.multiplyScalar(length).sub(joint)
    hand.morphTargetInfluences[0] = lerp(0.61, keys ? 0.255 : 0, reach)
    articulate(shoulder, elbow, wrist, idle)
  }

  // Reuse the right arm's existing two-bone solver and palm mesh. The
  // phone is fixed to the hand target in the camera-facing hold.
  function holdPhone(camera, amount) {
    const { shoulder, elbow, wrist, upper, lower, hand } = right
    const weight = smoothstep(amount,0,1)
    const p = phone.group
    p.position.set(lerp(.23,0,weight),lerp(-.51,-.003,weight),lerp(-.22,-.27,weight))
      .applyQuaternion(camera.quaternion).add(camera.position).sub(root.position).applyQuaternion(inverse)
    phoneTilt.setFromEuler(phoneAngles.set(lerp(.27,0,weight),0,lerp(-.26,0,weight)))
    p.quaternion.copy(inverse).multiply(camera.quaternion).multiply(phoneTilt)
    end.set(.047,-.098,-.039).applyQuaternion(p.quaternion).add(p.position).applyQuaternion(pose)
    orientation.copy(p.quaternion).multiply(grip).premultiply(pose)
    elbow.position.y = -.315
    wrist.position.y = -.265
    upper.scale.y = lower.scale.y = 1
    direction.subVectors(end,shoulder.position)
    const length = clamp(direction.length(),.05001,.57999)
    direction.normalize()
    const along = (.315**2 - .265**2 + length**2) / (2*length)
    joint.set(0,-1,-.52)
    joint.addScaledVector(direction,-joint.dot(direction)).normalize()
    joint.multiplyScalar(Math.sqrt(Math.max(0,.315**2-along**2))).addScaledVector(direction,along)
    direction.multiplyScalar(length).sub(joint)
    hand.morphTargetInfluences[0] = .76
    hand.morphTargetInfluences[1] = 0
    articulate(shoulder,elbow,wrist)
  }

  // Rotate the skeleton onto its back. Local +Y now runs along the
  // mattress toward the pillow, and the chest faces the ceiling.
  function recline(camera, time, facing, amount) {
    const angle = amount * PI / 2
    // The eye moves over the hips as the spine rolls back. Keep the
    // pelvis clear of the duvet while the head lowers toward the pillow.
    const offset = 0.204 * cos(angle) - 0.665 * sin(angle) + 0.102 * sin(2 * angle)
    root.rotation.set(0, facing - PI / 2, -angle, 'YXZ')
    root.position.set(camera.position.x + offset * sin(facing),
      lerp(0.902, 0.816, amount), camera.position.z + offset * cos(facing))
    spine.rotation.set(0, 0, lerp(0.035, 0.13, amount) + 0.004 * sin(time * 1.45))
    look(camera.rotation.x - angle, time)
    for (const limb of limbs) {
      const { hip, knee, ankle, shoulder, elbow, wrist, upper, lower, hand } = limb
      const side = limb === left ? 1 : -1
      // Bring each knee up first, then extend both legs as the back settles.
      const lift = smoothstep(amount, 0, side > 0 ? 0.46 : 0.54)
      const bend = lerp(0.195, side === 1 ? 0.13 : 0.072, amount) + 0.49 * sin(2 * angle)
      hip.rotation.set(-side * lerp(0.056, 0.076, amount), 0, angle - PI / 2 * lift - bend)
      knee.rotation.set(0, 0, 2 * bend + 0.115 * amount)
      ankle.rotation.set(0, side * lerp(0.105, 0.31, amount), lerp(-bend, 0.16, amount))
      // Rest the elbows on the duvet and turn the palms toward the lap.
      const fold = smoothstep(amount, 0, 0.93)
      joint.set(lerp(-0.012, 0.115, fold), lerp(0.19, 0.213, fold), side * (0.22 + 0.016 * fold))
      end.set(lerp(-0.126, -0.14, fold) - 0.12 * sin(PI * fold),
        lerp(-0.046, 0.087, fold), side * lerp(0.245, 0.106, fold))
      direction.subVectors(end, joint)
      joint.sub(shoulder.position)
      elbow.position.y = -joint.length()
      wrist.position.y = -direction.length()
      upper.scale.y = -elbow.position.y / 0.315
      lower.scale.y = -wrist.position.y / 0.265
      orientation.setFromEuler(angles.set(side * 0.31 * fold, side * 1.23 * (1 - fold), lerp(-0.47, 0.06, fold)))
      articulate(shoulder, elbow, wrist)
      hand.morphTargetInfluences[0] = lerp(0.61, 0.26, fold)
      hand.morphTargetInfluences[1] = 0
    }
  }

  function update(camera, state, time, dt, room = scene, firstPersonOnly = false) {
    // Move the same rig between floors. A teleport is not a stride.
    if (root.parent !== room) {
      setFootwear(room.userData.makeAirMax)
      room.add(root)
      wasWalking = false
      forward = sideways = 0
    }
    const phoneAmount = state.phoneAmount || 0
    phone.group.visible = phoneAmount > 0
    root.visible = !state.inspectingPC
    if (!root.visible) return root
    const { player, walking, gait, transition, restMotion } = state
    const resting = restMotion?.spot ?? state.resting
    const seated = restMotion?.progress ?? (resting ? 1 : 0)
    const standing = !walking ? 0 : transition ? transition.rise : 1 - seated
    const yaw = camera.rotation.y
    const turn = Math.atan2(sin(yaw), cos(yaw))
    const swivel = smoothstep(Math.abs(turn), 0.38, 1.34)
    const difference = resting ? resting.facing - turn : 0
    const facing = resting ? turn + Math.atan2(sin(difference), cos(difference)) * seated :
      lerp(deskSwivel(turn), turn, standing)
    const retract = transition?.release ?? smoothstep(standing, 0, 0.3)
    const reach = resting ? 0 : (1 - swivel) * (1 - retract)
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
    speed = free ? gait.pace : 0
    if (speed < 0.001) speed = 0
    // Even in mid-swing the highest first-person vertex is over 1.1
    // radians below eye level. Between mirror renders skip IK
    // when the whole rig is below the view. Keep tracking travel above
    // so the first visible pose already has the correct stride direction.
    if (!phoneAmount && (state.garage || (firstPersonOnly && free && !state.carry?.weight)) && camera.rotation.x - camera.fov * PI / 360 > -0.98) {
      root.visible = false
      return root
    }
    // A swivel rotates the hips with the chair. The legs keep the same
    // local solution until standing up or moving to a different seat.
    const atDesk = !walking && !transition && !resting && !restMotion
    const reuseLegs = atDesk && deskLegs
    deskLegs = atDesk
    const inBed = resting === restSpots.bed
    if (inBed && seated > 0) {
      recline(camera, time, facing, seated)
      return root
    }

    const phase = (gait.steps / 2) % 1
    const height = lerp(resting?.height ?? 0.599, 0.902 - speed * (0.016 + 0.016 * cos(4 * PI * phase)), standing)
    const lean = transition?.lean ?? 0
    const offset = lerp(seatedEyeOffset, 0.204, standing) + 0.044 * lean
    root.position.set(camera.position.x + offset * sin(facing), height, camera.position.z + offset * cos(facing))
    root.rotation.set(0, facing - PI / 2, 0)
    inverse.copy(root.quaternion).invert()
    spine.rotation.set(
      0.012 * speed * sin(2 * PI * phase),
      -0.065 * speed * cos(2 * PI * phase),
      lerp(0.085, 0.035, standing) + 0.085 * lean + 0.004 * sin(time * 1.65),
    )
    // Only the apartment mirrors use the detailed head on layer 1.
    if (walking && !state.garage && !firstPersonOnly) look(camera.rotation.x, time)
    pose.copy(spine.quaternion).invert()
    for (const limb of limbs) {
      const side = limb === left ? 1 : -1
      const step = (phase + (side === 1 ? 0 : 0.5)) % 1
      const swing = Math.max(0, 2 * step - 1)
      if (!reuseLegs) {
        // During stance the foot travels back exactly as far as the camera
        // travels forward. Swing it clear of the floor on the return.
        const stride = free ? gait.stride * stepLength * (step < 0.5 ? 0.5 - 2 * step : smoothstep(swing, 0, 1) - 0.5) : 0
        // Shift weight onto each foot in turn as we step away from the chair.
        const stepOut = transition ? smoothstep(transition.t, side < 0 ? 0.14 : 0.53, side < 0 ? 0.53 : 0.97) : 0
        const lift = 0.086 * speed * sin(PI * swing) + 0.062 * sin(PI * stepOut)
        const tilt = 0.14 * speed * forward * sin(2 * PI * swing)
        leg(limb, side, stride, lift, tilt, standing, height, resting)
      }
      // The grip sets the entire right arm, including the finger morphs.
      if (phoneAmount && limb === right) holdPhone(camera, phoneAmount)
      else arm(limb, side, step * 2 * PI, release, reach, time, state.carry)
    }
    return root
  }
  update.phoneScreen = phone.screen
  update.prepareHead = prepareHead
  return update
}
