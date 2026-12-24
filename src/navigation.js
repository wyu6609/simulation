const radius = 0.2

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
