import * as THREE from 'three'
import { islandSeat } from './island.js'
import { bathroomDoorX, bedroomDoorX } from './pocket.js'

// Use openings slightly wider than the trim. A camera in the threshold
// must see both sides, including at the near plane and on wider phones.
function opening(x, start, end) {
  return new THREE.Box3(new THREE.Vector3(x - 0.1, -0.06, start), new THREE.Vector3(x + 0.1, 2.32, end))
}
const bedroomDoor = opening(bedroomDoorX, 2.2, 3.6)
const foyer = opening(3.45, 4.56, 6.44)
const bathroomDoor = opening(bathroomDoorX, 5.4, 6.56)
const glass = new THREE.Box3(new THREE.Vector3(-3.48, -0.03, -0.08), new THREE.Vector3(7, 2.9, 0.08))
// Bound the seated rig including the typing hands, head turn and loose hair.
const seat = new THREE.Box3(new THREE.Vector3(-0.36, -0.64, -0.29), new THREE.Vector3(0.36, 0.84, 0.76))
seat.translate(islandSeat)

export function createVisibility(scene, desk, exterior, pocket, cats = [], bedroomPocket) {
  const structure = scene.getObjectByName('Apartment')
  const groups = [...structure.children, ...desk.solids]
  const buildings = exterior.userData.buildings || []
  const bedroom = scene.getObjectByName('Bedroom')
  const bathroom = scene.getObjectByName('Bathroom')
  const tub = scene.getObjectByName('Tub slider')
  const cabinet = scene.getObjectByName('Medicine cabinet')
  // The tighter resting bounds only apply while a cat is in its hammock.
  const hammocks = cats.filter(cat => cat.hammock).map(cat => ({
    cat,
    bounds: new THREE.Box3(new THREE.Vector3(-0.32, -0.08, -0.23), new THREE.Vector3(0.32, 0.36, 0.32))
      .translate(cat.root.position),
  }))
  const trays = scene.getObjectByName('Litter trays')
  const companion = scene.getObjectByName('Companion')
  const frustum = new THREE.Frustum()
  const vp = new THREE.Matrix4()

  // Positions are already baked into world coordinates. Check the tighter
  // boxes here since the default spheres span several rooms on long meshes.
  function apply(camera, baking = false, reflected = false) {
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
    for (const { cat, bounds } of hammocks) {
      cat.root.visible = cat.held || cat.returning || (lounge && (cat.reacting || frustum.intersectsBox(bounds)))
    }
    for (const mesh of groups) {
      const visible = mesh === bedroom ? seeBed : mesh === bathroom || mesh === trays ? seeBath : lounge
      mesh.visible = baking || (visible && frustum.intersectsBox(mesh.geometry.boundingBox))
    }
    if (companion) companion.visible = lounge && frustum.intersectsBox(seat)
    exterior.visible = (lounge || inBedroom) && frustum.intersectsBox(glass)
    if (exterior.visible) {
      for (const block of buildings) block.visible = frustum.intersectsBox(block.boundingBox)
    }
    return frustum
  }
  const blockers = [structure, ...groups]
  if (desk.cushion) blockers.push(desk.base, desk.cushion)
  return { apply, blockers }
}
