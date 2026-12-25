import * as T from 'three'
import { bounds, clear, createCatReturn, tableSpots } from './catReturn.js'
import { aimHammock, findPerch } from './catPerches.js'

const { sin, cos, atan2, hypot, PI } = Math
const { lerp, smoothstep } = T.MathUtils
const turn = (a, b) => atan2(sin(b - a), cos(b - a))
const liftTime = 0.46

export function createCarry(camera, cats, obstacles, doors, sound) {
  const prompts = cats.map(cat => ({ id: 'cat', cat, label: 'Pick up ' + cat.name }))
  const planner = createCatReturn(obstacles, doors)
  const from = new T.Vector3(), goal = new T.Vector3()
  const positions = cats.map(cat => cat.root.position)
  // The room is static apart from the sliding panels. Cache the expanded
  // rectangles to share the same segment test with the route planner.
  const reach = obstacles.map(o => bounds(o, 0.025))
  const partitions = reach.filter((_, i) => Math.min(obstacles[i].w, obstacles[i].d) <= 0.15)
  const space = obstacles.map(o => bounds(o, 0.17))
  const slides = doors.map(door => ({ door, i: obstacles.indexOf(door.obstacle), last: door.offset }))
  function refreshDoors() {
    for (const slide of slides) {
      const { i, door } = slide
      if (i < 0 || slide.last === door.offset) continue
      slide.last = door.offset
      bounds(door.obstacle, 0.025, reach[i])
      bounds(door.obstacle, 0.17, space[i])
    }
  }
  let held = null, others = [], age = 0, meowAt = 0, placing = null, available = null, startYaw = 0
  let weight = 0, focused = null

  function nearby(player) {
    if (held) return null
    refreshDoors()
    let selected = null, best = 1
    const s = sin(player.yaw), c = cos(player.yaw)
    for (const prompt of prompts) {
      const { cat } = prompt
      if (!cat.canCarry) continue
      const p = cat.root.position
      const x = p.x - player.x, z = p.z - player.z
      const forward = -x * s - z * c
      const moving = p.y < 0.05
      const following = moving && focused === prompt
      if (forward < 0.08 || x*x + z*z > (following ? 1.72 ** 2 : 1.48 ** 2)) continue
      const vertical = atan2(p.y + 0.155 - player.y, hypot(x, z)) - player.pitch
      // A near-floor target moves rapidly across the view on a phone.
      // Measure the horizontal angle at the eye, including downward tilt.
      const bearing = atan2(x * c - z * s, moving ? hypot(forward, player.y - p.y - 0.155) : forward)
      const width = moving ? Math.min(0.49, camera.aspect * (following ? 0.72 : 0.53)) : Math.min(0.44, camera.aspect * 0.58)
      const score = (bearing / width) ** 2 + (vertical / (following ? 0.48 : 0.36)) ** 2
      if (score >= best) continue
      // A perch is reached over its own cushion/counter. The intervening
      // partition and both moving doors still block the player's reach.
      if (!clear(player, p, p.y > 0.4 ? partitions : reach)) continue
      selected = prompt
      best = score
    }
    focused = selected
    return selected
  }

  function pickUp(player, prompt) {
    if (held || !prompt || nearby(player) !== prompt || !prompt.cat.carry()) return false
    held = prompt.cat
    focused = null
    others = held.others
    from.copy(held.root.position)
    startYaw = held.root.rotation.y
    age = 0
    meowAt = 0.46
    return true
  }

  // Select only from the side with a clear approach. Never reach across
  // the island sink or through the desk monitors to the other side.
  function tabletop(player, probe) {
    const s = sin(player.yaw), c = cos(player.yaw)
    for (const surface of tableSpots) {
      const { top, landing } = surface
      const dx = top.x - player.x, dz = top.z - player.z
      const dist = hypot(dx, dz), forward = -s * dx - c * dz
      if (dist > 1.54 || forward < 0.21 || (top.x - landing.x) * dx + (top.z - landing.z) * dz < 0.34 * dist) continue
      const h = atan2(c * dx - s * dz, forward), v = atan2(top.y - player.y, dist) - player.pitch
      if (Math.abs(h) > Math.min(0.46, camera.aspect * 0.69) || Math.abs(v) > 0.36) continue
      if (planner.table(top.x, top.z, others, probe.top)) return surface
    }
    return null
  }
  // Never overwrite the HUD's proposed landing while validating a tap.
  // The accepted point remains reserved until the cat touches down.
  const preview = { top: new T.Vector3(), yaw: 0 }
  const release = { top: new T.Vector3(), yaw: 0 }
  function spot(player, probe) {
    const bed = aimHammock(player, camera.aspect)
    if (bed) {
      if (!clear(player, bed.top, partitions)) return null
      // Include in-flight reservations. The neighboring bed is close in
      // plan view but sits on a separate level.
      for (const p of others) if (p.distanceToSquared(bed.top) < 0.46 ** 2) return null
      return bed
    }
    const surface = findPerch(player, camera.aspect, others) ?? tabletop(player, probe)
    if (surface && clear(player, surface.top, partitions)) return surface
    const distance = lerp(1.04, 0.58, smoothstep(-player.pitch, 0.7, 1.4))
    const s = sin(player.yaw), c = cos(player.yaw)
    for (let d = distance; d >= 0.48; d -= 0.09) {
      const p = planner.place(player.x - s * d, player.z - c * d, others, probe.top)
      if (p && clear(player, p, space)) {
        probe.yaw = player.yaw + PI
        return probe
      }
    }
    return null
  }

  let flight = 0, landingYaw = 0, heading = 0
  const prep = 0.23
  function putDown(player) {
    if (!held || placing || age < liftTime || !available) return false
    const target = spot(player, release)
    if (!target || target.top.distanceTo(available.top) > 0.15) return false
    placing = target.top
    held.lower(placing)
    sound.meow(null)
    from.copy(held.root.position)
    const rise = placing.y - from.y
    const apex = Math.max(0, rise) + (placing.y > 0.1 ? 0.12 : 0.045)
    flight = Math.sqrt(2 * apex / 9.81) + Math.sqrt(2 * (apex - rise) / 9.81)
    heading = atan2(placing.x - from.x, placing.z - from.z)
    landingYaw = target.yaw
    startYaw = held.root.rotation.y
    age = 0
    return true
  }

  function update(dt, player) {
    if (!held) return
    age += dt
    const root = held.root
    refreshDoors()
    if (placing) {
      // Roll upright in the hands, push off, and extend all four paws
      // before contact. Use the actual height difference for flight time.
      const t = T.MathUtils.clamp((age - prep) / flight, 0, 1)
      weight = 1 - smoothstep(t, 0, 0.54)
      root.position.lerpVectors(from, placing, t)
      root.position.y += 0.5 * 9.81 * flight ** 2 * t * (1 - t)
      const pitch = sin(PI * t) * (placing.y < from.y ? 0.26 : -0.23)
      const facing = startYaw + turn(startYaw, heading) * smoothstep(age, 0, 0.31)
      root.rotation.set(pitch, facing + turn(heading, landingYaw) * smoothstep(t, 0.32, 0.91), 0, 'YXZ')
      held.flight(t, pitch, placing.y)
      if (t === 1) {
        held.release(planner.route(cats.indexOf(held), root, held.home, others))
        held = placing = available = null
      }
      return
    }
    const portrait = 1 - smoothstep(camera.aspect, 0.52, 1.18)
    const down = smoothstep(-player.pitch, 0, 1.35)
    const s = sin(player.yaw), c = cos(player.yaw)
    let distance = 0.49 + 0.095 * portrait - 0.245 * down
    // Draw the arms in when facing a wall. Keep the cat in world space
    // so both the cat and the supporting hands appear in the mirror.
    while (distance > 0.075) {
      goal.set(player.x - s * distance, player.y - 0.315 - 0.37 * down - 0.105 * portrait,
        player.z - c * distance)
      if (clear(player, goal, space)) break
      distance -= 0.04
    }
    const yaw = player.yaw - PI / 2 - 0.16 - 0.12 * portrait
    const t = smoothstep(age, 0, liftTime)
    weight = smoothstep(t, 0, 0.87)
    root.position.lerpVectors(from, goal, t)
    root.position.y += Math.min(0.18, Math.abs(goal.y - from.y) * 0.36 + 0.04) * sin(PI * t)
    root.rotation.set(0, startYaw + turn(startYaw, yaw) * t, 0, 'YXZ')
    if (age >= meowAt) {
      sound.meow(held)
      meowAt = age + 8 + Math.random() * 6
    }
    available = t === 1 ? spot(player, preview) : null
  }
  return {
    positions, nearby, pickUp, putDown, update,
    get cat() { return held },
    get weight() { return weight },
    get action() {
      if (!available) return 'Find space'
      if (available.kind === 'hammock') return 'In hammock'
      if (available.kind === 'couch') return 'On couch'
      if (available.kind === 'tree') return available.via ? 'In hammock' : 'On cat tree'
      if (available.top.y > 0.1) return available.top.z > 4 ? 'On island' : 'On desk'
      return 'Put down'
    },
    get canPlace() { return !!available && !placing },
    get busy() { return !!placing || (!!held && age < liftTime) },
  }
}
