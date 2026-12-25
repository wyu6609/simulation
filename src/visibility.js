import { bedroom } from './bedroomLayout.js'
import * as THREE from 'three'
import { islandSeat } from './island.js'
import { layout } from './entryLayout.js'
import { bathroomDoorX, bedroomDoorX } from './pocket.js'

// Use openings slightly wider than the trim. A camera in the threshold
// must see both sides, including at the near plane and on wider phones.
function opening(x, start, end) {
  return new THREE.Box3(new THREE.Vector3(x - 0.1, -0.06, start), new THREE.Vector3(x + 0.1, 2.32, end))
}
const bedroomDoor = opening(bedroomDoorX, 2.2, 3.6)
const foyer = opening(3.45, 4.56, 6.44)
const bathroomDoor = opening(bathroomDoorX, 5.4, 6.56)
const glass = new THREE.Box3(new THREE.Vector3(-3.48, -0.03, -0.08), new THREE.Vector3(bedroom.right + 0.05, 2.9, 0.08))
const loungeWindow = glass.clone()
loungeWindow.max.x = 3.45
// Includes the swivelling chair, both monitors, the tower and the slings.
const workstation = new THREE.Box3(new THREE.Vector3(-1.4, -0.1, -0.1), new THREE.Vector3(1.6, 2.1, 2.2))

// A mirror's wide frustum can include the kitchen door and the desk even
// when every ray to the desk hits the wall. Project the jambs past the wall,
// keeping the widest span over the full depth of the object.
function throughOpening(eye, box, gap) {
  const wall = (gap.min.x + gap.max.x) / 2
  if (eye.x <= wall || box.max.x > wall) return true
  const near = (wall - box.max.x) / (eye.x - wall)
  const far = (wall - box.min.x) / (eye.x - wall)
  const left = gap.min.z - eye.z, right = gap.max.z - eye.z
  return box.max.z >= gap.min.z + Math.min(left * near, left * far) &&
    box.min.z <= gap.max.z + Math.max(right * near, right * far)
}
function inReflection(eye, box) {
  return throughOpening(eye, box, bathroomDoor) && throughOpening(eye, box, foyer)
}

// Reject objects below the window sill or completely hidden behind the
// desktop. Bound the rays through the entire box, including its far edge.
export function belowDesk(eye, { min, max }) {
  if (eye.y <= 0.76 || max.y >= 0.76 || max.z >= eye.z) return false
  const near = (eye.y - 0.76) / (eye.y - min.y)
  const far = (eye.y - 0.76) / (eye.y - max.y)
  const back = eye.z + far * (min.z - eye.z)
  const front = eye.z + near * (max.z - eye.z)
  if (back < 0.19 || front > 1.01) return false
  const left = min.x - eye.x, right = max.x - eye.x
  return eye.x + Math.min(near * left, far * left) > -1.04 &&
    eye.x + Math.max(near * right, far * right) < 1.04
}

function behindSill(eye, { min, max }) {
  if (max.z >= 0 || eye.z <= 0 || max.y >= 0) return false
  return eye.y + (max.y - eye.y) * eye.z / (eye.z - min.z) < 0.13
}
// Bound the seated rig including the typing hands, head turn and loose hair.
const seat = new THREE.Box3(new THREE.Vector3(-0.36, -0.64, -0.29), new THREE.Vector3(0.36, 0.84, 0.76))
seat.translate(islandSeat)

// A world-aligned box puts an empty corner over the desk in portrait.
// Fit both resting poses along the diagonal from the muzzle to the curled
// tail. Leave height for the brief sit-to-recline blend after landing.
const angle = -0.59
const along = new THREE.Vector3(0.305, 0, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle)
const across = new THREE.Vector3(0, 0, 0.27).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle)
const centerOffset = new THREE.Vector3(0.045, 0.19, 0.02).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle)
function hammockInView(frustum, center) {
  // Project the three half-axes onto each plane without allocating corners.
  for (const plane of frustum.planes) {
    const n = plane.normal
    const radius = Math.abs(n.dot(along)) + 0.27 * Math.abs(n.y) + Math.abs(n.dot(across))
    if (plane.distanceToPoint(center) < -radius) return false
  }
  return true
}

