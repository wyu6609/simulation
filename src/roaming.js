import * as THREE from 'three'
import { layout } from './entryLayout.js'
import { poleLanding, windowHammock } from './catPole.js'
import { bathroomDoorX, bedroomDoorX } from './pocket.js'

const { PI, sin, cos, atan2, sqrt } = Math
const { lerp, smoothstep, clamp } = THREE.MathUtils

// Each approach begins in the lounge and ends at a clear takeoff spot.
// The destinations are the centers of the round cushions in interior.js.
const lounge = [-0.87, 2.76]
const trees = [
  {
    approach: [lounge, [-1.48, 2.18], [-1.51, 1.13], [-1.77, 0.58]],
    top: new THREE.Vector3(-2.989, 1.413, 0.525),
    yaw: 0.96,
  },
  {
    approach: [lounge, [-1.32, 3.14], [-1.46, 3.78], [-1.77, 4.04]],
    top: new THREE.Vector3(-2.989, 1.689, 4.113),
    yaw: 2.13,
  },
]
const pole = {
  approach: [lounge, [0.89, 2.36], [1.69, 1.96], [1.9, 1.19]],
  top: new THREE.Vector3().copy(poleLanding),
  yaw: -2.35,
  next: { top: new THREE.Vector3().copy(windowHammock), yaw: PI },
}

export const treeTops = [...trees, pole].map(tree => tree.top)
export const treeLandings = [...trees, pole].map(tree => {
  const [x, z] = tree.approach.at(-1)
  return { x, z }
})

const reverse = (points) => [...points].reverse()
const join = (a, b) => [...a, ...b.slice(1)]

// Vary the tree order and the direction around the island. The waypoints
// guide the splines through the open bedroom, foyer and bathroom doors.
function* routes(random, position, pocket, bedroomPocket) {
  const fridge = [-2.06, 6.12]
  const bath = [
    [bathroomDoorX - 0.69, 5.94],
    [bathroomDoorX + 0.28, 5.96],
    [bathroomDoorX + 0.86, 6.17],
    [bathroomDoorX + 0.98, 6.77],
  ]
  const left = [lounge, [-1.79, 3.51], [-1.98, 4.91], fridge]
  while (true) {
    const [first, second] = random() < 0.5 ? trees : reverse(trees)
    const bedside = [4.17, 1.48 + random() * 0.53]
    yield { points: first.approach, tree: first }
    yield { points: join(reverse(first.approach), pole.approach), tree: pole }
    // Start the return from the exact waiting spot if nobody opens the door.
    const bed = [lounge, [1.15, 2.51], [2.52, 2.87], [3.55, 2.9], [4.1, 2.64], bedside]
    yield { points: [pole.approach.at(-1), [2.02, 2.36], ...bed.slice(2)], door: bedroomPocket }
    if (position.x < bedroomDoorX) bed.splice(3, 3, [position.x, position.z])
    yield { points: join(reverse(bed), second.approach), door: bedroomPocket, tree: second }

    const exit = reverse(second.approach)
    const aisle = [fridge, [-1.15, 6.33], [1.42, 6.34], [2.71, 5.66]]
    const right = [lounge, [0.69, 3.04], [1.8, 3.69], [2.05, 4.95], [2.84, 5.42]]
    const clockwise = random() < 0.5
    if (clockwise) {
      // Continue down the sofa side instead of doubling back across the lounge.
      const points =
        second === trees[1] ? [exit[0], [-1.88, 5.06], fridge] : [...exit.slice(0, -1), ...left.slice(1)]
      yield { points }
    }
    yield { points: [...(clockwise ? aisle : join(exit, right)), ...bath], door: pocket }
    const visit = position.x < bathroomDoorX ? [bath[0], [position.x, position.z]] : bath
    yield { points: reverse([...(clockwise ? right : aisle), ...visit]), door: pocket }
    if (!clockwise) yield { points: reverse(left) }
  }
}

// Ease the paws over the sills and bathroom tiles.
function patch(x, z, cx, cz, w, d) {
  return smoothstep(Math.min(w / 2 - Math.abs(x - cx), d / 2 - Math.abs(z - cz)), -0.06, 0.06)
}
export function ground(x, z) {
  if (x < bedroomDoorX - .14) return 0
  return Math.max(
    0.0165 * patch(x, z, bedroomDoorX, 2.9, 0.15, 1.3),
    0.018 * patch(x, z, bathroomDoorX, 5.99, 0.155, 1.06),
    0.014 * patch(x, z, bathroomDoorX + 1.225, (4.35 + layout.bathBack) / 2, 2.33, layout.bathBack - 4.35),
  )
}

