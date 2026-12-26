import * as T from 'three'
import {makePearl,makeWheels,rig} from '../src/garage/pearl.js'
import {parkingDetail} from '../src/garage/parkingDetail.js'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const fromBase=path=>import(pathToFileURL(resolve(process.argv[2],path)).href)
const [baseThree,basePearl,baseParking]=await Promise.all([fromBase('node_modules/three/build/three.module.js'),fromBase('src/garage/pearl.js'),fromBase('src/garage/parkingDetail.js')])
const canvas=()=>new Proxy({},{get:(o,k)=>o[k]||canvas})
globalThis.document={createElement:canvas}
globalThis.window={matchMedia:()=>({matches:false})}
globalThis.Path2D=class {}
const kinds={old:[baseThree,basePearl,baseParking.parkingDetail],fast:[T,{makePearl,makeWheels,rig},parkingDetail]}
function model(three,pearl){
 const {body}=pearl.makePearl(true),vehicle=new three.Group()
 vehicle.add(body,pearl.makeWheels());vehicle.rotation.y=Math.PI/2;vehicle.position.z=-2.35
 pearl.rig(body)({})
 return vehicle
}
function hash(vehicle){
 const h=createHash('sha256');let vertices=0,triangles=0,meshes=0
 vehicle.traverse(o=>{
  if(!o.userData.distantTrim)return
  meshes++;const g=o.geometry;vertices+=g.attributes.position.count;triangles+=g.index.count/3
  h.update(JSON.stringify([o.parent.name,o.visible,g.drawRange]))
  for(const [name,a] of [...Object.entries(g.attributes),['index',g.index]]){
   h.update(JSON.stringify([name,a.itemSize,a.normalized,a.array.constructor.name]))
   h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength))
  }
 })
 return {hash:h.digest('hex'),meshes,vertices,triangles}
}
const samples={old:[],fast:[]}
let reference
for(let i=0;i<10;i++)for(const name of i%2?['fast','old']:['old','fast']){
 const [three,pearl,parking]=kinds[name],vehicle=model(three,pearl),detail=parking(vehicle)
 globalThis.gc?.()
 const start=performance.now();detail({x:0,z:7},true,0);const elapsed=performance.now()-start
 if(i>=2)samples[name].push(elapsed)
 const digest=hash(vehicle);reference??=digest;assert.deepEqual(digest,reference)
 detail.dispose()
}
const median=a=>{const b=[...a].sort((a,b)=>a-b);return (b[b.length/2-1]+b[b.length/2])/2}
console.log(JSON.stringify({reference,medianOld:median(samples.old),medianFast:median(samples.fast),samples}))