export function createVisibility(scene, desk, exterior, pocket, cats = [], bedroomPocket) {
  const structure = scene.getObjectByName('Apartment')
  const groups = [...structure.children, ...desk.solids]
  // Textured panels, the PC internals and moving chair are separate from the
  // baked furniture. Restore only the groups hidden by the preceding pass.
  const deskParts = desk.details ?? []
  const hidden = []
  const buildings = exterior.userData.buildings || []
  const bedroom = scene.getObjectByName('Bedroom')
  const bathroom = scene.getObjectByName('Bathroom')
  const tub = scene.getObjectByName('Tub slider')
  const cabinet = scene.getObjectByName('Medicine cabinet')
  const refrigerator = scene.getObjectByName('Refrigerator')
  const refrigeratorBounds = new THREE.Box3(new THREE.Vector3(-3.38, 0, 6.08), new THREE.Vector3(-2.25, 2.08, 7.61))
  const laundry = scene.getObjectByName('Laundry closet')
  const laundryBounds = new THREE.Box3(
    new THREE.Vector3(layout.landingRight - layout.laundrySweep, 0, layout.laundryZ - layout.laundryWidth / 2),
    new THREE.Vector3(layout.landingRight + 1.06, 2.34, layout.laundryZ + layout.laundryWidth / 2),
  )
  const station = scene.getObjectByName('Cat feeding station')
  const closet = scene.getObjectByName('Shoe closet')
  const closetBounds = new THREE.Box3(
    new THREE.Vector3(layout.landingLeft - layout.closetDepth, 0, layout.closetZ - 0.91),
    new THREE.Vector3(layout.landingLeft + 0.25, 2.35, layout.closetZ + 0.91),
  )
  // The tighter resting bounds only apply while a cat is in its hammock.
  const hammocks = cats.filter(cat => cat.hammock).map(cat => ({
    cat,
    center: centerOffset.clone().add(cat.home?.position ?? cat.root.position),
  }))
  const trays = scene.getObjectByName('Litter trays')
  const companion = scene.getObjectByName('Companion')
  const frustum = new THREE.Frustum()
  const vp = new THREE.Matrix4()

  // Positions are already baked into world coordinates. Check the tighter
  // boxes here since the default spheres span several rooms on long meshes.
  function apply(camera, baking = false, reflected = false) {
    while (hidden.length) hidden.pop().visible = true
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const { x, z } = camera.position
    // The reflected eye is behind the glass. Its virtual coordinates may
    // fall behind a bedroom wall even though the glass is in the bathroom.
    const inBedroom = !reflected && x > 3.55 && z < 4.29
    const inBathroom = reflected || (x > bathroomDoorX + 0.1 && z > 4.29)
    const throughBedroom = !bedroomPocket?.closed && frustum.intersectsBox(bedroomDoor)
    const throughBath = !pocket?.closed && frustum.intersectsBox(bathroomDoor)
    const throughFoyer = frustum.intersectsBox(foyer)
    const lounge = (!inBedroom || throughBedroom) && (!inBathroom || throughBath) &&
      (x < 3.55 || inBedroom || throughFoyer)
    const seeBed = !inBathroom && (x >= 3.35 || throughBedroom)
    // Sight lines in either mirror start inside the bathroom, even when
    // the cabinet's reflected eye lands outside the doorway.
    const seeBath = reflected || (!inBedroom && (x >= bathroomDoorX - 0.1 || throughBath) && (x >= 3.35 || throughFoyer))
    if (tub) tub.visible = baking || seeBath
    if (cabinet) cabinet.visible = baking || seeBath
    if (refrigerator) refrigerator.visible = baking || (lounge && frustum.intersectsBox(refrigeratorBounds))
    // Both the laundry and bathroom openings are in the same wall.
    if (laundry) laundry.visible = baking || (!inBedroom && !inBathroom &&
      (x >= 3.35 || z >= layout.kitchenBack || throughFoyer) && frustum.intersectsBox(laundryBounds))
    // The shoe closet is recessed beyond the kitchen's solid return.
    if (closet) closet.visible = !inBedroom && (!inBathroom || throughBath) &&
      (x >= 3.4 || z >= layout.kitchenBack) && frustum.intersectsBox(closetBounds)
    const deskInView = !reflected || baking || (lounge && inReflection(camera.position, workstation))
    if (!deskInView) {
      for (const part of deskParts) if (part.visible) {
        part.visible = false
        hidden.push(part)
      }
    }
    for (const { cat, center } of hammocks) {
      cat.root.visible = cat.held || cat.returning || (lounge && (cat.reacting || (deskInView && hammockInView(frustum, center))))
    }
    const seeStation = !inBedroom && (!inBathroom || throughBath) && (x >= 3.35 || z >= layout.kitchenBack || throughFoyer)
    for (const mesh of groups) {
      const visible = mesh === station ? seeStation : mesh === bedroom ? seeBed :
        mesh === bathroom || mesh === trays ? seeBath : lounge
      const box = mesh.geometry.boundingBox
      mesh.visible = baking || (visible && frustum.intersectsBox(box) && !belowDesk(camera.position, box) &&
        (!reflected || mesh === station || inReflection(camera.position, box)))
    }
    if (companion) companion.visible = lounge && frustum.intersectsBox(seat) && (!reflected || inReflection(camera.position, seat))
    exterior.visible = (lounge || inBedroom) && frustum.intersectsBox(glass) &&
      (!reflected || inReflection(camera.position, loungeWindow))
    if (exterior.visible) {
      for (const block of buildings) {
        const bounds = block.boundingBox
        block.visible = frustum.intersectsBox(bounds) &&
          !behindSill(camera.position, bounds) && !belowDesk(camera.position, bounds)
      }
    }
    return frustum
  }
  const blockers = [structure, ...groups]
  if (desk.cushion) blockers.push(desk.base, desk.cushion)
  return { apply, blockers }
}
