import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { lowIndex, garageRenderLod } from '../src/garage/renderLod.js'
import { disposeRooms } from '../src/disposeRooms.js'

function dense() {
  const g = new T.PlaneGeometry(.8,.8,100,100)
  g.clearGroups()
  return g
}
test('garage alternate indices share the exact attributes and preserve crop boundaries',()=>{
  const source = dense(), index=source.index.array.slice()
  const lod=lowIndex(source,.025)
  assert.ok(lod.geometry.index.count<source.index.count*.5)
  assert.equal(lod.geometry.attributes.position,source.attributes.position)
  assert.equal(lod.geometry.attributes.normal,source.attributes.normal)
  lod.range(2880,2880)
  assert.ok(lod.geometry.drawRange.start>0)
  assert.ok(lod.geometry.drawRange.count<lod.geometry.index.count)
  lod.range(0,Infinity)
  assert.equal(lod.geometry.drawRange.count,lod.geometry.index.count)
  assert.deepEqual(source.index.array,index)
})
test('render LOD keeps the original picker surface and restores open panel and engine detail',()=>{
  const car=new T.Group(), door=new T.Group(), bay=new T.Group()
  door.userData.panel='frontLeft'; bay.name='engine-bay'
  const mat=new T.MeshStandardMaterial(), geometry=dense()
  const wheel=new T.Mesh(geometry,mat), moving=new T.Mesh(geometry,mat), engine=new T.Mesh(geometry,mat)
  car.add(wheel,door,bay); door.add(moving); bay.add(engine)
  const lod=garageRenderLod(car)
  lod.prepare()
  lod.apply({frontLeft:0,hood:0})
  assert.notEqual(wheel.geometry,geometry)
  assert.equal(wheel.geometry,moving.geometry)
  let freed=0
  wheel.geometry.addEventListener('dispose',()=>freed++)
  lod.restore()
  assert.equal(wheel.geometry,geometry)
  assert.equal(moving.geometry,geometry)
  lod.apply({frontLeft:.5,hood:.5})
  assert.notEqual(wheel.geometry,geometry)
  assert.equal(moving.geometry,geometry)
  assert.equal(engine.geometry,geometry)
  lod.dispose()
  assert.equal(freed,1)
  assert.equal(wheel.geometry,geometry)
})
test('transparent, textured and moving display meshes remain unchanged',()=>{
  const car=new T.Group(), g=dense(), transparent=new T.Mesh(g,new T.MeshStandardMaterial({transparent:true}))
  const mapped=new T.Mesh(g,new T.MeshStandardMaterial({map:new T.Texture()}))
  const needle=new T.Mesh(g,new T.MeshStandardMaterial()); needle.name='fuel needle'
  car.add(transparent,mapped,needle)
  const lod=garageRenderLod(car); lod.apply({})
  for(const mesh of car.children) assert.equal(mesh.geometry,g)
  lod.dispose()
})

test('context loss retires inactive LOD GPU listeners once, retaining the CPU variant for recovery',()=>{
  const car=new T.Group(), g=dense(), mat=new T.MeshStandardMaterial()
  const a=new T.Mesh(g,mat), b=new T.Mesh(g,mat)
  car.add(a,b)
  const lod=garageRenderLod(car)
  lod.apply({})
  const variant=a.geometry
  assert.equal(b.geometry,variant)
  assert.notEqual(variant,g)
  let exactReleases=0, variantReleases=0
  g.addEventListener('dispose',()=>exactReleases++)
  variant.addEventListener('dispose',()=>variantReleases++)
  lod.restore()
  // watchContext traverses the original scene after the render pass.
  disposeRooms(car)
  assert.deepEqual([exactReleases,variantReleases],[1,1])
  lod.apply({})
  assert.equal(a.geometry,variant)
  assert.equal(variant.attributes.position,g.attributes.position)
  lod.restore()
  disposeRooms(car)
  assert.deepEqual([exactReleases,variantReleases],[2,2])
  lod.dispose()
  disposeRooms(car)
  assert.deepEqual([exactReleases,variantReleases],[3,3])
})
