import * as T from 'three'
import assert from 'node:assert/strict'
import {makePearl,makeWheels,rig} from '../src/garage/pearl.js'
import {parkingDetail} from '../src/garage/parkingDetail.js'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {garageRenderLod as fast} from '../src/garage/renderLod.js'
if (!process.argv[2]) throw Error('Pass an earlier checkout with dependencies installed')
const fromBase=path=>import(pathToFileURL(resolve(process.argv[2],path)).href)
const [baseThree,basePearl,baseParking,baseLod]=await Promise.all([
  fromBase('node_modules/three/build/three.module.js'),fromBase('src/garage/pearl.js'),
  fromBase('src/garage/parkingDetail.js'),fromBase('src/garage/renderLod.js')
])

const canvas=()=>new Proxy({},{get:(o,k)=>o[k]||canvas})
globalThis.document={createElement:canvas}
globalThis.window={matchMedia:()=>({matches:false})}
globalThis.Path2D=class {}

function model(three,pearl,parking,make) {
  const {body}=pearl.makePearl(true), vehicle=new three.Group()
  vehicle.add(body,pearl.makeWheels())
  vehicle.rotation.y=Math.PI/2
  vehicle.position.z=-2.35
  pearl.rig(body)({})
  const detail=parking(vehicle), exact=new Map()
  vehicle.traverse(mesh=>{if(mesh.isMesh)exact.set(mesh,mesh.geometry)})
  return {vehicle,detail,exact,make}
}
// Construct each model with its own checkout's Three. Comparing prototype
// identities against foreign attributes silently disables packed fast paths.
const models={
  old:model(baseThree,basePearl,baseParking.parkingDetail,baseLod.garageRenderLod),
  fast:model(T,{makePearl,makeWheels,rig},parkingDetail,fast)
}
function snapshot(model) {
  const lod=model.make(model.vehicle), indices=[]
  lod.apply({})
  let original=0,reduced=0,swaps=0
  for(const [mesh,g] of model.exact) {
    if(mesh.geometry===g) continue
    indices.push({name:mesh.name,parent:mesh.parent.name,array:mesh.geometry.index.array.slice()})
    original+=g.index.count/3
    reduced+=mesh.geometry.index.count/3
    swaps++
    assert.equal(mesh.geometry.attributes.position,g.attributes.position)
  }
  lod.restore();lod.dispose()
  return {indices,original,reduced,swaps}
}
const reference=snapshot(models.old), variant=snapshot(models.fast)
assert.deepEqual(variant,reference)
const ms={old:[],fast:[]}
for(let i=0;i<9;i++){
  for(const name of i%2?['fast','old']:['old','fast']){
    globalThis.gc?.()
    const {make,vehicle}=models[name]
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
for(const {detail} of Object.values(models))detail.dispose()
