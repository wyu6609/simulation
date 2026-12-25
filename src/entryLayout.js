// The end of the kitchen opens onto a wider landing alongside the bathroom.
export const layout = Object.freeze({
  kitchenBack: 7.6,
  bathBack: 9,
  toiletZ: 8.145,
  landingLeft: 2.7,
  landingRight: 4.9,
  exitX: 3.8,
  exitWall: 9.94,
  closetZ: 8.84,
})

// Match the center crosshair and off-center taps to the same door plane.
// Checking the landing first prevents activation through the kitchen wall.
export function facingCloset({ x, y = 1.62, z, yaw, pitch = 0 }, ray) {
  if (x < layout.landingLeft || x > layout.landingLeft + 1.95 ||
      z < layout.kitchenBack + 0.12 || z >= layout.exitWall) return false
  const dx = ray ? ray.direction.x : -Math.sin(yaw) * Math.cos(pitch)
  if (dx > -0.52) return false
  const distance = (layout.landingLeft - x) / dx
  if (distance > 2.2) return false
  const hitZ = z + distance * (ray ? ray.direction.z : -Math.cos(yaw) * Math.cos(pitch))
  const hitY = y + distance * (ray ? ray.direction.y : Math.sin(pitch))
  return Math.abs(hitZ - layout.closetZ) <= 0.9 && hitY >= 0.02 && hitY <= 2.34
}
