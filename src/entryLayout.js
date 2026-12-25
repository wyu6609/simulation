// The wider landing continues beyond the bathroom, leaving a full-depth
// laundry recess behind its back wall and a clear route to the front door.
export const layout = Object.freeze({
  kitchenBack: 7.6,
  bathBack: 8.6,
  toiletZ: 7.745,
  landingLeft: 2.3,
  landingRight: 4.9,
  exitX: 3.6,
  exitWall: 11.12,
  closetZ: 10.12,
  closetDepth: 0.52,
  laundryZ: 9.4,
  laundryWidth: 1.2,
  laundrySweep: 0.33,
})

// Project both crosshair and touch rays onto the correct side of the hall.
// Limit the origin to the landing so neither wall can be tapped through.
function hitsOpening({ x, y = 1.62, z, yaw, pitch = 0 }, ray, side, center, halfWidth) {
  if (x < layout.landingLeft || x > layout.landingRight ||
      z < layout.kitchenBack + 0.12 || z >= layout.exitWall) return false
  const dx = ray ? ray.direction.x : -Math.sin(yaw) * Math.cos(pitch)
  if (side * dx < 0.52) return false
  const wall = side > 0 ? layout.landingRight : layout.landingLeft
  const distance = (wall - x) / dx
  if (distance > 2.2) return false
  const hitZ = z + distance * (ray ? ray.direction.z : -Math.cos(yaw) * Math.cos(pitch))
  const hitY = y + distance * (ray ? ray.direction.y : Math.sin(pitch))
  return Math.abs(hitZ - center) <= halfWidth && hitY >= 0.02 && hitY <= 2.34
}

export function facingCloset(player, ray) {
  // Leave room for a 20 cm player radius outside the 25 cm door sweep.
  return player.x >= layout.landingLeft + 0.45 - 1e-8 && hitsOpening(player, ray, -1, layout.closetZ, 0.9)
}

export function facingLaundry(player, ray) {
  return hitsOpening(player, ray, 1, layout.laundryZ, layout.laundryWidth / 2)
}
