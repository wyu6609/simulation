import * as T from 'three'
import assert from 'node:assert/strict'
import {makePearl,makeWheels,rig} from '../src/garage/pearl.js'
import {parkingDetail} from '../src/garage/parkingDetail.js'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {garageRenderLod as fast} from '../src/garage/renderLod.js'
if (!process.argv[2]) throw Error('Pass an earlier checkout with dependencies installed')
const {garageRenderLod:old}=await import(pathToFileURL(resolve(process.argv[2],'src/garage/renderLod.js')).href)

const canvas=()=>new Proxy({},{get:(o,k)=>o[k]||canvas})
globalThis.document={createElement:canvas}
globalThis.window={matchMedia:()=>({matches:false})}
globalThis.Path2D=class {}
const {body}=makePearl(true)
const vehicle=new T.Group()
vehicle.add(body,makeWheels())
vehicle.rotation.y=Math.PI/2
vehicle.position.z=-2.35
rig(body)({})
const detail=parkingDetail(vehicle)
const exact=new Map()
vehicle.traverse(mesh=>{if(mesh.isMesh)exact.set(mesh,mesh.geometry)})
function snapshot(lod) {
  const indices=new Map()
  lod.apply({})
  let original=0,reduced=0,swaps=0
  for(const [mesh,g] of exact) {
    if(mesh.geometry===g) continue
    indices.set(mesh,mesh.geometry.index.array.slice())
    original+=g.index.count/3
    reduced+=mesh.geometry.index.count/3
    swaps++
    assert.equal(mesh.geometry.attributes.position,g.attributes.position)
  }
  lod.restore()
  return {indices,original,reduced,swaps}
}
const a=old(vehicle), b=fast(vehicle)
const reference=snapshot(a), variant=snapshot(b)
assert.equal(reference.swaps,variant.swaps)
assert.equal(reference.original,variant.original)
assert.equal(reference.reduced,variant.reduced)
for(const [mesh,indices] of reference.indices) assert.deepEqual(indices,variant.indices.get(mesh))
a.dispose(); b.dispose()
const ms={old:[],fast:[]}
for(let i=0;i<9;i++){
  for(const [name,make] of i%2 ? [['fast',fast],['old',old]] : [['old',old],['fast',fast]]) {
    globalThis.gc?.()
    const start=performance.now(), lod=make(vehicle)
    lod.prepare()
    const elapsed=performance.now()-start
    if(i>=2) ms[name].push(elapsed)
    lod.dispose()
  }
}
const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]
console.log(JSON.stringify({swappedMeshes:reference.swaps,originalTriangles:reference.original,renderTriangles:reference.reduced,
  medianOldMs:median(ms.old),medianFastMs:median(ms.fast),samples:ms,iterations:7,engine:process.version}))
detail.dispose()