const heading = ({ x, z }) => atan2(x, z)
const shortestTurn = (from, to) => atan2(sin(to - from), cos(to - from))

function* animate(pose, random, pocket, bedroomPocket) {
  const { position } = pose
  const tangent = new THREE.Vector3()
  const before = new THREE.Vector3()
  // Same finite difference as Curve.getTangent. Keep the endpoints and
  // reuse the arc-length search for both the position and heading.
  function direction(curve, t) {
    curve.getPoint(Math.max(0, t - .0001), before)
    curve.getPoint(Math.min(1, t + .0001), tangent)
    return heading(tangent.sub(before).normalize())
  }
  let landing = 0

  // Take the shortest turn while settling or getting up.
  function turn(yaw, walk, sit, launch = 0) {
    const land = landing
    landing = 0
    const from = pose.yaw
    const angle = shortestTurn(from, yaw)
    const startWalk = pose.walk,
      startSit = pose.sit
    const duration = 0.32 + Math.abs(angle) * 0.19
    return {
      duration,
      sample(t) {
        const u = smoothstep(t, 0, 1)
        pose.yaw = from + u * angle
        pose.walk = lerp(startWalk, walk, u)
        pose.sit = lerp(startSit, sit, u)
        // Bend the legs just before launch and just after landing, while
        // the paws are still on the surface. Keep the flight path intact.
        const weight = launch ? (1 - t) * duration : t * duration
        pose.bend = weight < 0.2 ? (launch || land) * sin(PI * weight / 0.2) ** 2 : 0
      },
    }
  }

  function jump(from, to) {
    // A ballistic arc that clears both the platform rim and the dangling toy.
    const rise = to.y - from.y
    landing = rise > 0 ? 0.68 : 1
    const startWalk = pose.walk, startSit = pose.sit
    const tuck = from === pole.next.top
    const apex = 0.24,
      gravity = 9.81
    const duration = sqrt((2 * (Math.abs(rise) + apex)) / gravity) + sqrt((2 * apex) / gravity)
    return {
      duration,
      airborne: true,
      sample(t) {
        position.lerpVectors(from, to, t)
        position.y += 0.5 * gravity * duration ** 2 * t * (1 - t)
        pose.leap = t === 1 ? 0 : sin(PI * t)
        pose.pitch = -pose.leap * Math.sign(rise) * 0.43
        pose.walk = lerp(lerp(startWalk, tuck ? 0 : 0.52, t), 1, pose.leap)
        pose.sit = lerp(startSit, tuck ? 1 : 0, t) * (1 - pose.leap)
        pose.surface = t < 0.5 ? from.y : to.y
      },
    }
  }

  // Retrace each hop so Loki uses the pole's cushion on the way down too.
  function* visit(tree) {
    const base = position.clone()
    const aim = heading(tangent.subVectors(tree.top, base))
    yield turn(aim, 0.52, 0, 1)
    yield jump(base, tree.top)
    yield turn(tree.yaw, 0, 1)
    yield { duration: tree.next ? 1.6 + 0.9 * random() : 2.6 + 2.5 * random() }
    if (tree.next) yield* visit(tree.next)
    // Keep the tail curled while pivoting beside the glass or the post.
    const tuck = tree === pole || tree === pole.next
    const descent = turn(aim + PI, tuck ? 0 : 0.52, tuck ? 1 : 0, 0.6)
    descent.landing = base
    yield descent
    yield jump(tree.top, base)
  }

  for (const { points, tree, door } of routes(random, position, pocket, bedroomPocket)) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)))
    const distance = curve.getLength(),
      speed = 0.69 + random() * 0.15
    // Blend extra distance into the walk for a brief, randomly timed sprint.
    const extra = random() < 0.66 ? Math.min(distance * 0.4, 1.2 + random()) : 0
    const ramp = 0.3,
      duration = (distance - extra) / speed + ramp
    const burst = extra * 1.1,
      start = ramp + random() * (duration - 2 * ramp - burst)
    const ease = (s) => (s < ramp ? (s * s) / (2 * ramp) : s - ramp / 2)
    const phase = pose.phase
    const yaw = direction(curve, 0)
    if (pose.yaw === undefined) pose.yaw = yaw
    else yield turn(yaw, 1, 0)
    const turnedBack = yield {
      walking: true,
      door,
      tree,
      duration,
      sample(t) {
        const u = burst ? clamp((t * duration - start) / burst, 0, 1) : 0
        const fast = extra * smoothstep(u, 0, 1)
        const slow = speed * ease(Math.min(t, 1 - t) * duration)
        const normal = t < 0.5 ? slow : distance - extra - slow
        const fraction = clamp((normal + fast) / distance, 0, 1)
        const progress = curve.getUtoTmapping(fraction)
        curve.getPoint(progress, position)
        pose.surface = position.y = ground(position.x, position.z)
        pose.yaw += shortestTurn(pose.yaw, direction(curve, progress))
        pose.scurry = 4 * u * (1 - u)
        pose.phase = phase + 2 * PI * (normal / 0.32 + fast / 0.47)
      },
    }
    if (turnedBack) continue
    if (tree) yield* visit(tree)
    else {
      yield turn(pose.yaw, 0, random() < 0.68 ? 1 : 0)
      const pause = 1.1 + 2.3 * random()
      // Stretch inside a long floor pause. Don't delay the next trip, or
      // reach beyond a perch or into the glass on the window hammock.
      yield {
        duration: pause,
        sample(t) {
          const left = pause * (1 - t)
          pose.stretch = pause < 1.8 ? 0 : smoothstep(left, 0, 0.43) * (1 - smoothstep(left, 0.89, 1.51))
        },
      }
    }
  }
}

