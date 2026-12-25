import { bed, bedroom } from './bedroomLayout.js'
import { layout } from './entryLayout.js'
import { bathroomDoorX, bedroomDoorX } from './pocket.js'

const clamp = value => Math.max(0, Math.min(1, value))

// Match the tiled bath and the footprint of the wool rug under the bed.
function onTile(x, z) {
  return x >= bathroomDoorX && z >= 4.35 && z <= layout.bathBack
}

export function footfall({ x, z }, pace = 1, variation = Math.random(), garage = false) {
  const onRug = !garage && Math.abs(x - bed.x) <= 1.58 && Math.abs(z - (bed.z - 0.6)) <= 1.05
  const surface = garage ? 'concrete' : onRug ? 'rug' : onTile(x, z) ? 'tile' : 'wood'
  const weight = surface === 'rug' ? 0.65 : 1
  // Keep the original four recordings in contact order. Light steps have
  // less weight and each landing varies by less than a semitone.
  return {
    surface,
    level: weight * (0.68 + 0.27 * pace + 0.05 * variation),
    rate: 0.96 + 0.02 * pace + 0.04 * variation,
  }
}

// Both rooms have their own broad bank of windows at z = 0. Crossfade
// their centres through the open bedroom doorway as the listener crosses.
export function windowAcoustics({ x, z }, yaw, bathDoor, bedroomDoor) {
  const front = z <= bedroom.back
  const mix = front ? clamp(0.5 + (x - bedroomDoorX) / 1.6) : 0
  const center = mix * (bedroom.left + bedroom.right) / 2
  let dx = (center - x) * 0.45, dz = -z
  let level = 1, cutoff = 9600 - 4400 * clamp((z - 1) / 5)
  if (onTile(x, z)) {
    // In the bath the sound arrives through the opening into the hall.
    const shut = clamp(Math.abs(bathDoor?.offset ?? 0) / 0.9375)
    dx = bathroomDoorX - x
    dz = 5.99 - z
    level = 0.69 - 0.35 * shut
    cutoff = 1900 - 1280 * shut
  } else if (!front) {
    const hall = Math.max(clamp(x - 3), clamp((z - layout.kitchenBack) / 1.5))
    level -= 0.2 * hall
    cutoff -= 2200 * hall
  } else {
    // Closing this door removes only the spill from the adjacent windows.
    const near = clamp(1 - Math.hypot(x - bedroomDoorX, z - 2.9) / 2.4)
    const shut = clamp((bedroomDoor?.offset ?? 0) / 1.168)
    level -= 0.13 * near * shut
    cutoff -= 2300 * near * shut
  }
  // Project onto the listener's right axis. A wide source stays audible
  // in both ears even when looking directly along the glass.
  const side = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(1, Math.hypot(dx, dz))
  return { level, cutoff, pan: 0.32 * side }
}
