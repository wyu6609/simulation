import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {addHallDecor,hallAtlas,hallDecor} from '../src/hallDecor.js'
import {layout} from '../src/entryLayout.js'
import {bedroom} from '../src/bedroomLayout.js'

test('the woven runner and end-wall landscape share one static four-triangle draw',()=>{
  const scene=new T.Scene(),boxes=[]
  const mesh=addHallDecor(scene,(...args)=>boxes.push(args))
  assert.equal(scene.children.length,1)
  assert.equal(mesh.geometry.index.count,12)
  assert.equal(mesh.material.type,'MeshLambertMaterial')
  assert.equal(mesh.matrixAutoUpdate,false)
  assert.equal(mesh.material.map.image.data.byteLength,256*512*4)
  assert.equal(boxes.length,3) // binding, frame, mat; no plant
  const {runner:r,picture:p}=hallDecor
  assert.ok(r.z-r.d/2 > bedroom.back+.12)
  assert.ok(r.z+r.d/2 < layout.laundryZ-layout.laundryWidth/2)
  assert.ok(r.x-r.w/2 > bedroom.left)
  assert.ok(r.x+r.w/2 < layout.landingRight)
  assert.ok(p.z>bedroom.back+.12)
  assert.ok(p.x-p.w/2>bedroom.left && p.x+p.w/2<layout.landingRight)
  const normal=mesh.geometry.attributes.normal
  assert.equal(normal.getY(0),1)
  assert.equal(normal.getZ(4),1)
})
test('hallway texture is deterministic, mipmapped and contains two distinct palettes',()=>{
  const a=hallAtlas(),b=hallAtlas()
  assert.deepEqual(a.image.data,b.image.data)
  assert.equal(a.generateMipmaps,true)
  assert.equal(a.colorSpace,T.SRGBColorSpace)
  const rgb=(x,y)=>Array.from(a.image.data.subarray(4*(y*256+x),4*(y*256+x)+3))
  assert.notDeepEqual(rgb(40,42),rgb(180,150))
})
