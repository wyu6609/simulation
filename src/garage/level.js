import { garageSight } from './visibility.js'
import { wheelBatches } from './wheelBatches.js'
import { makeAirMax } from '../player/airMax.js'
import { disposeRooms } from '../disposeRooms.js'
import { halfCanvas } from '../textureBudget.js'
import { prepareTransforms } from '../sceneTransforms.js'
import { parkedHybrid } from './startup.js'
import { garageRenderLod } from './renderLod.js'
import { readGarageLodCache,validGarageLodRecord } from './lodCache.js'
import { parkingDetail } from './parkingDetail.js'
import { parkedRuns, parkedRunTree, candidateRuns, runSize } from './parkedRuns.js'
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

function lightBay(scene,renderer,tier) {
  let probe, width
  // Half-float PMREM needs a renderable floating-point attachment. The
  // direct key, rim and ambient lights work even on WebGL2 without one.
  function update(tier) {
    const size = tier===0 ? 128 : tier===1 ? 256 : 512
    if (width===size || renderer.getContext().isContextLost()) return
    if (!renderer.extensions.has('EXT_color_buffer_float') &&
        !renderer.extensions.has('EXT_color_buffer_half_float')) return
    const map = studioMap(size)
    const pmrem = new THREE.PMREMGenerator(renderer)
    try {
      const next = pmrem.fromEquirectangular(map)
      scene.environment = next.texture
      probe?.dispose()
      probe = next
      width = size
    } finally {
      map.dispose()
      pmrem.dispose()
    }
  }
  scene.environmentRotation.y = turn
  scene.environmentIntensity = .81
  update(tier)
  // Match the stock Pearl studio rig in the car's local coordinates.
  const key = new THREE.DirectionalLight(0xfffcf8,.89)
  const rim = new THREE.DirectionalLight(0xf7f9ff,.82)
  key.position.set(9,4.2,4)
  rim.position.set(-9,4.55,-4)
  scene.add(key,rim,new THREE.HemisphereLight(0xf4f6ff,0xd5d1cb,.51))
  return {update,dispose() {
    scene.environment = null
    probe?.dispose()
    probe = width = undefined
  }}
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

export function panelPicker(vehicle,assembly,blockers,onChange) {
  const barriers = blockers.map(({x,z,w,d})=>new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(x,.91,z),new THREE.Vector3(w,1.82,d)))
  const prev = new THREE.Ray(), bounds = new THREE.Box3()
  const point = new THREE.Vector3(), extent = new THREE.Vector3(4.5,5.8,7.2)
  const meshes = [], candidates=[], branches=[]
  const local = new THREE.Ray()
  const transforms = new WeakMap()
  function transform(mesh) {
    const bounds = mesh.geometry.boundingBox, world = mesh.matrixWorld
    let entry = transforms.get(mesh)
    if (!entry) {
      entry = { world: new THREE.Matrix4(), inverse: new THREE.Matrix4(),
        bounds: new THREE.Box3(), worldBounds: new THREE.Box3(), boundable: false }
      transforms.set(mesh, entry)
    }
    if (!entry.world.equals(world) || !entry.bounds.equals(bounds)) {
      entry.world.copy(world)
      entry.bounds.copy(bounds)
      entry.inverse.copy(world).invert()
      const determinant = world.determinant()
      entry.boundable = Number.isFinite(determinant) && Math.abs(determinant) > 1e-12
      // The world AABB is only a broad phase. The exact local test below
      // still decides triangle intersections. Pad against roundoff.
      entry.worldBounds.copy(bounds).applyMatrix4(world).expandByScalar(.00001)
    }
    return entry
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  // A given panel can only have two actions. Reuse them on pointer moves.
  const actions = new Map()
  for (const name of allPanels) {
    actions.set(name,[false,true].map(open=>({
      label:(open ? 'Open ' : 'Close ')+labels[name],
      activate() {
        assembly.set(name,open)
        valid = false
        onChange()
      },
    })))
  }
  let result, valid = false
  function collect(o) {
    if (!o.isMesh || o.userData.distantTrim || !o.material.visible || (!o.userData.plate && o.material.map?.isCanvasTexture)) return
    parkedRuns(o.geometry)
    parkedRunTree(o.geometry)
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
    meshes.push(o)
  }
  function refresh() {
    valid = false
    meshes.length = 0
    vehicle.updateMatrixWorld(true)
    vehicle.traverseVisible(collect)
    bounds.setFromCenterAndSize(vehicle.position,extent)
  }
  function pick(raycaster) {
    const {ray} = raycaster
    if (!ray.intersectBox(bounds,point) || point.distanceToSquared(ray.origin)>100) return null
    // Match Mesh.raycast for these rigid, single-material surfaces, but
    // stop at the closest hit without allocating UVs, faces or hit lists.
    // The hidden high-res source remains the picking surface at every LOD.
    let hit, distanceSq = 100
    for (const mesh of meshes) {
      const g = mesh.geometry, boxes = parkedRuns(g)
      const entry = transform(mesh)
      if (entry.boundable) {
        if (!ray.intersectBox(entry.worldBounds, point)) continue
        // A hit at the near face is a lower bound, unless the ray starts
        // inside this box (Three then returns its exit point).
        if (!entry.worldBounds.containsPoint(ray.origin) && point.distanceToSquared(ray.origin)>distanceSq) continue
      }
      local.copy(ray).applyMatrix4(entry.inverse)
      if (!local.intersectsBox(g.boundingBox)) continue
      const pos = g.attributes.position, index = g.index?.array, side = mesh.material.side
      candidateRuns(g,local,candidates,branches)
      for (let j=0;j<candidates.length;j++) {
        const i=candidates[j]
        const end = boxes ? Math.min(index.length,(i+1)*runSize) : index?.length ?? pos.count
        for (let k=i*runSize;k<end;k+=3) {
          a.fromBufferAttribute(pos,index ? index[k] : k)
          b.fromBufferAttribute(pos,index ? index[k+1] : k+1)
          c.fromBufferAttribute(pos,index ? index[k+2] : k+2)
          const found = side === THREE.BackSide ? local.intersectTriangle(c,b,a,true,point) :
            local.intersectTriangle(a,b,c,side !== THREE.DoubleSide,point)
          if (!found) continue
          const d = point.applyMatrix4(mesh.matrixWorld).distanceToSquared(ray.origin)
          if (d<distanceSq) { hit = mesh; distanceSq = d }
        }
      }
    }
    if (!hit) return null
    for (const barrier of barriers) {
      if (ray.intersectBox(barrier,point) && point.distanceToSquared(ray.origin)<distanceSq) return null
    }
    for (let node=hit;node;node=node.parent) {
      const name = node.userData.panel
      if (name) return actions.get(name)[assembly.targets[name] ? 0 : 1]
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

export async function buildLevel(renderer,sound,stage,low=false,tier=low ? 1 : 2) {
  // Overlap storage with the expensive scene build. Only budget time
  // actually spent waiting for the cache, rather than loading-stage yields.
  let startCacheDeadline
  const cacheSetup = new Promise(resolve=>{startCacheDeadline=resolve})
  const cacheRead=low && import.meta.env.PROD ? readGarageLodCache(__GARAGE_LOD_REVISION__,cacheSetup) : null
  try { return await buildCachedLevel(renderer,sound,stage,low,tier,cacheRead,startCacheDeadline) }
  finally {
    // A cancelled or failed build must also settle the storage deadline.
    startCacheDeadline()
    cacheRead?.then(cache=>cache?.close?.())
  }
}

async function buildCachedLevel(renderer,sound,stage,low,tier,cacheRead,startCacheDeadline) {
  await stage('Building the parking bay', 40)
  const scene = new THREE.Scene()
  scene.name = 'B1'
  scene.userData.makeAirMax = makeAirMax
  scene.background = new THREE.Color(0x33383a)
  const room = buildGarage(scene)
  const floorMap = halfCanvas(room.floor.material.map)
  const signs = halfCanvas(scene.getObjectByName('B1 sign').material.map)
  const neighbors = buildNeighbors(scene)
  // Freeze the shell and neighboring cars in place before adding Pearl.
  scene.updateMatrixWorld(true)
  scene.traverse(part => {
    part.matrixAutoUpdate = part.matrixWorldAutoUpdate = false
    if (part.isInstancedMesh) part.computeBoundingSphere()
    else if (part.geometry && !part.geometry.boundingSphere) part.geometry.computeBoundingSphere()
  })
  // All transforms above are already baked. Pearl and the player join
  // later and continue to update for each new pose.
  for (const root of scene.children) root.userData.reusePose = true
  const beginTransforms = prepareTransforms(scene)
  const obstacles = [...room.obstacles,...neighbors.obstacles,{x:0,z:centerZ,w:1.91,d:4.62}]
  const stops = doorStops(obstacles)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  await stage('Preparing the RAV4', 62)
  const {body,updateDashboard} = makePearl(low)
  await stage('Fitting wheels and panels', 76)
  const vehicle = new THREE.Group()
  const preset = buildPresets[0]
  vehicle.name = preset.name
  vehicle.rotation.y = turn
  vehicle.position.z = centerZ
  const wheels = makeWheels()
  vehicle.add(body,wheels)
  scene.add(vehicle)
  const pose = rig(body)
  const assembly = createPanels()
  const mirrors = createMirrors(body,scene,renderer)
  const targets = []
  body.traverse(o=>{
    if (o.material?.name!=='rear-facing-mirror') return
    const target = o.material.uniforms.reflection.value.renderTarget
    targets.push({target,width:target.width,height:target.height})
  })
  let mirrorScale = 0
  makeBodyPaint(body,mirrors.invalidate).setPaint(preset.build.paint)
  const ignition = parkedHybrid(scene,body,updateDashboard,room.floor,sound,reduced)
  let moving = false, reducedGeometry = low
  const detail = parkingDetail(vehicle)
  const renderLod = garageRenderLod(vehicle)
  // Prepare under the loading overlay instead of during the first pan.
  if (low) {
    startCacheDeadline()
    const cache=await cacheRead
    const entries=renderLod.prepare(cache?.data,!!cache?.save)
    if(cache?.save && validGarageLodRecord(entries))cache.save(entries)
  }
  const sight = garageSight(vehicle,neighbors.parked)
  const wheelDraws = wheelBatches(scene,wheels)
  const blockers = [...room.obstacles.filter(o=>o.d>.55),...neighbors.obstacles]
  const picker = panelPicker(vehicle,assembly,blockers,()=>{
    moving = true
    sound.click()
  })
  await stage('Lighting the garage', 85)
  const lighting = lightBay(scene,renderer,tier)
  // The avatar subsequently joins B1 but is owned by the apartment.
  const roots = scene.children.slice()
  function releaseTargets() {
    mirrors.dispose()
    mirrors.invalidate()
    lighting.dispose()
    // Rebuild lazily on the first frame after a restore, using the
    // current quality tier even if it changed while the tab was hidden.
    mirrorScale = 0
  }
  function dispose() {
    ignition.stop()
    detail.dispose()
    renderLod.dispose()
    releaseTargets()
    disposeRooms(...roots)
    floorMap.dispose()
    signs.dispose()
  }
  function arrive() {
    ignition.start()
    assembly.closeImmediately(allPanels)
    pose(assembly.positions)
    moving = true
  }
  function update(camera,player,dt,low=false,tier=low ? 1 : 2,constrained=false) {
    reducedGeometry = tier <= 1
    const scale = tier===0 ? .125 : low ? .25 : 1
    if (scale!==mirrorScale) {
      mirrorScale = scale
      room.reduceOverdraw(low)
      floorMap(tier===0)
      signs(tier===0)
      lighting.update(tier)
      for (const {target,width,height} of targets) target.setSize(width*scale,height*scale)
      mirrors.invalidate()
    }
    const moved = moving
    if (moving) {
      moving = assembly.step(performance.now())
      pose(assembly.positions)
      stops(assembly.positions,player)
      camera.position.x = player.x
    }
    sight.update(camera)
    if ((sight.car && detail(player,low,tier,constrained)) || moved) picker.refresh()
    const angle = Math.atan2(player.x,player.z-centerZ)
    ignition.update(dt,angle,renderer.domElement.height,sight.car,sight.exhaust && !(constrained && low))
  }
  function draw(camera,avatar,firstFrame) {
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
      // Low/Safe mirror targets are tiny: use their existing render-only
      // index LOD, but keep exact picking geometry and High/Medium captures.
      const visible = avatar.visible
      avatar.visible = false
      try {
        if (sight.car) mirrors.update(camera,assembly.positions,false,false,false,false,false,false,reducedGeometry ? 1 : Infinity,
          reducedGeometry ? renderLod : undefined)
      } finally {
        avatar.visible = visible
      }
      try {
        sight.apply(assembly.positions)
        if (reducedGeometry && sight.car) renderLod.apply(assembly.positions)
        if (sight.car) wheelDraws.apply(sight.frustum)
        renderer.render(scene,camera)
      } finally {
        wheelDraws.restore()
        renderLod.restore()
        sight.restore()
      }
      // Submit links after drawing the aisle, before the overlay fades.
      // Never block on GL completion or capture a distant view in a mirror.
      if (firstFrame && !renderer.getContext().isContextLost()) {
        avatar.visible = false
        try {
          mirrors.prime()
          wheelDraws.prime(renderer,camera,vehicle)
        } finally {
          avatar.visible = visible
        }
      }
    } finally {
      renderer.setRenderTarget(null)
      renderer.toneMapping = tone
      renderer.toneMappingExposure = exposure
      renderer.shadowMap.needsUpdate = shadow
    }
  }
  return { scene, obstacles, arrive, dispose, releaseTargets, leave:ignition.stop, update, draw, hit:picker.hit, get moving() { return moving || ignition.starting } }
}
