import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createDesk } from '../src/desk.js'
import { disposeRooms } from '../src/disposeRooms.js'
import { deskChair, deskSwivel, seatedEyeOffset } from '../src/navigation.js'
import { blocksRay } from '../src/staticRanges.js'
import { belowDesk, createVisibility } from '../src/visibility.js'

function workstation(t, touch = true) {
  const ctx = new Proxy({}, { get: (obj, key) => obj[key] ?? (() => ({ addColorStop() {}, width: 20 })) })
  const { document, Path2D } = globalThis
  t.after(() => {
    if (document === undefined) delete globalThis.document
    else globalThis.document = document
    if (Path2D === undefined) delete globalThis.Path2D
    else globalThis.Path2D = Path2D
  })
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  globalThis.Path2D = class {}
  const scene = new T.Scene()
  const room = new T.Group()
  room.name = 'Apartment'
  scene.add(room)
  const desk = createDesk(scene, { main: new T.Texture(), portrait: new T.MeshBasicMaterial() }, touch)
  scene.updateMatrixWorld(true)
  const { apply } = createVisibility(scene, desk, new T.Group())
  const camera = new T.PerspectiveCamera(58, 1, .018, 48)
  const center = desk.screen.getWorldPosition(new T.Vector3())
  camera.position.set(deskChair.x, center.y + .115, deskChair.z - seatedEyeOffset)
  camera.lookAt(center)
  const edge = desk.screen.geometry.attributes.position
  const d = camera.position.z - center.z
  const width = 2 * Math.abs(edge.getX(0)) * d / (d - edge.getZ(0))
  const batches = ['Desk', 'Desk hammocks'].map(name => scene.getObjectByName(name))
  function view(tier, aspect = 390 / 844) {
    scene.userData.tier = tier
    camera.aspect = aspect
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.max(width / (aspect * .9), .374 / .39) / (2 * d)))
    camera.updateProjectionMatrix()
    apply(camera)
    return batches.map(mesh => mesh.geometry)
  }
  return { camera, scene, desk, apply, batches, view }
}

test('Safe Mode at the phone seat submits fewer triangles and preserves nearest hits and blockers', t => {
  const { camera, view, batches, scene } = workstation(t)
  const ray = new T.Raycaster()
  function sample() {
    const result = []
    for (const x of [-.98, -.87, -.6, -.2, 0, .32, .65, .91, .98]) {
      for (const y of [-.95, -.72, -.41, 0, .42, .9]) {
        ray.setFromCamera(new T.Vector2(x, y), camera)
        for (const mesh of batches) {
          assert.ok(mesh.visible)
          const range = { ...mesh.geometry.drawRange }
          const first = ray.intersectObject(mesh, false)[0]
          assert.equal(blocksRay(mesh, ray, []), !!first)
          assert.deepEqual(mesh.geometry.drawRange, range)
          result.push(first?.distance)
        }
      }
    }
    return result
  }
  for (const aspect of [390 / 844, 844 / 390]) {
    const full = view(1, aspect)
    const counts = full.map(g => g.drawRange.count)
    const hits = sample()
    scene.userData.seatedWindow = true
    const lowSeat = view(1,aspect)
    for (const tier of [2,3]) {
      const hdSeat = view(tier,aspect)
      hdSeat.forEach((geometry,i) => assert.equal(geometry, lowSeat[i]))
      assert.deepEqual(sample(), hits)
    }
    scene.userData.seatedWindow = false
    const seated = view(0, aspect)
    assert.deepEqual(lowSeat,seated)
    for (const [i, g] of seated.entries()) {
      assert.equal(g.attributes.position, full[i].attributes.position)
      assert.ok(g.drawRange.count > 0 && g.drawRange.count < counts[i])
      assert.ok(g.drawRange.start + g.drawRange.count <= g.index.count)
    }
    assert.ok(seated[0].drawRange.count < counts[0] / 3)
    assert.deepEqual(sample(), hits)
  }
})

