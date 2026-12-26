import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { seatedPair } from '../src/deskSeat.js'

// Separate reference passes, as before sharing masks and normals.
function reference(g,eye,screen,radius=0) {
  const samples=radius?[-radius,radius].flatMap(x=>[-radius,radius].map(z=>eye.clone().add(new T.Vector3(x,0,z)))):[eye]
  const p=g.attributes.position, ids=g.index.array
  function blocker(v,e) {
    if(v.y<.759){
      const k=(e.y-.76)/(e.y-v.y), z=e.z+k*(v.z-e.z), x=e.x+k*(v.x-e.x)
      if(z>.19&&z<1.01&&Math.abs(x)<1.04)return 1
    }
    if(v.z<screen.z-.002){
      const k=(e.z-screen.z)/(e.z-v.z)
      if(Math.abs(e.x+k*(v.x-e.x)-screen.x)<.435&&Math.abs(e.y+k*(v.y-e.y)-screen.y)<.18)return 2
    }
    return 0
  }
  const result=[]
  for(let i=0;i<ids.length;i+=3){
    const vertices=Array.from(ids.subarray(i,i+3),j=>new T.Vector3().fromBufferAttribute(p,j))
    const mask=vertices.reduce((m,v)=>m&samples.reduce((m,e)=>m&blocker(v,e),3),3)
    if(mask)continue
    const [a,b,c]=vertices
    const n=b.sub(a).cross(c.sub(a))
    if(n.dot(a.sub(eye))>radius*Math.hypot(n.x,n.z)+.0001*n.length())continue
    result.push(...ids.subarray(i,i+3))
  }
  return new ids.constructor(result)
}

test('shared seated pass produces exactly the independent fixed and swivel indices',()=>{
  let seed=91
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const eye=new T.Vector3(.15,1.24,1.28),radius=.18,axis=eye.clone().add(new T.Vector3(0,0,radius))
  const screen=new T.Vector3(.15,1.125,.36)
  const positions=Float32Array.from({length:9000},(_,i)=>i%3===0?random()*2.4-1.2:i%3===1?random()*1.6:random()*1.8-.2)
  for(const Index of [Uint16Array,Uint32Array]){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(positions,3))
    g.setIndex(new T.BufferAttribute(Index.from({length:12000},()=>Math.floor(random()*3000)),1))
    g.computeBoundingBox();g.computeBoundingSphere()
    const pair=seatedPair(g,eye,axis,screen,radius)
    for(const [i,expected] of [reference(g,eye,screen),reference(g,axis,screen,radius)].entries()){
      assert.deepEqual(pair[i].index.array,expected)
      assert.equal(pair[i].attributes.position,g.attributes.position)
      assert.equal(pair[i].boundingBox,g.boundingBox)
      assert.equal(pair[i].boundingSphere,g.boundingSphere)
    }
  }
})
