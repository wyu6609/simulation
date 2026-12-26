import { bedroom } from './bedroomLayout.js'
import * as THREE from 'three'
import { staticRanges } from './staticRanges.js'
import { createSeatedDesk } from './deskSeat.js'
import { deskChair, seatedEyeOffset } from './navigation.js'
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
loungeWindow.max.x = bedroomDoorX

// Both rooms share one exterior draw. A box around all the glazing can
// cross the camera even when a solid partition hides the entire other
// window. Clip its X span by projecting the open jambs onto the glass.
// Allow the complete doorway during a slide and conservatively retain
// both windows while crossing a threshold or looking through the foyer.
function windowInSight(eye,frustum,inBedroom,throughBedroom) {
  if (Math.abs(eye.x-bedroomDoorX)<.11 || (eye.x>bedroomDoorX && !inBedroom)) return true
  let left = glass.min.x, right = glass.max.x
  const wall = bedroomDoorX
  const near = bedroomDoor.min.z, far = bedroomDoor.max.z
  if (inBedroom) left = wall
  else right = wall
  // At the near jamb, no ray through the doorway can reach the glass.
  // Beyond the far jamb, the doorway's projection has two finite edges.
  let gapLeft = Infinity, gapRight = -Infinity
  if (throughBedroom && eye.z>near) {
    const dx = wall-eye.x
    const a = wall+dx*(near-glass.max.z)/(eye.z-near)
    const b = eye.z>far ? wall+dx*(far-glass.min.z)/(eye.z-far) :
      inBedroom ? glass.min.x : glass.max.x
    gapLeft = Math.max(glass.min.x,Math.min(a,b))
    gapRight = Math.min(glass.max.x,Math.max(a,b))
  }
  // Bound the camera's rays on the glazing. Take the most permissive
  // height and depth independently for each plane so tilted views and
  // narrow slivers along either frame stay visible.
  let start = glass.min.x, end = glass.max.x
  for (const plane of frustum.planes) {
    const {x,y,z} = plane.normal
    const d = plane.constant+y*(y>0 ? glass.max.y : glass.min.y)+z*(z>0 ? glass.max.z : glass.min.z)+.005
    if (x>.0001) start = Math.max(start,-d/x)
    if (x<-.0001) end = Math.min(end,-d/x)
  }
  return start<=end && ((start<=right && end>=left) ||
    (gapLeft<=gapRight && start<=gapRight && end>=gapLeft))
}
// Includes the swivelling chair, both monitors, the tower and the slings.
const workstation = new THREE.Box3(new THREE.Vector3(-1.4, -0.1, -0.1), new THREE.Vector3(1.6, 2.1, 2.2))

// A wide frustum can include the kitchen door and the desk even
// when every ray to the desk hits the wall. Project the jambs past the wall,
// keeping the widest span over the full depth of the object.
function throughOpening(eye, box, gap) {
  const wall = (gap.min.x + gap.max.x) / 2
  const dx = wall - eye.x
  // Cast in either direction. Keep the whole threshold and any trim
  // straddling the partition, even when looking into a room from the hall.
  if (Math.abs(dx) < .1 || (dx > 0 ? box.min.x < gap.max.x : box.max.x > wall)) return true
  const a = (box.min.x - wall) / dx
  const b = (box.max.x - wall) / dx
  const left = gap.min.z - eye.z, right = gap.max.z - eye.z
  return box.max.z >= gap.min.z + Math.min(left * a, left * b) &&
    box.min.z <= gap.max.z + Math.max(right * a, right * b)
}

