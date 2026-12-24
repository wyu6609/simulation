const radius = 0.2
export const stepLength = 0.52

// The rug marks the usable exit area, bounded by the foyer's side walls.
export const entryRug = { x: 4, z: 6.808, w: 0.826, d: 1.17 }
export function atFrontDoor({ x, z }) {
  return Math.abs(x - entryRug.x) <= entryRug.w / 2 + 0.08 && Math.abs(z - entryRug.z) <= entryRug.d / 2 + 0.08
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
