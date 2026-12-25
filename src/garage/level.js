import { prepareTransforms } from '../sceneTransforms.js'
import { parkedHybrid } from './startup.js'
import { parkingDetail } from './parkingDetail.js'
import * as THREE from 'three'
import { buildGarage } from './architecture.js'
import { buildNeighbors } from './neighbors.js'
import {
  allPanels, buildPresets, createMirrors, createPanels,
  makeBodyPaint, makePearl, makeWheels, panels, rig, studioMap,
} from './pearl.js'

const centerZ = -2.35
const turn = Math.PI/2 // Pearl's nose is -X. The parking aisle is +Z.
const labels = {
  frontLeft:'driver door', frontRight:'passenger door', rearLeft:'left rear door',
  rearRight:'right rear door', hood:'hood', hatch:'liftgate',
}

function lightBay(scene,renderer) {
  const map = studioMap()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const probe = pmrem.fromEquirectangular(map)
  scene.environment = probe.texture
  scene.environmentRotation.y = turn
  scene.environmentIntensity = .81
  map.dispose()
  pmrem.dispose()
  // Match the stock Pearl studio rig in the car's local coordinates.
  const key = new THREE.DirectionalLight(0xfffcf8,.89)
  const rim = new THREE.DirectionalLight(0xf7f9ff,.82)
  key.position.set(9,4.2,4)
  rim.position.set(-9,4.55,-4)
  scene.add(key,rim,new THREE.HemisphereLight(0xf4f6ff,0xd5d1cb,.51))
}

// Follow the actual swept door leaf with short collision segments. When a
// door opens beside the viewer, let it nudge them out of its path.
function doorStops(obstacles) {
  const leaves = []
  for (const name of allPanels) {
    const {axis,pivot,angle} = panels[name]
    if (axis!=='y') continue
    const sign = Math.sign(pivot[2])
    const length = name.startsWith('front') ? 1.04 : .91
    for (let i=1;i<=6;i++) {
      const box = {x:pivot[2], z:centerZ-pivot[0], w:.17, d:.17}
      obstacles.push(box)
      leaves.push({box,name,sign,pivot,angle,s:(i-.5)*length/6})
    }
  }
  return (positions,player) => {
    for (const {box,name,sign,pivot,angle,s} of leaves) {
      const a = (positions[name] || 0)*angle
      box.x = pivot[2]+sign*.04-s*Math.sin(a)
      box.z = centerZ-pivot[0]-s*Math.cos(a)
      if (Math.abs(player.x-box.x)<.285 && Math.abs(player.z-box.z)<.285)
        player.x = box.x+sign*.286
    }
  }
}

function panelPicker(vehicle,assembly,blockers,onChange) {
  const barriers = blockers.map(({x,z,w,d})=>new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(x,.91,z),new THREE.Vector3(w,1.82,d)))
  const prev = new THREE.Ray(), bounds = new THREE.Box3()
  const point = new THREE.Vector3()
  const meshes = []
  let result, valid = false
  function refresh() {
    valid = false
    meshes.length = 0
    vehicle.updateMatrixWorld(true)
    vehicle.traverseVisible(o=>{
      if (!o.isMesh || !o.material.visible || (!o.userData.plate && o.material.map?.isCanvasTexture)) return
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
      meshes.push(o)
    })
    bounds.setFromCenterAndSize(vehicle.position,new THREE.Vector3(4.5,5.8,7.2))
  }
  function pick(raycaster) {
    const {ray} = raycaster
    if (!ray.intersectBox(bounds,point) || point.distanceToSquared(ray.origin)>100) return null
    raycaster.far = 10
    // Intersect the painted panels themselves, including the moving plate
    // and handle. The closest opaque surface blocks the opposite door.
    const hit = raycaster.intersectObjects(meshes,false)[0]
    if (!hit) return null
    for (const barrier of barriers) {
      if (ray.intersectBox(barrier,point) && point.distanceTo(ray.origin)<hit.distance) return null
    }
    for (let node=hit?.object;node;node=node.parent) {
      const name = node.userData.panel
      if (!name) continue
      const open = !assembly.targets[name]
      return {
        label:(open ? 'Open ' : 'Close ')+labels[name],
        activate() {
          assembly.set(name,open)
          valid = false
          onChange()
        },
      }
    }
    return null
  }
  return {
    refresh,
    hit(raycaster) {
      if (!valid || !raycaster.ray.equals(prev)) {
        result = pick(raycaster)
        prev.copy(raycaster.ray)
        valid = true
      }
      return result
    },
  }
}

