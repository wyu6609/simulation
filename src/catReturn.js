import { bedroom } from './bedroomLayout.js'
import { MathUtils, Vector3 } from 'three'
import { layout } from './entryLayout.js'
import { ground, treeLandings } from './roaming.js'
import { islandCat } from './island.js'
import { deskHammocks, perchAt } from './catPerches.js'

const { PI, atan2, sin, cos, hypot } = Math
const { clamp, smoothstep } = MathUtils
const distance = (a, b) => hypot(b.x - a.x, b.z - a.z)
const angle = (from, to) => atan2(sin(to - from), cos(to - from))
const floor = (x, z) => new Vector3(x, ground(x, z), z)
const lounge = floor(-0.87, 2.76)
// Approach Ninja from the chair's right, Snowball between the stools and
// Shadow along the glass, on the far side of the hammock support post.
const launch = [deskHammocks[0].landing, floor(-0.02, 3.53), lounge, deskHammocks[1].landing]
const bearing = (a, b) => atan2(b.x - a.x, b.z - a.z)

// Bare tabletop patches. Each has a clear way down past the monitors,
// cup, laptop, mixer and fruit bowl, without jumping into a chair.
function spot(left, right, near, far, height, landing) {
  const top = new Vector3((left + right) / 2, height, (near + far) / 2)
  return { left, right, near, far, top, landing, yaw: bearing(top, landing) }
}
// A visitor can still jump down while Snowball waits at the launch.
const besideLaptop = spot(-0.42, -0.22, 4.91, 5.037, islandCat.y, floor(0.53, 3.53))
export const tableSpots = [
  spot(-0.93, -0.85, 0.87, 0.9, 0.76, floor(-1.01, 1.93)),
  spot(-1.16, -0.39, 5.35, 5.6, islandCat.y, floor(-0.86, 6.34)),
  spot(1.06, 1.17, 4.9, 5.03, islandCat.y, floor(1.98, 4.58)),
  besideLaptop,
]
function tableAt(x, z) {
  for (const s of tableSpots) {
    if (x >= s.left && x <= s.right && z >= s.near && z <= s.far) return s
  }
}
function table(x, z, others = [], target) {
  const surface = tableAt(x, z)
  if (!surface) return null
  const p = (target ?? new Vector3()).set(x, surface.top.y, z)
  for (const q of others) if (p.distanceToSquared(q) < 0.48 ** 2) return null
  return p
}

// A cat's turning clearance expands each rectangle into a forbidden area
// for its center. Segment tests keep diagonals from cutting through corners.
export function bounds({ x, z, w = 0, d = 0 }, radius, target = {}) {
  target.left = x - w / 2 - radius
  target.right = x + w / 2 + radius
  target.near = z - d / 2 - radius
  target.far = z + d / 2 + radius
  return target
}
function inside(p, box) {
  return p.x > box.left && p.x < box.right && p.z > box.near && p.z < box.far
}
export function clear(a, b, walls) {
  const dx = b.x - a.x, dz = b.z - a.z
  const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x)
  const near = Math.min(a.z, b.z), far = Math.max(a.z, b.z)
  for (let i = 0; i < walls.length; i++) {
    const box = walls[i]
    if (right <= box.left || left >= box.right || far <= box.near || near >= box.far) continue
    if (!dx || !dz) return false
    const x0 = (box.left - a.x) / dx, x1 = (box.right - a.x) / dx
    const z0 = (box.near - a.z) / dz, z1 = (box.far - a.z) / dz
    if (Math.max(Math.min(x0, x1), Math.min(z0, z1)) <= Math.min(Math.max(x0, x1), Math.max(z0, z1)))
      return false
  }
  return true
}

function corners(walls) {
  const points = []
  for (const box of walls) {
    for (const x of [box.left - 0.012, box.right + 0.012]) {
      for (const z of [box.near - 0.012, box.far + 0.012]) {
        const point = floor(x, z)
        if (!walls.some(wall => inside(point, wall))) points.push(point)
      }
    }
  }
  return points
}