// Returning cats steer around Loki. Give them time to do that without
// braking for someone passing behind, up on the counter, or being carried.
function traffic(pose, step, others, self) {
  if (!others?.length || (!step.walking && !step.landing)) return 1
  const { x, y, z } = step.landing ?? pose.position
  if (y > 0.08) return 1
  const sx = sin(pose.yaw), sz = cos(pose.yaw)
  let speed = 1
  for (const other of others) {
    if (other === self) continue
    if (other.y > 0.36) {
      // The occupant needs the takeoff area clear for her own descent.
      // This also covers the shelves and the hammock on the window pole.
      if (step.tree && Math.hypot(other.x - step.tree.top.x, other.z - step.tree.top.z) < 1) {
        const [tx, tz] = step.tree.approach.at(-1)
        speed = Math.min(speed, smoothstep(Math.hypot(x - tx, z - tz), 1.3, 1.7))
      }
      continue
    }
    const dx = other.x - x, dz = other.z - z
    if (step.landing) {
      // A returning cat can cover a metre during the descent. Once
      // airborne Loki must complete the jump, so reserve that space now.
      if (dx * dx + dz * dz < 1.45 ** 2) return 0
      continue
    }
    if (dx * sx + dz * sz <= 0 || Math.abs(dx * sz - dz * sx) > 0.43) continue
    const door = step.door
    if (door?.open && x < door.obstacle.x - 0.88 && Math.abs(other.x - door.obstacle.x) < 0.6 &&
        Math.abs(other.z - (door.obstacle.x === bedroomDoorX ? 2.9 : 5.95)) < 0.47) {
      // Yield on the wider lounge or foyer side of an occupied doorway.
      speed = Math.min(speed, smoothstep(door.obstacle.x - x, 1, 1.34))
    }
    speed = Math.min(speed, smoothstep(Math.hypot(dx, dz), 0.49, 0.83))
  }
  return speed
}

