import * as T from 'three'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {makePearl,makeWheels,rig} from '../src/garage/pearl.js'
import {parkingDetail} from '../src/garage/parkingDetail.js'
import {panelPicker as after} from '../src/garage/level.js'
import assert from 'node:assert/strict'
const {panelPicker:before}=await import(pathToFileURL(resolve(process.argv[2],'src/garage/level.js')).href)
const canvas=()=>new Proxy({},{get:(o,k)=>o[k]||canvas})
globalThis.document={createElement:canvas};globalThis.window={matchMedia:()=>({matches:false})};globalThis.Path2D=class {}
const {body}=makePearl(true), vehicle=new T.Group()
vehicle.rotation.y=Math.PI/2;vehicle.position.z=-2.35;vehicle.add(body,makeWheels())
const pose=rig(body),detail=parkingDetail(vehicle), assembly={targets:{}}
const a=before(vehicle,assembly,[],()=>{}),b=after(vehicle,assembly,[],()=>{})
const ray=new T.Raycaster(), target=new T.Vector3()
const rays=[]
for(let i=0;i<24;i++){
  const angle=i*Math.PI/12, x=4.1*Math.sin(angle), z=-2.35+4.1*Math.cos(angle)
  for(let j=0;j<11;j++)for(let k=0;k<5;k++){
    const origin=new T.Vector3(x,.85+k*.22,z)
    target.set((j-5)*.23,.25+k*.31,-2.35+Math.sin(j)*1.4)
    rays.push(new T.Ray(origin,target.clone().sub(origin).normalize()))
  }
}

for(const [name,tier,panel] of [['closed',1,{}],['open',1,{frontLeft:1,rearRight:1,hood:1,hatch:1}],['safe',0,{}]]){
  pose(panel);detail({x:0,z:4},true,tier);a.refresh();b.refresh()
  function run(p){const out=[];const start=performance.now();for(const r of rays){ray.ray.copy(r);out.push(p.hit(ray)?.label??null)}return {out,ms:performance.now()-start}}
  const first=run(a),second=run(b);assert.deepEqual(second.out,first.out)
  const samples={baseline:[],candidate:[]}
  for(let i=0;i<6;i++)for(const [key,p] of (i%2?[['candidate',b],['baseline',a]]:[['baseline',a],['candidate',b]])){
    const result=run(p);assert.deepEqual(result.out,first.out);samples[key].push(result.ms)
  }
  console.log(JSON.stringify({name,rays:rays.length,matched:first.out.filter(Boolean).length,samples}))
}