// Reject objects below the window sill or completely hidden behind the
// desktop. Bound the rays through the entire box, including its far edge.
const fringe = new THREE.Box3()
export function belowDesk(eye, { min, max }, frustum) {
  if (eye.y <= 0.76 || max.y >= 0.76 || max.z >= eye.z) return false
  const near = (eye.y - 0.76) / (eye.y - min.y)
  const far = (eye.y - 0.76) / (eye.y - max.y)
  const back = eye.z + far * (min.z - eye.z)
  const front = eye.z + near * (max.z - eye.z)
  if (back < 0.19) return false
  const left = min.x - eye.x, right = max.x - eye.x
  const x0 = eye.x + Math.min(near * left, far * left)
  const x1 = eye.x + Math.max(near * right, far * right)
  if (x0 <= -1.04 || x1 >= 1.04) return false
  if (front <= 1.01) return true
  // From the chair, rays to the bottom of the tower can miss the desk
  // but pass below the viewport. Check the entire exposed strip on the
  // top plane, then on the underside of the rounded front edge.
  if (!frustum || eye.y < 0.83) return false
  fringe.min.set(x0, 0.76, 1.01)
  fringe.max.set(x1, 0.76, front)
  if (!frustum.intersectsBox(fringe)) return true
  if (max.y >= 0.715 || min.z < 0.19 || min.x < -1.04 || max.x > 1.04) return false
  fringe.min.set(Math.min(min.x, x0), 0.715, 1.01)
  fringe.max.set(Math.max(max.x, x1), 0.715, front)
  return !frustum.intersectsBox(fringe)
}

// A long promenade can straddle several frustum planes even when the
// visible segment is fully behind the desk. Bound the section between
// the side planes before projecting it onto the desktop and window sill.
// Each plane keeps the most permissive corner of the other two axes.
const clipped = new THREE.Box3()
export function waterfrontVisible(eye, bounds, frustum) {
  if (!frustum.intersectsBox(bounds)) return false
  const { min, max } = clipped.copy(bounds)
  // At z=0 the highest point in a low section must clear the sill.
  // Solving for z trims even a courtyard whose near edge is behind us.
  if (eye.y > .13 && eye.z > 0 && max.y < 0) {
    const limit = eye.z * (max.y - .13) / (eye.y - .13)
    if (min.z > limit) return false
    max.z = Math.min(max.z, limit)
  }
  for (const plane of frustum.planes) {
    const { x, y, z } = plane.normal
    const d = plane.constant + y*(y > 0 ? max.y : min.y) + .005
    if (Math.abs(x) > .0001) {
      const edge = -(d + z*(z > 0 ? max.z : min.z))/x
      if (x > 0) min.x = Math.max(min.x,edge)
      else max.x = Math.min(max.x,edge)
    }
    if (Math.abs(z) > .0001) {
      const edge = -(d + x*(x > 0 ? max.x : min.x))/z
      if (z > 0) min.z = Math.max(min.z,edge)
      else max.z = Math.min(max.z,edge)
    }
    if (max.x < min.x || max.z < min.z) return false
  }
  return !belowDesk(eye,clipped,frustum)
}

// Use the solid hall-side jamb, not the sliding door panel. The hands
// can reach the keys behind this jamb while the face is fully hidden.
const jamb = opening(bathroomDoorX - .06, 5.46, 6.52)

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

// Group the desk sides by their angle from the seated player. This only
// chooses index order. Culling always uses the current camera and full
// bounds, including while walking or looking in a mirror.
function deskAngle({ min, max }) {
  return Math.max(min.x - deskChair.x, deskChair.x - max.x, 0) / (deskChair.z - seatedEyeOffset - min.z)
}
// Only reorder opaque index blocks. Group the fixtures along each
// room's long axis so a narrow view can drop an entire run of cabinets
// or the far end of the bathroom without submitting a second draw.
const orderByRoom = new Map([
  // The desk's left edge is the last sliver in view on the way to
  // the window. Keep its index blocks together instead of pairing them
  // with the opposite side of the desk at the same viewing angle.
  ['Desk', box => box.min.x],
  ['Desk hammocks', deskAngle],
  ['Bedroom', box => Number(box.min.z > 3.4)],
  ['Bathroom', box => box.min.z + box.max.z],
  ['Kitchen', box => box.min.x],
  ['Lounge', box => box.max.z],
  ['Window frame', box => box.min.x + box.max.x],
])

