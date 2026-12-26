import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {garageRenderLod} from '../src/garage/renderLod.js'
import {validGarageLodRecord,readGarageLodCache} from '../src/garage/lodCache.js'

function vehicle() {
  const car=new T.Group(),g=new T.PlaneGeometry(.8,.8,100,100)
  g.clearGroups()
  const mat=new T.MeshStandardMaterial()
  const mesh=new T.Mesh(g,mat)
  car.add(mesh,new T.Mesh(g,mat))
  return {car,g,mesh}
}
test('cached garage index data hydrates a newly generated car, shares fresh attributes and restores source',()=>{
  const a=vehicle(),first=garageRenderLod(a.car)
  const record=first.prepare(null,true)
  assert.ok(validGarageLodRecord(record))
  assert.equal(record.length,1)
  first.apply({})
  const index=a.mesh.geometry.index.array.slice()
  assert.deepEqual(record[0].indices,index)
  first.dispose()
  const b=vehicle(),copy=structuredClone(record),next=garageRenderLod(b.car)
  assert.equal(next.prepare(copy,true),undefined)
  assert.equal(next.cacheHit,true)
  next.apply({})
  assert.equal(b.mesh.geometry.index.array,copy[0].indices)
  assert.equal(b.mesh.geometry.attributes.position,b.g.attributes.position)
  assert.notEqual(b.mesh.geometry.attributes.position,a.g.attributes.position)
  next.restore()
  assert.equal(b.mesh.geometry,b.g)
  next.dispose()
})
test('invalid cache records and changed source layouts regenerate the original LOD',()=>{
  const a=vehicle(),first=garageRenderLod(a.car),record=first.prepare(null,true)
  first.dispose()
  for(const damage of [
    r=>r[0].indices[0]=r[0].vertices,
    r=>r[0].indices[0]=r[0].indices[1],
    r=>r[0].offsets[1]=r[0].offsets.at(-1)+1,
    r=>r[0].signature='x'.repeat(513),
    r=>delete r[0]
  ]){
    const r=structuredClone(record);damage(r)
    assert.equal(validGarageLodRecord(r),false)
    const b=vehicle(),lod=garageRenderLod(b.car)
    lod.prepare(r);assert.equal(lod.cacheHit,false)
    lod.apply({});assert.deepEqual(b.mesh.geometry.index.array,record[0].indices)
    lod.dispose()
  }
  const b=vehicle(),lod=garageRenderLod(b.car)
  b.mesh.name='other source'
  lod.prepare(record)
  assert.equal(lod.cacheHit,false)
  lod.apply({});assert.deepEqual(b.mesh.geometry.index.array,record[0].indices)
  lod.dispose()
})

test('B1 storage timeout starts only when the scene actually needs the cache, and stalled reads still fall back',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const old=Object.getOwnPropertyDescriptor(globalThis,'indexedDB')
  t.after(()=>old ? Object.defineProperty(globalThis,'indexedDB',old) : delete globalThis.indexedDB)
  const storage={}
  Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:storage})
  for(const stall of [false,true]) {
    let ready,closed=false,written,settled=false
    const setup=new Promise(resolve=>{ready=resolve})
    const read={result:{revision:'current',data:null}}
    const request={result:{
      transaction:()=>({objectStore:()=>({get:()=>read,put(record,key){written={record,key}}})}),
      close(){closed=true},
    }}
    storage.open=()=>request
    const pending=readGarageLodCache('current',setup).then(result=>{settled=true;return result})
    request.onsuccess()
    await Promise.resolve()
    t.mock.timers.tick(240)
    await Promise.resolve()
    assert.equal(settled,false)
    assert.equal(closed,false)
    if(!stall)read.onsuccess()
    ready()
    await setup
    t.mock.timers.tick(80)
    const result=await pending
    if(stall) {
      assert.equal(result,null)
      assert.equal(closed,true)
    } else {
      assert.ok(result.save)
      assert.equal(closed,false)
      result.save([])
      assert.deepEqual(written,{record:{revision:'current',data:[]},key:'garage-low-lod'})
      assert.equal(closed,true)
    }
  }
})