test('the phone seat reuses its indices across tier, camera, mirror and shadow changes and releases both variants', t => {
  const { scene, camera, view, batches, apply } = workstation(t)
  const full = view(1)
  const seated = view(0)
  const ranges = seated.map(g => ({ ...g.drawRange }))
  const versions = seated.map(g => g.index.version)
  function check(geometries) {
    batches.forEach((mesh, i) => assert.equal(mesh.geometry, geometries[i]))
  }
  apply(camera, true)
  check(full)
  assert.ok(full.every(g => g.drawRange.count === Infinity))
  apply(camera)
  check(seated)
  apply(camera, false, true)
  check(full)
  apply(camera)
  check(seated)
  camera.position.x += .001
  apply(camera)
  check(full)
  camera.position.x -= .001
  view(0)
  check(seated)
  view(2)
  check(full)
  view(0)
  check(seated)
  assert.deepEqual(seated.map(g => g.drawRange), ranges)
  assert.deepEqual(seated.map(g => g.index.version), versions)
  const disposed = [...full, ...seated].map(g => t.mock.method(g, 'dispose').mock)
  disposeRooms(scene)
  assert.ok(disposed.every(mock => mock.callCount() === 1))
})

test('desktop Safe Mode retains the original geometry even at the exact phone eye', t => {
  const { view, desk } = workstation(t, false)
  const full = view(1)
  view(0).forEach((g, i) => assert.equal(g, full[i]))
  view(0, 844 / 390)
  for (const part of desk.details) part.traverse(mesh => {
    if (mesh.isMesh && mesh !== part) assert.ok(mesh.visible)
  })
})

test('phone pans skip only out-of-frame or occluded desk details and restore them on other passes', t => {
  const { camera, scene, desk, apply, view } = workstation(t)
  const leaves = []
  for (const part of desk.details) part.traverse(mesh => {
    if (mesh.isMesh) leaves.push({ mesh, part, box: new T.Box3().setFromObject(mesh) })
  })
  const y = camera.position.y
  scene.userData.seatedWindow = true
  for (const aspect of [390 / 844, 844 / 390]) {
    let saved = 0
    for (const angle of [-.85, -.65, -.15, 0, .15, .65, .85]) {
      const swivel = deskSwivel(angle)
      camera.position.set(deskChair.x - seatedEyeOffset * Math.sin(swivel), y, deskChair.z - seatedEyeOffset * Math.cos(swivel))
      camera.rotation.set(-Math.atan2(.115, .785), angle, 0, 'YXZ')
      for (const tier of [0, 1, 2, 3]) {
        view(tier, aspect)
        const frustum = apply(camera) // reuse the unchanged pass
        for (const { mesh, part, box } of leaves) {
          if (mesh.visible || !part.visible && part !== mesh) continue
          assert.notEqual(part, desk.seat)
          assert.ok(!mesh.isInstancedMesh)
          assert.ok(!frustum.intersectsBox(box) || belowDesk(camera.position, box, frustum))
          if (frustum.intersectsObject(mesh)) saved++
        }
        apply(camera, true)
        assert.ok(leaves.every(({ mesh }) => mesh.visible))
        apply(camera)
        apply(camera, false, true)
        assert.ok(leaves.every(({ mesh, part }) => mesh === part || mesh.visible))
      }
    }
    assert.ok(saved > 0, 'remove draws that the default bounding spheres would submit')
  }
})

