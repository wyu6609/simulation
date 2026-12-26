import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeWheels } from '../src/garage/pearl.js'
import { parkingDetail } from '../src/garage/parkingDetail.js'
import { garageRenderLod } from '../src/garage/renderLod.js'
import { wheelBatches } from '../src/garage/wheelBatches.js'
import { disposeRooms } from '../src/disposeRooms.js'

// Compare the geometry, material and transform of every submitted wheel
// finish, including the single-wheel fallback at the edges of the viewport.
function submissions(scene,frustum) {
  const instances=[], matrix=new T.Matrix4()
  let calls=0
  scene.traverseVisible(o=>{
    if (!o.isMesh || !frustum.intersectsObject(o)) return
    calls++
    for (let i=0;i<(o.isInstancedMesh ? o.count : 1);i++) {
      if (o.isInstancedMesh) {
        o.getMatrixAt(i,matrix)
        matrix.premultiply(o.matrixWorld)
      } else matrix.copy(o.matrixWorld)
      const pose=matrix.elements.map(v=>Math.round(v*1e5))
      instances.push([o.geometry.uuid,o.material.uuid,...pose].join('/'))
    }
  })
  return {calls,instances:instances.sort()}
}

test('parked wheel draws keep each visible finish through camera turns, LOD switches and mirror restores',()=>{
  const scene=new T.Scene(), vehicle=new T.Group(), wheels=makeWheels()
  scene.add(vehicle)
  vehicle.position.z=-2.35
  vehicle.rotation.y=Math.PI/2
  vehicle.add(wheels)
  const detail=parkingDetail(vehicle), lod=garageRenderLod(vehicle)
  const batches=wheelBatches(scene,wheels)
  const camera=new T.PerspectiveCamera(64,390/844,.018,48)
  const frustum=new T.Frustum(), vp=new T.Matrix4()
  const draws=scene.children.filter(o=>o.isInstancedMesh)
  assert.equal(draws.length,10)
  batches.prime({compile(list,eye,lights){
    assert.equal(eye,camera)
    assert.equal(lights,scene)
    assert.deepEqual(list.children,[vehicle,...draws])
    assert.ok(draws.every(draw=>!draw.visible && draw.parent===scene))
    assert.equal(vehicle.parent,scene)
  }},camera,vehicle)
  for (const tier of [3,0,1,2,3]) {
    for (const [x,z,yaw] of [[0,-6.7,Math.PI],[.95,.95,0],[-1.94,-1.42,-1.57],[0,.95,0],[0,7,0]]) {
      camera.position.set(x,1.62,z)
      camera.rotation.set(-.34,yaw,0,'YXZ')
      camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      detail(camera.position,tier<=1,tier)
      const mirror=submissions(scene,frustum)
      if (tier<=1) lod.apply({})
      const expected=submissions(scene,frustum)
      batches.apply(frustum)
      const actual=submissions(scene,frustum)
      assert.deepEqual(actual.instances,expected.instances)
      assert.ok(actual.calls<=expected.calls)
      if (z===-6.7 && tier===3) {
        assert.equal(expected.calls,32)
        assert.equal(actual.calls,10)
      }
      const versions=draws.map(o=>o.instanceMatrix.version)
      batches.restore()
      batches.apply(frustum)
      assert.deepEqual(draws.map(o=>o.instanceMatrix.version),versions)
      batches.restore()
      lod.restore()
      assert.deepEqual(submissions(scene,frustum),mirror)
    }
  }
  let released=0
  for (const draw of draws) draw.addEventListener('dispose',()=>released++)
  detail.dispose()
  lod.dispose()
  disposeRooms(scene)
  assert.equal(released,draws.length)
})
