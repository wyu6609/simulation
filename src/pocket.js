// Both doors use their leading edge for drawing and collision. The bathroom
// slides out of the +Z wall, the bedroom out of the -Z wall behind the cat pole.
export const bathroomDoorX = 4.96
export const bedroomDoorX = 3.45
const bathroom = { x: bathroomDoorX, parked: 6.4075, jamb: 5.47, width: 0.12, length: 1.05 }
const bedroom = { x: bedroomDoorX, parked: 2.382, jamb: 3.55, width: 0.1, length: 1.32 }

export function drawPocket({ box }) {
  const { x, parked, length } = bathroom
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

export function drawBedroomPocket({ box }) {
  const { x, parked, length } = bedroom
  box(0xa76540, x, 1.107, parked - length / 2, 0.043, 2.17, length, 0.004)
  box(0x75422e, x, 1.107, parked - 0.009, 0.046, 2.17, 0.018, 0.002)
  // Matching teak veneers and recessed pulls fit between the two wall faces.
  const plank = (length - 0.018) / 7
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const z = parked - 0.018 - plank * (i + 0.5)
      box([0xae704b, 0xb0744d, 0xaa6743][i % 3], x + side * 0.022, 1.107, z, 0.002, 2.162, plank - 0.002)
    }
    box(0xd5a364, x + side * 0.025, 1.015, parked - 0.064, 0.006, 0.171, 0.049, 0.003)
    box(0x593730, x + side * 0.028, 1.015, parked - 0.064, 0.002, 0.139, 0.03)
  }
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
    return point && Math.abs(point.x - x) < reach - 1e-8 &&
      point.z > low - reach && point.z < high + reach
  }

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
    obstacle.z = center + offset
  }

  function nearby(player, cat) {
    const dx = x - player.x, dz = (parked + jamb) / 2 - player.z
    const d = Math.hypot(dx, dz)
    // Keep Open within reach while looking down at Bean's paws.
    const waiting = !open && occupied(cat, 0.46)
    return Math.abs(dz) < 0.69 && d < 1.18 && player.pitch < 0.95 &&
      (player.pitch > -0.95 || waiting) &&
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