// The print panes span multiple rooms in one instanced draw. Their union
// sphere covers most of the apartment. Test the fixed instances separately
// but leave their index order and transparent sorting unchanged.
function printBounds(mesh) {
  if (!mesh) return []
  const matrix = new THREE.Matrix4()
  const bounds = []
  mesh.updateWorldMatrix(true, false)
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix)
    matrix.premultiply(mesh.matrixWorld)
    bounds.push(mesh.geometry.boundingBox.clone().applyMatrix4(matrix).expandByScalar(.0001))
  }
  return bounds
}

export function createVisibility(scene, desk, exterior, pocket, cats = [], bedroomPocket) {
  const structure = scene.getObjectByName('Apartment')
  const groups = [...structure.children, ...desk.solids, ...(desk.lights ?? [])]
  // These batches span all rooms. The shell is also a parent, so it must
  // remain visible when only a child intersects the camera.
  // The floor runs in strips from one side of the apartment to the other.
  // Each desk contact patch is two triangles. The distant laptop patch
  // should not keep the entire desk in the kitchen view.
  const shared = [
    [structure], [scene.getObjectByName('Light fixtures'), 24], [scene.getObjectByName('Contact shadows'), 24],
    [scene.getObjectByName('Walnut floor'), 12], [scene.getObjectByName('Desk shadows'), 2],
  ].filter(([mesh]) => mesh?.geometry?.attributes?.position)
    .map(([mesh, span]) => ({ mesh, trim: staticRanges(mesh.geometry, undefined, span) }))
  const hallDecor = scene.getObjectByName('Hallway runner and landscape')
  const hallBounds = hallDecor && new THREE.Box3().setFromObject(hallDecor).expandByScalar(.0001)
  const prints = scene.getObjectByName('Framed print glazing')
  const panels = printBounds(prints)
  const blinds = scene.getObjectByName('Gathered window blinds')
  const blindBounds = blinds && new THREE.Box3().setFromObject(blinds).expandByScalar(.0001)
  const laptop = scene.getObjectByName('Laptop labels')
  const laptopBounds = laptop && new THREE.Box3().setFromObject(laptop).expandByScalar(.0001)
  // These batches are baked in world coordinates, including the light
  // strips in the PC. Never trim articulated props or the shadow bake.
  const ranges = new Map()
  for (const mesh of groups) {
    const g = mesh.geometry
    // Keep the island top and the counters either side of the stove in
    // one draw without submitting a clearcoat shader for the gaps.
    if (mesh.name === 'Granite counters') {
      ranges.set(g, staticRanges(g, undefined, 12))
    } else if ((g.index?.count ?? g.attributes?.position.count) > 3000) {
      ranges.set(g, staticRanges(g, orderByRoom.get(mesh.name)))
    }
  }
  const seatedDesk = desk.touch && createSeatedDesk(desk, ranges, deskAngle)
  // Textured panels, the PC internals and moving chair are separate from the
  // baked furniture. Restore only the groups hidden by the preceding pass.
  const deskParts = desk.details ?? []
  const chassis = desk.glass?.parent
  const chassisBounds = chassis && new THREE.Box3().setFromObject(chassis)
  // The keyboard decals, displays and case vents have thin, fixed bounds.
  // Their default spheres can straddle the view long after a pan hides them.
  // Only the chair swivels, and the fan blades turn in the vertex shader.
  const deskLeaves = []
  if (desk.touch) for (const part of deskParts) {
    if (part === desk.seat) continue
    part.updateWorldMatrix(true, true)
    part.traverse(mesh => {
      if (!mesh.isMesh || mesh.children.length || !mesh.frustumCulled ||
          mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.morphTargetInfluences) return
      const box = new THREE.Box3().setFromObject(mesh).expandByScalar(.0001)
      deskLeaves.push({ part, mesh, box, visible: true })
    })
  }
  const hidden = []
  const buildings = exterior.userData.buildings || []
  const weatherLayer = scene.getObjectByName('Window weather')
  const bedroomMesh = scene.getObjectByName('Bedroom')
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
  const freeCats = cats.filter(cat => !cat.hammock)
  const catBounds = new THREE.Box3()
  // A grounded walk or sit fits in a 44 cm radius from the paws,
  // including the tail. Keep the larger envelope for jumps and transitions.
  const stride = new THREE.Vector3(.88, .60, .88)
  const rise = new THREE.Vector3(0, .25, 0)
  const reach = new THREE.Vector3(1.2, 1.6, 1.2)
  const trays = scene.getObjectByName('Litter trays')
  const companion = scene.getObjectByName('Companion')
  // The vanity sees the keyboard through a narrow doorway. A glimpse
  // of the hands should not submit the entire seated figure. Test the
  // live pose after matrix propagation and before the renderer walks it.
  // As with desk details, the next camera restores the temporary mask.
  let maskPose = false, parts
  const limb = new THREE.Sphere()
  function afterPose() {
    if (!maskPose || !companion.children.length) return
    const dx = eye.x - (bathroomDoorX - .06)
    if (dx <= .1) return
    const low = eye.z - jamb.min.z, high = eye.z - jamb.max.z
    const l = Math.sqrt(dx*dx + low*low), h = Math.sqrt(dx*dx + high*high)
    // Hair follows two bones, so its undeformed sphere is insufficient.
    parts ??= companion.getObjectsByProperty('isMesh', true)
    for (let i = 0; i < parts.length; i++) {
      const mesh = parts[i]
      if (!mesh.visible || mesh.isSkinnedMesh) continue
      const g = mesh.geometry
      if (!g.boundingSphere) g.computeBoundingSphere()
      limb.copy(g.boundingSphere).applyMatrix4(mesh.matrixWorld)
      const x = limb.center.x - eye.x, z = (limb.center.z - eye.z) * dx
      const r = limb.radius + .01 // expression and finger morphs
      if (z - x * low >= -r * l && z - x * high <= r * h) continue
      mesh.visible = false
      hidden.push(mesh)
    }
  }
  const frustum = new THREE.Frustum()
  const shoreFrustum = new THREE.Frustum()
  const shoreView = new THREE.Matrix4(), shoreEye = new THREE.Vector3()
  let shoreCount = -1
  const vp = new THREE.Matrix4()
  const staticView = new THREE.Matrix4(), staticEye = new THREE.Vector3()
  let staticFlags = -1
  const eye = new THREE.Vector3()
  const inView = box => frustum.intersectsBox(box) && !belowDesk(eye, box, frustum)
  // Filter whole batches and their smaller draw ranges with the same
  // doorway test. Keep the threshold open for movement in either direction.
  let gap, inBathroom, inLanding
  const throughDoors = box => !gap || (throughOpening(eye, box, gap) &&
    (!inBathroom || throughOpening(eye, box, bathroomDoor)))
  const loungeView = box => inView(box) && throughDoors(box)
  const bedroomView = box => inView(box) && throughOpening(eye, box, bedroomDoor)
  const bathroomView = box => inView(box) && throughOpening(eye, box, bathroomDoor) &&
    (inLanding || eye.x >= foyer.min.x || throughOpening(eye, box, foyer))

  // The wide seated panorama supplies its own frustum for every refresh.
  // In that path the narrow eye need not update the shoreline batches.
  function updateShore() {
    // Only the fixed shoreline bounds depend solely on the eye and
    // projection. Doors, actors and the window test stay live above.
    if (exterior.visible && (shoreCount !== buildings.length || !shoreView.equals(vp) || !shoreEye.equals(eye))) {
      shoreView.copy(vp)
      shoreEye.copy(eye)
      shoreCount = buildings.length
      // Share the window's sight lines, never the 48 m interior far clip.
      // Plane 4 is Three's normalized far plane. Extend the copy to match
      // the Hudson camera without changing indoor or mirror visibility.
      const far = shoreFrustum.copy(frustum).planes[4]
      far.constant = 16000 - far.normal.dot(eye)
      for (const block of buildings) {
        block.visible = waterfrontVisible(eye, block.boundingBox, shoreFrustum)
        if (!block.visible || !block.isGroup) continue
        for (const part of block.children) {
          const bounds = part.userData.shoreBounds
          if (bounds) part.visible = waterfrontVisible(eye, bounds, shoreFrustum)
        }
      }
    }
  }

  // Positions are already baked into world coordinates. Check the tighter
  // boxes here since the default spheres span several rooms on long meshes.
  function apply(camera, baking = false, reflected = false, deferShore = false) {
    while (hidden.length) hidden.pop().visible = true
    camera.updateMatrixWorld()
    eye.copy(camera.position)
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const { x, z } = camera.position
    // The reflected eye is behind the glass. Its virtual coordinates may
    // fall behind a bedroom wall even though the glass is in the bathroom.
    const inBedroom = !reflected && x > 3.55 && z < 4.29
    inBathroom = reflected || (x > bathroomDoorX + 0.1 && z > 4.29)
    gap = inBedroom ? bedroomDoor : reflected || x > foyer.max.x ? foyer : null
    const throughBedroom = !bedroomPocket?.closed && frustum.intersectsBox(bedroomDoor)
    const throughBath = !pocket?.closed && frustum.intersectsBox(bathroomDoor)
    const throughFoyer = frustum.intersectsBox(foyer)
    // The back walls separate the hall from the bedroom and the entry
    // landing from the kitchen even when both pocket doors are open.
    const behindKitchen = z > layout.kitchenBack + 0.12 && x < foyer.min.x
    // The wide entry landing is beyond the kitchen return, not behind
    // the lounge-to-foyer partition. Rays from the shoe closet can reach
    // the bathroom directly through its jamb, without crossing that gap.
    inLanding = z > layout.kitchenBack + .12 && z <= layout.exitWall + .01 &&
      x >= layout.landingLeft - layout.closetDepth && x <= layout.landingRight + .01
    const lounge = !behindKitchen && (!inBedroom || throughBedroom) && (!inBathroom || throughBath) &&
      (x < 3.55 || inBedroom || throughFoyer)
    const seeBed = !inBathroom && !behindKitchen &&
      ((x >= bedroomDoor.min.x && z <= bedroom.back + 0.12) || (x <= bedroomDoor.max.x && throughBedroom))
    // Sight lines in either mirror start inside the bathroom, even when
    // the cabinet's reflected eye lands outside the doorway.
    const seeBath = reflected || (!inBedroom && (x >= bathroomDoorX - 0.1 || throughBath) && (inLanding || x >= 3.35 || throughFoyer))
    if (tub) tub.visible = baking || seeBath
    if (cabinet) cabinet.visible = baking || seeBath
    if (refrigerator) refrigerator.visible = baking || (lounge && loungeView(refrigeratorBounds))
    // Both the laundry and bathroom openings are in the same wall.
    if (laundry) laundry.visible = baking || (!inBedroom && !inBathroom &&
      (x >= 3.35 || z >= layout.kitchenBack || throughFoyer) && frustum.intersectsBox(laundryBounds))
    // The shoe closet is recessed beyond the kitchen's solid return.
    if (closet) closet.visible = !inBedroom && (!inBathroom || throughBath) &&
      (x >= 3.4 || z >= layout.kitchenBack) && frustum.intersectsBox(closetBounds)
    const deskInView = baking || (lounge && loungeView(workstation))
    // Each pass leaves its static draw ranges on the meshes. An unchanged
    // stationary camera can reuse them. A mirror, door, shadow bake, resize
    // or even a small change in the view invalidates this one-entry cache.
    const seated = seatedDesk && seatedDesk(eye, camera.isPerspectiveCamera && !baking && !reflected && (scene.userData.tier === 0 || (scene.userData.tier === 1 && scene.userData.seatedWindow)))
    const flags = +baking | (+reflected << 1) | (+throughBedroom << 2) | (+throughBath << 3) | (seated << 4)
    const changed = flags !== staticFlags || !staticView.equals(vp) || !staticEye.equals(eye)
    if (changed) {
      staticView.copy(vp)
      staticEye.copy(eye)
      staticFlags = flags
      if (prints) prints.visible = baking || panels.some(inView)
      if (hallDecor) hallDecor.visible = baking || inView(hallBounds)
      if (blinds) blinds.visible = baking || inView(blindBounds)
      if (laptop) laptop.visible = baking || (lounge && loungeView(laptopBounds))
    }
    if (changed) for (const { mesh, trim } of shared) {
      if (baking) mesh.geometry.setDrawRange(0, Infinity)
      const visible = baking || trim(inView)
      if (mesh !== structure) mesh.visible = visible
      else if (!visible) mesh.geometry.setDrawRange(0, 0)
    }
    for (const part of deskParts) {
      if (part.visible && (!deskInView || (!baking && part === chassis && !inView(chassisBounds)))) {
        part.visible = false
        hidden.push(part)
      }
    }
    if (seated && deskInView) for (let i = 0; i < deskLeaves.length; i++) {
      const leaf = deskLeaves[i]
      if (changed) leaf.visible = !leaf.part.visible || inView(leaf.box)
      if (!leaf.visible && leaf.mesh.visible) {
        leaf.mesh.visible = false
        hidden.push(leaf.mesh)
      }
    }
    for (const { cat, center } of hammocks) {
      cat.root.visible = cat.held || cat.returning || (lounge && (cat.reacting || (deskInView && hammockInView(frustum, center))))
    }
    // Classify roaming cats by their current bounds, never their home.
    // Keep nearby rigs ready for pickup, including just behind the eye.
    for (const cat of freeCats) {
      const root = cat.root
      const ground = cat.canCarry && Math.abs(root.rotation.x) < .001
      const box = catBounds.setFromCenterAndSize(root.position, ground ? stride : reach)
      if (ground) box.translate(rise)
      const nearby = (root.position.x - x) ** 2 + (root.position.z - z) ** 2 < 1.5 ** 2
      const roomVisible = box.max.x < foyer.min.x && box.max.z < layout.kitchenBack ? lounge && throughDoors(box) :
        box.min.x > bedroomDoor.max.x && box.max.z < bedroom.back ? seeBed :
        box.min.x > bathroomDoor.max.x && box.max.z < layout.bathBack && box.min.z > bedroom.back + 0.12 ? seeBath : true
      root.visible = baking || cat.held || cat.returning || cat.reacting ||
        (roomVisible && (nearby || frustum.intersectsBox(box)))
    }
    const seeStation = !inBedroom && (!inBathroom || throughBath) && (x >= 3.35 || z >= layout.kitchenBack || throughFoyer)
    if (changed) for (const mesh of groups) {
      const inBath = mesh === bathroom || mesh === trays
      const visible = mesh === station ? seeStation : mesh === bedroomMesh ? seeBed : inBath ? seeBath : lounge
      const test = inBath ? (inBathroom ? inView : bathroomView) :
        mesh === bedroomMesh ? (inBedroom ? inView : bedroomView) :
        gap && mesh !== station ? loungeView : inView
      const box = mesh.geometry.boundingBox
      const trim = ranges.get(mesh.geometry)
      if (baking && trim) mesh.geometry.setDrawRange(0, Infinity)
      mesh.visible = baking || (visible && test(box))
      // The bedroom batch also parents its articulated desk. Keep that
      // transform reachable if the whole static batch misses the view.
      if (!baking && mesh.visible && trim && !trim(test)) {
        if (mesh.children?.length) mesh.geometry.setDrawRange(0, 0)
        else mesh.visible = false
      }
    }
    if (companion) companion.visible = lounge && loungeView(seat) &&
      (!reflected || baking || throughOpening(eye, seat, jamb))
    maskPose = reflected && !baking && companion?.visible
    exterior.visible = (lounge || inBedroom) && frustum.intersectsBox(glass) &&
      (inBedroom || throughDoors(loungeWindow)) &&
      (reflected || windowInSight(eye,frustum,inBedroom,throughBedroom))
    if (weatherLayer) weatherLayer.visible = exterior.visible
    if (!deferShore || baking || reflected) updateShore()
    return frustum
  }
  const blockers = [structure, ...structure.children, ...desk.solids]
  if (desk.cushion) blockers.push(desk.base, desk.cushion)
  return { apply, blockers, afterPose, updateShore }
}
