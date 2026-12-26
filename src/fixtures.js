import { bedroom, bed, bedside } from './bedroomLayout.js'
import { Sphere, Vector3 } from 'three'

// Use the actual shade/plate centers for both taps and keyboard interaction.
// Restrict each target to its side of the room partition.
const lights = [
  ['bedLeft', bed.x - bedside.offset, bedside.height, bedside.z, 0.212, 'lamp'],
  ['bedRight', bed.x + bedside.offset, bedside.height, bedside.z, 0.212, 'lamp'],
  ['reading', -3.111, 1.552, 4.91, 0.259, 'lamp'],
  ['kitchen', 3.373, 1.212, 6.639, 0.106, 'kitchen lights'],
  ['bath', 5.054, 1.175, 5.319, 0.106, 'bathroom lights'],
]

function reachable(name, x, z) {
  if (name === 'kitchen') return x > 1.9 && x < 3.4 && z > 5.24 && z < 6.94
  if (name === 'bath') return x > 5.02 && z > 5.17
  if (name === 'reading') return x < -1.65 && z > 3.56
  return z < bedroom.back && (name === 'bedLeft' ? x < bed.x - bed.w / 2 : x > bed.x + bed.w / 2)
}

// Record only the vertices that receive light from a switchable fixture.
// A toggle changes the baked spill, shade and wall halo in the existing
// batches. No new lights, animation loop or per-frame buffer uploads.
export function createFixtures() {
  let revision = 0
  const switches = new Map()
  for (const [name, x, y, z, radius, label] of lights) {
    const sphere = new Sphere(new Vector3(x, y, z), radius)
    const action = (verb) => ({ id: 'lamp', name, label: verb + ' ' + label })
    switches.set(name, { name, sphere, on: true, offAction: action('Turn off'), onAction: action('Turn on'), parts: [] })
  }
  // The target list is fixed. Iterate the same live switch records on every walk.
  const targets = [...switches.values()]
  const isOn = name => switches.get(name).on
  function bind(name, attribute, changes) {
    const offsets = new Uint32Array(changes.length / 4)
    const on = new Float32Array(offsets.length * 3)
    const off = new Float32Array(on.length)
    for (let i = 0; i < offsets.length; i++) {
      const start = offsets[i] = changes[i * 4]
      for (let j = 0; j < 3; j++) {
        on[3 * i + j] = attribute.array[start + j]
        off[3 * i + j] = changes[i * 4 + j + 1]
      }
    }
    switches.get(name).parts.push({ attribute, offsets, on, off })
  }
  function toggle(name) {
    const light = switches.get(name)
    light.on = !light.on
    revision++
    for (const { attribute, offsets, on, off } of light.parts) {
      const values = light.on ? on : off
      for (let i = 0; i < offsets.length; i++) {
        const start = offsets[i]
        for (let j = 0; j < 3; j++) attribute.array[start + j] = values[i * 3 + j]
      }
      attribute.addUpdateRange(offsets[0], offsets.at(-1) + 3 - offsets[0])
      attribute.needsUpdate = true
    }
  }
  function nearby(player, ray) {
    const { x, y, z, yaw, pitch } = player
    for (let i = 0; i < targets.length; i++) {
      const light = targets[i]
      const { name, sphere } = light
      if (!reachable(name, x, z)) continue
      const p = sphere.center
      const dx = p.x - x, dy = p.y - y, dz = p.z - z
      const d = Math.hypot(dx, dy, dz)
      if (d > 1.58) continue
      if (ray) {
        if (!ray.intersectsSphere(sphere)) continue
      } else {
        const forward = -(dx * Math.sin(yaw) + dz * Math.cos(yaw))
        const aim = (forward * Math.cos(pitch) + dy * Math.sin(pitch)) / d
        if (aim < (sphere.radius < 0.15 ? 0.964 : 0.925)) continue
      }
      return light.on ? light.offAction : light.onAction
    }
    return null
  }
  return { isOn, bind, toggle, nearby, get revision() { return revision } }
}
