// The bathroom panel retracts into the +Z wall. Its leading edge is the
// reference for both the moving mesh and movePlayer's collision rectangle.
export const bathroomDoorX = 4.96
const x = bathroomDoorX, parked = 6.4075, jamb = 5.47
const width = 0.12, length = 1.05

export function drawPocket({ box }) {
  const center = parked + length / 2
  box(0xf5f0e6, x, 1.115, center, 0.052, 2.19, length)
  for (const side of [-1, 1]) {
    const face = x + side * 0.028
    for (const [y, h] of [[0.53, 0.76], [1.55, 1.06]]) {
      box(0xd6cfc4, face, y, center, 0.006, h, 0.798)
      box(0xf5f0e6, face + side * 0.004, y + 0.004, center, 0.006, h - 0.031, 0.767)
    }
    box(0x757880, face, 1.015, parked + 0.049, 0.01, 0.153, 0.042)
    box(0x343237, face + side * 0.006, 1.015, parked + 0.049, 0.004, 0.126, 0.026)
  }
}

function occupied(point, reach) {
  return point && Math.abs(point.x - x) < reach - 1e-8 &&
    point.z > jamb - reach && point.z < parked + reach
}

export function createPocket() {
  const obstacle = { x, z: parked + length / 2, w: width, d: length }
  let open = true, progress = 0, offset = 0

  function canToggle(player, cat) {
    // Opening is always allowed. Leave Bean more room to finish crossing
    // before accepting a close than she needs once she's waiting outside.
    return !open || (!occupied(player, width / 2 + 0.2) && !occupied(cat, 0.45))
  }

  function toggle(player, cat) {
    if (!canToggle(player, cat)) return false
    open = !open
    return true
  }

  function update(dt, player, cat, reduced) {
    // A settled door stays put. Reverse only if someone enters the closing
    // path mid-slide, and never resume closing without a new command.
    if (open ? progress === 0 : progress === 1) return
    if (!open && (occupied(player, width / 2 + 0.2) || occupied(cat, width / 2 + 0.26))) open = true
    const step = reduced ? 1 : dt / 0.68
    progress = open ? Math.max(0, progress - step) : Math.min(1, progress + step)
    offset = progress ? (jamb - parked) * progress ** 2 * (3 - 2 * progress) : 0
    obstacle.z = parked + offset + length / 2
  }

  function nearby(player, cat) {
    const dx = x - player.x, dz = 5.94 - player.z
    const d = Math.hypot(dx, dz)
    return Math.abs(dz) < 0.69 && d < 1.18 && Math.abs(player.pitch) < 0.95 &&
      -(dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw)) > 0.71 * d &&
      canToggle(player, cat)
  }
  return {
    obstacle, nearby, canToggle, toggle, update,
    get offset() { return offset },
    get edge() { return parked + offset },
    get open() { return open },
    get closed() { return progress === 1 },
  }
}