export function createRoamer(shadow, random = Math.random, pocket, bedroomPocket) {
  const position = new THREE.Vector3()
  let pose, steps, step, elapsed, sinceFlight, waiting, request
  function start(rng) {
    position.set(lounge[0], 0, lounge[1])
    pose = { position, walk: 1, sit: 0, phase: 0, pitch: 0, leap: 0, scurry: 0, bend: 0, stretch: 0 }
    steps = animate(pose, rng, pocket, bedroomPocket)
    step = steps.next().value
    elapsed = waiting = 0
    sinceFlight = Infinity
    request = null
  }
  start(random)
  shadow.material = shadow.material.clone()
  // One live animation sample per roamer. The pose consumed by the
  // skeleton is independent of the generator's route and collision state.
  const sample = {}
  function move(root, dt, pet = 0, others) {
    // Finish a jump even when petted. Hold still on the landing instead.
    // The door may have been shut after this path was chosen. Brake on
    // the correct side, with room for the muzzle, then sit until reopened.
    const door = step.door
    const dx = door ? door.obstacle.x - pose.position.x : 0
    // Never brake for a panel sliding shut behind her after a crossing.
    const blocked = door && (!door.open || door.offset !== 0) && dx * sin(pose.yaw) > 0
    const limit = Math.min(traffic(pose, step, others, root.position), blocked ? smoothstep(Math.abs(dx), 0.41, 0.68) : 1)
    let thanks = false, scratch = 0, scratchReach = 0
    if (blocked && door.closed && Math.abs(dx) < 0.46 && !request) {
      request = { time: 0, side: Math.sign(dx), yaw: pose.yaw, x: pose.position.x }
    }
    if (request) {
      const ask = request
      ask.time += dt
      if (door.open && ask.released === undefined) {
        thanks = true
        ask.released = ask.time
      }
      // Back away along the approach before turning so the tail clears
      // the panel. If inside, stay in the room and try again later.
      const contact = smoothstep(ask.time, 0, 0.42)
      const leave = Math.min(ask.released ?? Infinity, ask.side > 0 ? 7 : Infinity)
      const release = smoothstep(ask.time - leave, 0, 0.35)
      const align = contact * (1 - release)
      pose.position.x = lerp(ask.x, door.obstacle.x - ask.side * 0.315, align)
      pose.yaw = ask.yaw + shortestTurn(ask.yaw, ask.side * PI / 2) * align
      const t = ask.time % 9
      scratch = smoothstep(t, 0.42, 0.72) * (1 - smoothstep(t, 4.02, 4.32)) * (1 - release) * (1 - pet)
      scratchReach = 0.315 - (door === bedroomPocket ? 0.023 : 0.034)
      if (release === 1 && ask.released === undefined) {
        pose.walk = pose.scurry = 0
        pose.sit = 1
        step = steps.next(true).value
        elapsed = 0
        request = null
      } else if (release === 1) request = null
    }
    waiting = lerp(waiting, request || limit < 0.08 ? 1 : 0, 1 - Math.exp(-dt * 8))
    if (request && request.time >= 0.42) waiting = 1
    if (!request) elapsed += dt * (step.airborne ? 1 : (1 - pet) * limit * (1 - waiting))
    while (elapsed >= step.duration) {
      step.sample?.(1)
      elapsed -= step.duration
      step = steps.next().value
    }
    if (!request) step.sample?.(elapsed / step.duration)
    root.position.copy(pose.position)
    root.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ')

    // Counter-rotate the contact plane so it stays level beneath the paws.
    const offset = (pose.surface + 0.004 - pose.position.y) / root.scale.y
    shadow.position.set(0, offset * cos(pose.pitch), -offset * sin(pose.pitch))
    shadow.rotation.x = -PI / 2 - pose.pitch
    shadow.material.opacity = 1 - smoothstep(pose.leap, 0, 0.28)
    shadow.visible = shadow.material.opacity > 0
    shadow.scale.y = pose.surface > 1 ? 0.73 : 1
    // Freeze the route on contact but lower into a petting pose gradually.
    // A tap in midair must never fold all four legs in a single frame.
    sinceFlight = step.airborne ? 0 : sinceFlight + dt
    const pause = Math.max(waiting, pet * smoothstep(sinceFlight, 0, 0.24))
    sample.walk = pose.walk * (1 - pause)
    sample.sit = lerp(pose.sit, 1, pause)
    sample.phase = pose.phase
    sample.leap = pose.leap
    sample.bend = pose.bend * (1 - pause)
    sample.stretch = pose.stretch * (1 - pause)
    sample.scurry = pose.scurry * (1 - pause)
    sample.scratch = scratch
    sample.scratchReach = scratchReach
    sample.thanks = thanks
    return sample
  }
  // The return route ends facing the window tree. Match that first
  // heading, then let subsequent stops use the normal random sequence.
  move.reset = () => {
    let first = true
    start(() => {
      if (!first) return random()
      first = false
      return 0.25
    })
  }
  return move
}