export function buildLevel(renderer,sound) {
  const scene = new THREE.Scene()
  scene.name = 'B1'
  scene.background = new THREE.Color(0x33383a)
  const room = buildGarage(scene)
  const neighbors = buildNeighbors(scene)
  // Freeze the shell and neighboring cars in place before adding Pearl.
  scene.updateMatrixWorld(true)
  scene.traverse(part => { part.matrixAutoUpdate = false })
  const beginTransforms = prepareTransforms(scene)
  const obstacles = [...room.obstacles,...neighbors.obstacles,{x:0,z:centerZ,w:1.91,d:4.62}]
  const stops = doorStops(obstacles)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const {body,updateDashboard} = makePearl()
  const vehicle = new THREE.Group()
  const preset = buildPresets[0]
  vehicle.name = preset.name
  vehicle.rotation.y = turn
  vehicle.position.z = centerZ
  vehicle.add(body,makeWheels())
  scene.add(vehicle)
  const pose = rig(body)
  const assembly = createPanels()
  const mirrors = createMirrors(body,scene,renderer)
  makeBodyPaint(body,mirrors.invalidate).setPaint(preset.build.paint)
  const ignition = parkedHybrid(scene,body,updateDashboard,room.floor,sound,reduced)
  let moving = false
  const detail = parkingDetail(vehicle)
  const blockers = [...room.obstacles.filter(o=>o.d>.55),...neighbors.obstacles]
  const picker = panelPicker(vehicle,assembly,blockers,()=>{
    moving = true
    sound.click()
  })
  lightBay(scene,renderer)
  function arrive() {
    ignition.start()
    assembly.closeImmediately(allPanels)
    pose(assembly.positions)
    moving = true
    picker.refresh()
  }
  function update(camera,player,dt) {
    if (moving) {
      moving = assembly.step(performance.now())
      pose(assembly.positions)
      stops(assembly.positions,player)
      camera.position.x = player.x
      picker.refresh()
    }
    detail(player)
    const angle = Math.atan2(player.x,player.z-centerZ)
    ignition.update(dt,angle,renderer.domElement.height)
  }
  function draw(camera,avatar) {
    beginTransforms()
    // Neutral at .93 is the stock paint calibration. Restore all renderer
    // settings on exit from the pass, even if a mirror capture fails.
    const tone = renderer.toneMapping, exposure = renderer.toneMappingExposure
    const shadow = renderer.shadowMap.needsUpdate
    try {
      renderer.toneMapping = THREE.NeutralToneMapping
      renderer.toneMappingExposure = .93
      renderer.shadowMap.needsUpdate = false
      // Pearl caches mirror captures by door pose. Keep the moving body
      // out of those snapshots, then render it normally in the main pass.
      const visible = avatar.visible
      avatar.visible = false
      try {
        mirrors.update(camera,assembly.positions,false,false,false)
      } finally {
        avatar.visible = visible
      }
      renderer.render(scene,camera)
    } finally {
      renderer.setRenderTarget(null)
      renderer.toneMapping = tone
      renderer.toneMappingExposure = exposure
      renderer.shadowMap.needsUpdate = shadow
    }
  }
  return { scene, obstacles, arrive, leave:ignition.stop, update, draw, hit:picker.hit, get moving() { return moving || ignition.starting } }
}
