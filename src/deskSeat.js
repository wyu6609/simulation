import { BufferAttribute, BufferGeometry, FrontSide, Vector3 } from 'three'
import { registerVariants } from './disposeRooms.js'
import { staticRanges } from './staticRanges.js'
import { deskChair, seatedEyeOffset } from './navigation.js'

// The chair lets the eye turn and tilt in place before it swivels. From
// that fixed point the facing of an opaque triangle never changes. Test
// the inset top and monitor planes too. The cone behind each is convex,
// so all three vertices must be behind the *same* surface to omit a face.
function hidden(x, y, z, eye, screen) {
  if (y < .759) {
    const t = (eye.y - .76) / (eye.y - y)
    const depth = eye.z + t * (z - eye.z)
    if (depth > .19 && depth < 1.01 && Math.abs(eye.x + t * (x - eye.x)) < 1.04) return 1
  }
  // The sides of the curved panel wrap towards the viewer. Use the
  // tangent at its centre, leaving the bezel and the outer edges intact.
  if (z < screen.z - .002) {
    const t = (eye.z - screen.z) / (eye.z - z)
    if (Math.abs(eye.x + t * (x - eye.x) - screen.x) < .435 &&
        Math.abs(eye.y + t * (y - eye.y) - screen.y) < .18) return 2
  }
  return 0
}

function seatedGeometry(full, eye, screen) {
  const { position } = full.attributes
  const p = position.array, ids = full.index.array
  const occluded = new Uint8Array(position.count)
  for (let i = 0; i < position.count; i++) {
    occluded[i] = hidden(p[i*3], p[i*3+1], p[i*3+2], eye, screen)
  }
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  const kept = new ids.constructor(ids.length)
  let count = 0
  for (let i = 0; i < ids.length; i += 3) {
    const x = ids[i], y = ids[i+1], z = ids[i+2]
    if (occluded[x] & occluded[y] & occluded[z]) continue
    a.fromArray(p, 3*x)
    b.fromArray(p, 3*y).sub(a)
    c.fromArray(p, 3*z).sub(a)
    // Keep grazing faces within a tenth of a millimetre of edge-on.
    const normal = b.cross(c)
    if (normal.dot(a.sub(eye)) > .0001 * normal.length()) continue
    kept[count++] = x
    kept[count++] = y
    kept[count++] = z
  }
  const seated = new BufferGeometry()
  for (const [name, attribute] of Object.entries(full.attributes)) seated.setAttribute(name, attribute)
  seated.boundingBox = full.boundingBox
  seated.boundingSphere = full.boundingSphere
  seated.setIndex(new BufferAttribute(kept.slice(0, count), 1))
  return seated
}

export function createSeatedDesk(desk, ranges, deskAngle) {
  const screen = desk.screen.getWorldPosition(new Vector3())
  const eye = new Vector3(deskChair.x, screen.y + .115, deskChair.z - seatedEyeOffset)
  const batches = desk.solids.filter(mesh => mesh.material.side === FrontSide &&
    (mesh.name === 'Desk' || mesh.name === 'Desk hammocks'))
    .map(mesh => ({ mesh, full: mesh.geometry }))
  let active = false
  return (position, eligible) => {
    const use = eligible && position.distanceToSquared(eye) < 1e-12
    if (active === use) return active
    active = use
    for (const batch of batches) {
      const { mesh, full } = batch
      if (!batch.seated) {
        // Sort the shorter index by angle so narrow phone views can
        // trim both sides of the desk without introducing extra draws.
        batch.seated = seatedGeometry(full, eye, screen)
        ranges.set(batch.seated, staticRanges(batch.seated, deskAngle, 6))
        registerVariants(mesh, full, batch.seated)
      }
      mesh.geometry = use ? batch.seated : full
    }
    return active
  }
}
