import { Vector3 } from 'three'
import { treeLandings, treeTops } from './roaming.js'
import { windowHammock } from './catPole.js'
import { hammocks } from './hammocks.js'

const { atan2, cos, sin, hypot } = Math
const gap = (a, b) => hypot(a.x - b.x, a.z - b.z)

function perch(kind, top, floor, via) {
  const landing = new Vector3(floor.x, 0, floor.z)
  const next = via ?? landing
  return { kind, top, landing, via, yaw: atan2(next.x - top.x, next.z - top.z) }
}

// Rest on the upholstered seat, clear of the back and armrests. The last
// cushion has a folded throw and a pillow tucked into its outside corner.
const couch = (x, y, z) => perch('couch', new Vector3(x, y, z), { x: -1.8, z })
const step = y => perch('tree', new Vector3(2.985, y, 1.76), { x: 1.9, z: 1.76 })
// Offset the central perch slightly toward the aisle so the upright
// tail clears the pole while turning from the hammock toward the floor.
const middle = treeTops[2].clone().add(new Vector3(-0.035, 0, -0.02))
// The canvas rises toward its edges, under the front paws and tail.
const sling = new Vector3().copy(windowHammock)
sling.y += 0.012
// A guest exits along the same clear arc as the resident's trip home.
export const deskHammocks = hammocks.map(({ x, y, z, yaw }, i) => ({
  kind: 'hammock', top: new Vector3(x, y, z), yaw,
  landing: i ? new Vector3(1.91, 0, 0.34) : new Vector3(0.81, 0, 1.92),
}))
export const catPerches = [
  couch(-2.706, 0.46, 1.655),
  couch(-2.706, 0.46, 2.32),
  couch(-2.631, 0.512, 2.92),
  ...treeTops.map((top, i) => perch('tree', i === 2 ? middle : top, treeLandings[i])),
  // The short trees' intermediate shelves lack headroom for a seated
  // cat. Only the pole steps have clear overhead and an outward exit.
  step(0.515),
  step(1.665),
  perch('tree', sling, treeLandings[2], middle),
]

export function perchAt(position) {
  const here = ({ top }) => top.distanceToSquared(position) < 0.0001
  return catPerches.find(here) ?? deskHammocks.find(here) ?? null
}

function reachable(player, { top, via }) {
  // Approach from the living room, never through the bedroom wall.
  if (top.x < 0) return player.x > top.x + 0.35 && Math.abs(player.z - top.z) < 0.93
  if (player.x > 2.37) return false
  // Allow the window sling from the aisle beside the pole as well as
  // straight ahead. Keep the approach in front of the suspension cords.
  if (via) return player.z >= 0.74 && player.x >= 1.59
  if (top.z < 1.5) return player.z < 1.5
  // Keep clear of the center post and the overhanging step.
  return player.z > 1.57 && player.z < 2.37
}

// The two stacked beds overlap from the front. Aim at the fabric rather
// than choosing the first empty bed or dropping to the floor underneath.
export function aimHammock(player, aspect) {
  const s = sin(player.yaw), c = cos(player.yaw)
  let selected = null, best = 1
  for (const bed of deskHammocks) {
    const { top } = bed
    const x = top.x - player.x, z = top.z - player.z
    const dist = hypot(x, z), forward = -x * s - z * c
    if (forward < 0.2 || dist > 1.66 || player.x < 0.35) continue
    if (bed === deskHammocks[0] && player.z < 1.12) continue
    const horizontal = atan2(x * c - z * s, forward)
    const vertical = atan2(top.y - player.y, dist) - player.pitch
    const score = (horizontal / Math.min(0.36, aspect * 0.55)) ** 2 + (vertical / 0.29) ** 2
    if (score < best) {
      selected = bed
      best = score
    }
  }
  return selected
}

export function findPerch(player, aspect, others = []) {
  const s = sin(player.yaw), c = cos(player.yaw)
  let selected = null, best = 1
  for (const perch of catPerches) {
    const { top } = perch
    const x = top.x - player.x, z = top.z - player.z
    const forward = -x * s - z * c, distance = hypot(x, z)
    if (forward < 0.3 || distance > 1.66 || !reachable(player, perch)) continue
    const horizontal = atan2(x * c - z * s, forward)
    const vertical = atan2(top.y - player.y, distance) - player.pitch
    const score = (horizontal / Math.min(0.39, aspect * 0.56)) ** 2 + (vertical / 0.31) ** 2
    if (score < best) {
      selected = perch
      best = score
    }
  }
  if (!selected) return null
  // Don't silently redirect a throw to a neighboring cushion. Reserve
  // both ends of the hop while Loki or a returning cat is in its path.
  const { top, landing, kind } = selected
  for (const other of others) {
    if (kind === 'tree') {
      if (gap(other, top) < 1.45 || (other.y < 0.36 && gap(other, landing) < 1.36)) return null
    } else if (gap(other, top) < 0.56 || (other.y < 0.36 && gap(other, landing) < 0.59)) return null
  }
  return selected
}
