const radius = 0.2
export const stepLength = 0.52
export const walkSpeed = 2.15
export const deskChair = { x: 0.015, z: 1.455, w: 0.6, d: 0.58 }
export const seatedEyeOffset = 0.195

// Small glances turn only the head. A larger turn swivels the seat
// and the player's hips together around the fixed column.
export function deskSwivel(turn) {
  const t = Math.max(0, Math.min(1, (Math.abs(turn) - 0.38) / 0.96))
  return turn * t * t * (3 - 2 * t)
}

// Measure both axes together so a diagonal thumb movement can't outrun WASD.
export function steer(stick, dx, dy) {
  const length = Math.hypot(dx, dy)
  const dead = 0.16
  const travel = Math.max(0, Math.min(1, (length / stick.radius - dead) / (1 - dead)))
  const gain = length ? travel * (0.75 + 0.25 * travel) / length : 0
  stick.x = dx * gain
  stick.y = dy * gain
}

// Only distance actually covered after collision resolution can cause a
// footfall. Shorten the stride for small adjustments with the thumbstick.
export function advanceGait(gait, walked, dt) {
  const pace = Math.min(1, walked / Math.max(0.001, dt * walkSpeed))
  const scale = 0.3 + 0.7 * pace
  gait.steps += walked / (stepLength * scale)
  gait.pace += (pace - gait.pace) * (1 - Math.exp(-dt * 16))
  gait.stride += ((walked ? scale : 0) - gait.stride) * (1 - Math.exp(-dt * 21))
}

// Eye, pelvis and gaze are independent so looking around never swivels
// the player's body through the cushions, counter or headboard.
export const restSpots = {
  couch: {
    id: 'couch', label: 'Sit on couch', facing: -Math.PI / 2, height: 0.568,
    view: { x: -2.61, z: 2.32, y: 1.25, yaw: -1.02, pitch: -0.14 },
  },
  stool: {
    id: 'stool', label: 'Sit on stool', facing: Math.PI / 2, height: 0.817,
    view: { x: 0.611, z: 4.47, y: 1.49, yaw: 1.78, pitch: -0.26 },
  },
  toilet: {
    id: 'toilet', label: 'Sit on toilet', facing: Math.PI / 2, height: 0.61,
    view: { x: 6.66, z: 7.46, y: 1.287, yaw: 0.24, pitch: -0.19 },
  },
  bed: {
    id: 'bed', label: 'Lie in bed', facing: Math.PI / 2,
    view: { x: 6.405, z: 2.76, y: 1.112, yaw: 1.55, pitch: 0.035 },
  },
}

function facingTarget({ x, z, yaw }, tx, tz) {
  const dx = tx - x, dz = tz - z
  const distance = Math.hypot(dx, dz)
  return distance < 1.37 && -Math.sin(yaw) * dx - Math.cos(yaw) * dz > 0.45 * distance
}

export function nearbyRest(player) {
  const { x, z } = player
  if (atCouch(player)) return restSpots.couch
  if (x > 0 && x < 2.2 && z > 3.2 && z < 4.78 && facingTarget(player, 0.806, 4.579))
    return restSpots.stool
  if (x > 5.3 && x < 6.6 && z > 6.4 && z < 7.96 && facingTarget(player, 6.854, 7.46))
    return restSpots.toilet
  // Approach either side or the foot, but never trigger through the partition.
  if (x > 3.7 && z < 4.04) {
    const tx = Math.max(4.86, Math.min(x, 6.25))
    const tz = Math.max(1.61, Math.min(z, 3.18))
    if (facingTarget(player, tx, tz)) return restSpots.bed
  }
  return null
}

// Face the cushions from the clear aisle between the two cat trees.
export function atCouch({ x, z, yaw }) {
  return x >= -2.25 && x < -1.05 && z > 1.32 && z < 3.31 && Math.sin(yaw) > 0.64
}

// Stay past the bathroom trim and require the center of the view to hit
// the oak panel. The angle limit also excludes sideways glances up close.
export function atFrontDoor({ x, y = 1.62, z, yaw, pitch }) {
  if (z < 6.56 || z >= 7.51 || Math.abs(x - 4.2) > 0.56) return false
  const forward = -Math.cos(yaw)
  if (forward < 0.82 || Math.abs(pitch) > 0.85) return false
  const distance = (7.51 - z) / forward
  const hitX = x - distance * Math.sin(yaw)
  const hitY = y + distance * Math.tan(pitch)
  return Math.abs(hitX - 4.2) <= 0.56 && hitY > 0 && hitY < 2.22
}

// Limit step length to avoid tunnelling through thin walls. Resolve axes
// independently so the camera slides along the kitchen counter or a jamb.
export function movePlayer(player, dx, dz, obstacles) {
  const n = Math.ceil(Math.hypot(dx, dz) / (radius * 0.4))
  for (let i = 0; i < n; i++) {
    player.x += dx / n
    for (const { x, z, w, d } of obstacles) {
      if (
        !dx ||
        Math.abs(player.z - z) >= d / 2 + radius - 1e-8 ||
        Math.abs(player.x - x) >= w / 2 + radius - 1e-8
      )
        continue
      player.x = x - Math.sign(dx) * (w / 2 + radius)
    }
    player.z += dz / n
    for (const { x, z, w, d } of obstacles) {
      if (
        !dz ||
        Math.abs(player.x - x) >= w / 2 + radius - 1e-8 ||
        Math.abs(player.z - z) >= d / 2 + radius - 1e-8
      )
        continue
      player.z = z - Math.sign(dz) * (d / 2 + radius)
    }
  }
}