test('chair swivel keeps conservative desk indices without changing any visible ray or blocker',t=>{
  const { camera, view, batches, scene, apply } = workstation(t)
  const ray = new T.Raycaster()
  const y = camera.position.y
  const rays = []
  for (const x of [-.98,-.7,-.4,0,.4,.7,.98]) for (const yy of [-.95,-.6,-.3,0,.4,.85]) rays.push(new T.Vector2(x,yy))
  function sample() {
    const out = []
    for (const point of rays) {
      ray.setFromCamera(point,camera)
      for (const mesh of batches) {
        const first = ray.intersectObject(mesh,false)[0]
        assert.equal(blocksRay(mesh,ray,[]),!!first)
        out.push(first?.distance)
      }
    }
    return out
  }
  const full = view(1)
  const still = view(0)
  let swivel
  for (const aspect of [390/844,844/390]) for (const turn of [-1.4,-.85,-.45,.45,.85,1.4]) {
    camera.position.set(deskChair.x-seatedEyeOffset*Math.sin(turn),y,deskChair.z-seatedEyeOffset*Math.cos(turn))
    camera.rotation.set(-.2,turn,0,'YXZ')
    view(1,aspect)
    const expected = sample()
    const subset = view(0,aspect)
    if (!swivel) swivel=subset
    for (const [i,g] of subset.entries()) {
      assert.equal(g,swivel[i])
      assert.notEqual(g,full[i])
      assert.notEqual(g,still[i])
      assert.equal(g.attributes.position,full[i].attributes.position)
      assert.ok(g.index.count<full[i].index.count)
    }
    // Occlusion-pruned faces may be hidden by a different desk batch.
    // Compare the nearest hit across the whole desk assembly.
    const actual = sample()
    for (let i=0;i<actual.length;i+=batches.length) {
      const a=Math.min(...actual.slice(i,i+batches.length).map(x=>x??Infinity))
      const b=Math.min(...expected.slice(i,i+batches.length).map(x=>x??Infinity))
      assert.equal(a,b)
    }
  }
  apply(camera,true)
  for (const [i,mesh] of batches.entries()) assert.equal(mesh.geometry,full[i])
  apply(camera)
  for (const [i,mesh] of batches.entries()) assert.equal(mesh.geometry,swivel[i])
  const disposed = [...full,...still,...swivel].map(g=>t.mock.method(g,'dispose').mock)
  disposeRooms(scene)
  assert.ok(disposed.every(mock=>mock.callCount()===1))
})

test('seated PC chassis drops only invisible opaque faces; walking and secondary views retain full geometry',t=>{
  const {camera,scene,view,batches,apply}=workstation(t)
  const chassis=scene.getObjectByName('Gaming PC')
  assert.ok(chassis)
  const full=chassis.geometry, ray=new T.Raycaster()
  const group=[...batches,chassis]
  let reduced=0, visible=0, compared=0
  const sample=()=>{
    const hits=[]
    for(const x of [-.95,-.65,-.35,0,.35,.65,.95]) for(const y of [-.9,-.45,0,.45,.9]) {
      ray.setFromCamera(new T.Vector2(x,y),camera)
      hits.push(Math.min(Infinity,...group.map(mesh=>ray.intersectObject(mesh,false)[0]?.distance??Infinity)))
    }
    return hits
  }
  const ey=camera.position.y
  for(const aspect of [390/844,844/390]) for(const angle of [-1.4,-.85,-.45,0,.45,.85,1.4]){
    camera.position.set(deskChair.x-seatedEyeOffset*Math.sin(angle),ey,deskChair.z-seatedEyeOffset*Math.cos(angle))
    camera.rotation.set(-.2,angle,0,'YXZ')
    view(1,aspect)
    const exact=sample(), count=full.drawRange.count
    view(0,aspect)
    const g=chassis.geometry
    assert.equal(g.attributes.position,full.attributes.position)
    assert.ok(g.index.count<full.index.count)
    if(chassis.visible && count>0) {
      visible+=count
      reduced+=g.drawRange.count
      compared++
    }
    assert.deepEqual(sample(),exact)
    apply(camera,true)
    assert.equal(chassis.geometry,full)
    apply(camera,false,true)
    assert.equal(chassis.geometry,full)
  }
  assert.ok(compared>0)
  assert.ok(reduced<visible)
  console.log(JSON.stringify({fullTriangles:full.index.count/3,visibleTriangles:visible/3,reducedTriangles:reduced/3,poses:compared}))
  camera.position.x+=.01
  apply(camera)
  assert.equal(chassis.geometry,full)
})
