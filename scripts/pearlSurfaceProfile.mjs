import {createHash} from 'node:crypto'
import {makePearl as after,rig as rigAfter} from '../src/garage/pearl.js'
import {disposeRooms} from '../src/disposeRooms.js'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
if (!process.argv[2]) throw Error('Pass an earlier checkout with dependencies installed')
const {makePearl:before,rig:rigBefore}=await import(pathToFileURL(resolve(process.argv[2],'src/garage/pearl.js')).href)
const canvas=()=>new Proxy({},{get:(o,k)=>o[k]||canvas})
globalThis.document={createElement:canvas}
globalThis.window={matchMedia:()=>({matches:false})}
globalThis.Path2D=class {}
function digest(body){
  const hash=createHash('sha256')
  let meshes=0,vertices=0,triangles=0
  body.traverse(mesh=>{
    hash.update(JSON.stringify([mesh.name,mesh.position.toArray(),mesh.quaternion.toArray(),mesh.scale.toArray()]))
    if(!mesh.isMesh) return
    meshes++
    const g=mesh.geometry
    vertices+=g.attributes.position.count
    triangles+=(g.index?.count??g.attributes.position.count)/3
    hash.update(JSON.stringify([mesh.name,mesh.material.name,g.userData,mesh.position.toArray(),mesh.quaternion.toArray(),mesh.scale.toArray()]))
    for(const [name,attr] of Object.entries(g.attributes)){
      hash.update(JSON.stringify([name,attr.itemSize,attr.normalized,attr.array.constructor.name]))
      hash.update(Buffer.from(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength))
    }
    if(g.index)hash.update(Buffer.from(g.index.array.buffer,g.index.array.byteOffset,g.index.array.byteLength))
  })
  return {hash:hash.digest('hex'),meshes,vertices,triangles}
}
for(const low of [true,false]){
  const a=before(low).body,b=after(low).body
  const original=digest(a),candidate=digest(b)
  if(JSON.stringify(original)!==JSON.stringify(candidate)) throw Error(JSON.stringify({low,original,candidate}))
  rigBefore(a)({frontLeft:1,rearRight:1,hood:1,hatch:1}); rigAfter(b)({frontLeft:1,rearRight:1,hood:1,hatch:1})
  const open1=digest(a),open2=digest(b)
  if(JSON.stringify(open1)!==JSON.stringify(open2))throw Error(JSON.stringify({low,open1,open2}))
  console.log(JSON.stringify({low,closed:original,open:open1}))
  disposeRooms(a,b)
}
const samples={before:[],after:[]}
for(let i=0;i<9;i++)for(const [label,make] of (i%2?[['before',before],['after',after]]:[['after',after],['before',before]])){
  globalThis.gc?.()
  const start=performance.now()
  const {body}=make(true)
  const elapsed=performance.now()-start
  if(i>=2)samples[label].push(elapsed)
  disposeRooms(body)
}
const median=x=>[...x].sort((a,b)=>a-b)[Math.floor(x.length/2)]
console.log(JSON.stringify({samples,medianBefore:median(samples.before),medianAfter:median(samples.after),engine:process.version}))
