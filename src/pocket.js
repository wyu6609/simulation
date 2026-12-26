// Both doors use their leading edge for drawing and collision. The bathroom
// slides out of the +Z wall, the bedroom out of the -Z wall behind the cat pole.
export const bathroomDoorX = 4.96
export const bedroomDoorX = 3.45
const bathroom = { x: bathroomDoorX, parked: 6.4075, jamb: 5.47, width: 0.12, length: 1.05 }
const bedroom = { x: bedroomDoorX, parked: 2.382, jamb: 3.55, width: 0.1, length: 1.32 }

// Both faces of the painted panels and inset pulls fit inside the wall pocket.
function drawPanel(box, { x, parked, length, jamb }, y, height, thickness) {
  const direction = Math.sign(parked - jamb)
  const center = parked + direction * length / 2
  const pull = parked + direction * 0.059
  const paint = 0xf8f7f1
  box(paint, x, y, center, thickness, height, length)
  for (const side of [-1, 1]) {
    const face = x + side * (thickness / 2 + 0.002)
    for (const [mid, h] of [[0.53, 0.76], [1.55, 1.06]]) {
      box(0xc9c6bd, face, mid, center, 0.006, h, length - 0.252)
      box(paint, face + side * 0.004, mid + 0.004, center, 0.006, h - 0.031, length - 0.283)
    }
    box(0xa2a5a9, face, 1.015, pull, 0.01, 0.163, 0.048, 0.003)
    box(0x48474b, face + side * 0.006, 1.015, pull, 0.004, 0.132, 0.03)
  }
}

export function drawPocket({ box }) {
  drawPanel(box, bathroom, 1.115, 2.19, 0.052)
}

export function drawBedroomPocket({ box }) {
  drawPanel(box, bedroom, 1.107, 2.17, 0.043)
}

export function createPocket() {
  return slidingDoor(bathroom)
}

export function createBedroomPocket() {
  return slidingDoor(bedroom)
}

function slidingDoor({ x, parked, jamb, width, length }) {
  const center = parked + Math.sign(parked - jamb) * length / 2
  const low = Math.min(parked, jamb), high = Math.max(parked, jamb)
  const obstacle = { x, z: center, w: width, d: length }
  let open = true, progress = 0, offset = 0

  function occupied(point, reach) {
    if (Array.isArray(point)) {
      for (let i = 0; i < point.length; i++) if (occupied(point[i], reach)) return true
      return false
    }
    return point && Math.abs(point.x - x) < reach - 1e-8 &&
      point.z > low - reach && point.z < high + reach
  }

  function canToggle(player, cat) {
    // Leave enough room for any cat to finish crossing before closing.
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
    obstacle.z = center + offset
  }

  function nearby(player, cat) {
    const dx = x - player.x, dz = (parked + jamb) / 2 - player.z
    if (Math.abs(dz) >= 0.69 || Math.abs(dx) >= 1.18 || player.pitch >= 0.95) return false
    const d = Math.hypot(dx, dz)
    // Keep Open within reach while looking down at Loki's paws.
    return d < 1.18 &&
      (player.pitch > -0.95 || (!open && occupied(cat, 0.46))) &&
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
