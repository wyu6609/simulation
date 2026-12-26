import * as T from 'three'
import {makePearl,makeWheels,rig} from '../src/garage/pearl.js'
import {parkingDetail} from '../src/garage/parkingDetail.js'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if (!process.argv[2]) throw Error('Pass an earlier checkout with dependencies installed')
const fromBase=path=>import(pathToFileURL(resolve(process.argv[2],path)).href)
const [baseThree,basePearl,baseParking]=await Promise.all([
 fromBase('node_modules/three/build/three.module.js'),fromBase('src/garage/pearl.js'),fromBase('src/garage/parkingDetail.js')
])
const canvas=()=>new Proxy({},{get:(o,k)=>o[k]||canvas})
globalThis.document={createElement:canvas}
globalThis.window={matchMedia:()=>({matches:false})}
globalThis.Path2D=class {}
function model(three,pearl,low=true){
 const {body}=pearl.makePearl(low),vehicle=new three.Group()
 vehicle.add(body,pearl.makeWheels())
 vehicle.rotation.y=Math.PI/2;vehicle.position.z=-2.35
 pearl.rig(body)({})
 return vehicle
}
function hash(vehicle){
 const h=createHash('sha256')
 vehicle.traverse(o=>{
  h.update(JSON.stringify([o.name,o.position.toArray(),o.quaternion.toArray(),o.scale.toArray()]))
  if(!o.isMesh)return
  const g=o.geometry
  h.update(JSON.stringify([o.name,o.parent.name,o.material.name,g.userData.pieces,g.drawRange]))
  for(const [name,a] of Object.entries(g.attributes)){
   h.update(JSON.stringify([name,a.itemSize,a.normalized,a.array.constructor.name]))
   h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength))
  }
  if(g.index)h.update(Buffer.from(g.index.array.buffer,g.index.array.byteOffset,g.index.array.byteLength))
 })
 return h.digest('hex')
}
const kinds={old:[baseThree,basePearl,baseParking.parkingDetail],fast:[T,{makePearl,makeWheels,rig},parkingDetail]}
for (const low of [true,false]) {
 const hashes={}
 for(const [name,[three,pearl,parking]] of Object.entries(kinds)){
  const vehicle=model(three,pearl,low),detail=parking(vehicle)
  const closed=hash(vehicle)
  pearl.rig(vehicle.children[0])({frontLeft:1,rearRight:1,hood:1,hatch:1})
  hashes[name]={closed,open:hash(vehicle)}
  detail.dispose()
 }
 assert.deepEqual(hashes.fast,hashes.old)
 console.log(JSON.stringify({low,...hashes.old}))
}
const samples={old:[],fast:[]}
let reference
for(let i=0;i<10;i++)for(const name of i%2?['fast','old']:['old','fast']){
 const [three,pearl,parking]=kinds[name]
 const vehicle=model(three,pearl)
 globalThis.gc?.()
 const start=performance.now(),detail=parking(vehicle)
 const elapsed=performance.now()-start
 if(i>=2)samples[name].push(elapsed)
 const digest=hash(vehicle)
 reference??=digest
 assert.equal(digest,reference)
 detail.dispose()
}
const median=a=>{const b=[...a].sort((a,b)=>a-b);return (b[b.length/2-1]+b[b.length/2])/2}
console.log(JSON.stringify({hash:reference,medianOld:median(samples.old),medianFast:median(samples.fast),samples}))
