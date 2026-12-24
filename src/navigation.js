const radius = 0.2
export const stepLength = 0.52

// Face the cushions from the clear aisle between the two cat trees.
export function atCouch({ x, z, yaw }) {
  return x >= -2.25 && x < -1.05 && z > 1.32 && z < 3.31 && Math.sin(yaw) > 0.64
}

// Only offer the exit directly in front of the apartment door.
export function atFrontDoor({ x, z }) {
  return Math.abs(x - 4) <= 0.493 && Math.abs(z - 6.808) <= 0.665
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