// Dijkstra on visible furniture corners. Plan only on release or when
// another cat obstructs a route, never during a normal animation frame.
function path(start, end, walls, points) {
  if (clear(start, end, walls)) return [end]
  const nodes = [start, end, ...points]
  const costs = new Float64Array(nodes.length).fill(Infinity)
  const previous = new Int16Array(nodes.length)
  const visited = new Uint8Array(nodes.length)
  costs[0] = 0
  for (;;) {
    let next = -1, best = Infinity
    for (let i = 0; i < nodes.length; i++) {
      if (!visited[i] && costs[i] < best) {
        next = i
        best = costs[i]
      }
    }
    if (next < 0) return null
    if (next === 1) {
      const route = []
      for (let i = next; i !== 0; i = previous[i]) route.push(nodes[i])
      return route.reverse()
    }
    visited[next] = 1
    for (let i = 1; i < nodes.length; i++) {
      if (visited[i]) continue
      const cost = best + distance(nodes[next], nodes[i])
      if (cost < costs[i] && clear(nodes[next], nodes[i], walls)) {
        costs[i] = cost
        previous[i] = next
      }
    }
  }
}

export function createCatReturn(obstacles, doors) {
  // Plan through each fully open doorway. A panel closing during a trip
  // pauses the cat at its threshold without discarding the remaining path.
  const gates = doors.map((door, index) => {
    const { x, z } = door.obstacle
    const edge = door.edge - door.offset
    const near = index === 0 ? 5.47 : edge, far = index === 0 ? edge : 3.55
    const sweep = bounds({ ...door.obstacle, z: (near + far) / 2, d: far - near }, 0.28)
    return { door, x, near, far, sweep,
      parked: { ...door.obstacle, z: z - door.offset } }
  })
  const walls = obstacles.map(box => bounds(gates.find(g => g.door.obstacle === box)?.parked ?? box, 0.275))
  const points = corners(walls)
  // Only accept areas connected to the lounge, including rooms whose
  // doors are temporarily closed. This excludes gaps behind furniture.
  const reachable = [lounge]
  for (let i = 0; i < reachable.length; i++) {
    for (let j = points.length - 1; j >= 0; j--) {
      if (clear(reachable[i], points[j], walls)) reachable.push(...points.splice(j, 1))
    }
  }
  // During aiming, a single frame can test seven different distances.
  // Reuse the caller's preview vector while independent placements keep
  // their own position for the entire return trip.
  function place(x, z, others = [], target) {
    const right = z < bedroom.back ? bedroom.right : 7.35
    if (!Number.isFinite(x) || !Number.isFinite(z) || x < -3.4 || z < 0 || x > right || z > layout.exitWall) return null
    const p = (target ?? new Vector3()).set(x, 0, z)
    for (const box of walls) if (inside(p, box)) return null
    for (const g of gates) {
      if (Math.abs(g.x - x) < 0.5 && z > g.near - 0.28 && z < g.far + 0.28) return null
    }
    for (const q of others) {
      if (q.y < 0.36 && distance(p, q) < 0.54) return null
      // Once Loki has taken off, her descent can't be interrupted.
      if (q.y > 0.08) {
        for (const spot of treeLandings) {
          if (distance(p, spot) < 0.54 && distance(q, spot) < 1.5) return null
        }
      }
    }
    for (const q of reachable) {
      if (clear(p, q, walls)) return p.setY(ground(x, z))
    }
    return null
  }

  let hopping = false
  function route(id, root, home, others = []) {
    const p = root.position
    const surface = p.y > 0.08 ? tableAt(p.x, p.z) ?? perchAt(p) : null
    // Returning a cat to its own sling only needs the landing and
    // the normal blend back into its resting pose.
    if (surface?.kind === 'hammock' && p.distanceToSquared(home.position) < 0.0001) {
      return () => ({ done: true })
    }
    const onCounter = id === 1 && surface === besideLaptop
    const target = id === 2 || onCounter ? home.position : launch[id]
    const pose = { walk: 0, sit: 1, phase: 0, leap: 0, bend: 0, pitch: 0, surface: p.y, done: false }
    const down = surface && !onCounter ? [surface.via, surface.landing].filter(Boolean) : []
    let steps = onCounter ? [target] : path(down.at(-1) ?? p, target, walls, reachable)
    // The rig has already absorbed the first 150 ms of impact.
    let pause = surface ? 2.1 : 0.1
    let index = 0, retry = 0, speed = 0, elapsed = 0, yaw = root.rotation.y
    let blocked = 0, hop = null
    let jump = null

    function detour() {
      const boxes = []
      for (const q of others) {
        if (q.y > 0.36) continue
        const box = bounds(q, 0.43)
        if (inside(p, box)) {
          // Let a cat already within the margin step sideways to pass.
          if (Math.abs(q.x - p.x) > Math.abs(q.z - p.z)) {
            if (q.x > p.x) box.left = p.x
            else box.right = p.x
          } else if (q.z > p.z) box.near = p.z
          else box.far = p.z
        }
        boxes.push(box)
      }
      const all = [...walls, ...boxes]
      const alternate = path(p, target, all, [...reachable, ...corners(boxes)])
      if (alternate) {
        steps = alternate
        index = 0
      }
      retry = 0.6
      return !!alternate
    }

    // Two cats can meet head-on in a corridor too narrow for a detour.
    // Take turns hopping past, and only if the full arc and landing are clear.
    function pass(heading) {
      if (hopping) return
      const active = gates.filter(g => !g.door.open || g.door.offset !== 0).map(g => g.sweep)
      for (const length of [0.97, 0.84, 0.76]) {
        for (let i = 0; i <= 26; i++) {
          const turn = Math.ceil(i / 2) * (i % 2 ? 0.1 : -0.1)
          const aim = heading + turn
          const end = floor(p.x + sin(aim) * length, p.z + cos(aim) * length)
          if (!clear(p, end, walls) || !clear(p, end, active)) continue
          if (others.some(q => q.y < 0.36 && distance(q, end) < 0.54)) continue
          hop = { start: p.clone(), end, aim, time: 0 }
          tick.landing = end
          hopping = true
          blocked = 0
          return
        }
      }
    }

    function hopPast(dt) {
      hop.time += dt
      const t = Math.min(hop.time / 0.66, 1)
      yaw += clamp(angle(yaw, hop.aim), -5.6 * dt, 5.6 * dt)
      p.lerpVectors(hop.start, hop.end, t)
      pose.surface = ground(p.x, p.z)
      p.y += 0.5 * 9.81 * 0.66 ** 2 * t * (1 - t)
      pose.leap = t === 1 ? 0 : sin(PI * t)
      pose.pitch = -0.18 * sin(2 * PI * t)
      pose.walk = smoothstep(t, 0, 0.18)
      pose.sit = 1 - pose.walk
      if (t === 1) {
        steps = path(p, target, walls, reachable)
        index = 0
        hopping = false
        hop = null
        tick.landing = null
      }
    }

    function walk(dt, pet) {
      const next = steps[index]
      const remaining = distance(p, next)
      const dx = remaining ? (next.x - p.x) / remaining : 0
      const dz = remaining ? (next.z - p.z) / remaining : 0
      const heading = atan2(dx, dz)
      const turn = angle(yaw, heading)
      yaw += clamp(turn, -5.6 * dt, 5.6 * dt)
      let limit = 1
      for (const g of gates) {
        if (g.door.open && g.door.offset === 0) continue
        if (p.z < g.near - 0.3 || p.z > g.far + 0.3 || (p.x - g.x) * dx >= 0) continue
        limit = Math.min(limit, smoothstep(Math.abs(p.x - g.x), 0.49, 0.77))
      }
      retry -= dt
      let stalled = false
      for (const q of others) {
        if (q.y > 0.36) continue
        const ahead = (q.x - p.x) * dx + (q.z - p.z) * dz
        const side = Math.abs((q.x - p.x) * dz - (q.z - p.z) * dx)
        if (ahead <= 0 || ahead > remaining + 0.45 || side > 0.39) continue
        const gap = distance(p, q)
        if (gap < 0.47 && limit > 0 && !pet) stalled = true
        limit = Math.min(limit, smoothstep(gap, 0.43, 0.74))
        if (gap < 0.68 && retry <= 0 && detour()) return
      }
      blocked = stalled ? blocked + dt : 0
      if (blocked > 0.9) {
        pass(heading)
        if (hop) return
        blocked = 0
      }
      const desired = Math.min(1.14, Math.sqrt(8 * remaining)) * Math.max(0, cos(turn))
      speed = Math.min(speed + dt * 4.8, desired * (1 - pet) * limit)
      const stride = Math.min(remaining, speed * dt)
      p.x += dx * stride
      p.z += dz * stride
      pose.surface = p.y = onCounter ? target.y : ground(p.x, p.z)
      pose.phase += stride * 2 * PI / 0.32
      pose.walk += (smoothstep(speed, 0, 0.6) - pose.walk) * (1 - Math.exp(-dt * 13))
      pose.sit = 1 - pose.walk
      if (stride >= remaining) {
        p.copy(next)
        index++
      }
    }

    function face(aim, dt) {
      const turn = angle(yaw, aim)
      if (Math.abs(turn) > 0.01) {
        yaw += clamp(turn, -5.6 * dt, 5.6 * dt)
        return false
      }
      return true
    }

    // Reserve the landing before takeoff. Complete airborne arcs even if
    // the player pets the cat, then ease the paws into the landing.
    function leapTo(end, dt, pet) {
      if (!jump) {
        const aim = bearing(p, end)
        if (!face(aim, dt) || pet || others.some(q => end.distanceToSquared(q) < 0.46 ** 2)) return false
        const rise = Math.abs(end.y - p.y)
        const flight = Math.sqrt(2 * (rise + 0.24) / 9.81) + Math.sqrt(2 * 0.24 / 9.81)
        jump = { start: p.clone(), aim, flight }
        tick.landing = end
      }
      const { start, aim, flight } = jump
      elapsed += dt
      const t = clamp((elapsed - 0.2) / flight, 0, 1)
      p.lerpVectors(start, end, t)
      p.y += 0.5 * 9.81 * flight ** 2 * t * (1 - t)
      yaw = aim + (down.length ? 0 : angle(aim, home.yaw) * smoothstep(t, 0.32, 1))
      pose.leap = t === 1 ? 0 : sin(PI * t)
      pose.pitch = (down.length ? 0.4 : -0.4) * pose.leap
      pose.surface = t < 0.5 ? start.y : end.y
      const land = elapsed - flight - 0.2
      pose.walk = smoothstep(elapsed, 0, 0.2) * (1 - smoothstep(land, 0, 0.28))
      pose.sit = 1 - pose.walk
      pose.bend = t > 0 && t < 1 ? 0 : sin(PI * clamp((t ? land : elapsed) / 0.2, 0, 1)) ** 2
      if (land < 0.28) return false
      p.copy(end)
      jump = tick.landing = null
      elapsed = 0
      return true
    }

    function tick(dt, pet = 0) {
      if (pose.done || !steps) return pose
      if (pause > 0) pause -= dt * (1 - pet)
      else if (down.length) {
        if (leapTo(down[0], dt, pet)) down.shift()
      } else if (hop) hopPast(dt)
      else if (index < steps.length) walk(dt, pet)
      else if (id === 2 || onCounter) pose.done = face(home.yaw, dt)
      else pose.done = leapTo(home.position, dt, pet)
      if (pose.done) {
        p.copy(home.position)
        yaw = home.yaw
        pose.walk = id === 2 ? 1 : 0
        pose.sit = 1 - pose.walk
      }
      root.rotation.set(pose.pitch, yaw, 0, 'YXZ')
      return pose
    }
    tick.landing = null
    return tick
  }
  return { place, table, route }
}
