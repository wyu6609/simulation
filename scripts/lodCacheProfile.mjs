import * as T from 'three'
import assert from 'node:assert/strict'
import {makePearl,makeWheels,rig} from '../src/garage/pearl.js'
import {parkingDetail} from '../src/garage/parkingDetail.js'
import {garageRenderLod} from '../src/garage/renderLod.js'
import {validGarageLodRecord} from '../src/garage/lodCache.js'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const {garageRenderLod:old}=await import(pathToFileURL(resolve(process.argv[2],'src/garage/renderLod.js')).href)
const canvas=()=>new Proxy({},{get:(o,k)=>o[k]||canvas})
globalThis.document={createElement:canvas};globalThis.window={matchMedia:()=>({matches:false})};globalThis.Path2D=class {}
const {body}=makePearl(true),vehicle=new T.Group()
vehicle.add(body,makeWheels());vehicle.position.z=-2.35;vehicle.rotation.y=Math.PI/2
rig(body)({});const detail=parkingDetail(vehicle)
const exact=new Map();vehicle.traverse(m=>{if(m.isMesh)exact.set(m,m.geometry)})
function snapshot(lod) {
 lod.apply({});const ret=[]
 for(const [m,g] of exact){if(m.geometry===g)continue;assert.equal(m.geometry.attributes.position,g.attributes.position);ret.push(m.geometry.index.array.slice())}
 lod.restore();return ret
}
const base=old(vehicle),reference=snapshot(base);base.dispose()
let build=garageRenderLod(vehicle),data=build.prepare(null,true)
assert.ok(validGarageLodRecord(data),'invalid cache record')
assert.deepEqual(snapshot(build),reference);build.dispose()
const bytes=data.reduce((n,e)=>n+(e.indices?.byteLength??0)+(e.offsets?.byteLength??0),0)
console.log(JSON.stringify({entries:data.length,variants:data.filter(e=>e.indices).length,bytes,swappedMeshes:reference.length}))
const hydrated=garageRenderLod(vehicle);hydrated.prepare(structuredClone(data));assert.equal(hydrated.cacheHit,true);assert.deepEqual(snapshot(hydrated),reference);hydrated.dispose()
const timings={baseline:[],cold:[],warm:[]}
for(let i=0;i<9;i++){
 for(const name of i%2?['warm','cold','baseline']:['baseline','cold','warm']){
  globalThis.gc?.()
  const start=performance.now(),lod=name==='baseline'?old(vehicle):garageRenderLod(vehicle)
  if(name==='baseline')lod.prepare()
  else if(name==='cold'){const record=lod.prepare(null,true);assert.ok(validGarageLodRecord(record))}
  else lod.prepare(structuredClone(data))
  const ms=performance.now()-start;if(i>=2)timings[name].push(ms);lod.dispose()
 }
}
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]
console.log(JSON.stringify({timings,median:Object.fromEntries(Object.entries(timings).map(([k,a])=>[k,median(a)]))}))
detail.dispose()
