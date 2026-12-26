import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {parkedRuns,parkedRunTree,candidateRuns,runSize} from '../src/garage/parkedRuns.js'

test('the spatial picking tree returns exactly the same run IDs as brute force',()=>{
  const g=new T.BufferGeometry(),p=[],ids=[]
  // A deliberately shuffled 8 x 8 grid of rigid sheets; every triangle
  // run occupies a different local box.
  for(let i=0;i<64;i++) {
    const tile=(i*37)%64, x=tile%8, y=tile>>3, j=p.length/3
    p.push(x,y,0,x+.6,y,0,x,y+.6,0)
    for(let k=0;k<runSize;k+=3) ids.push(j,j+1,j+2)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setIndex(ids)
  const boxes=parkedRuns(g), tree=parkedRunTree(g), out=[], stack=[]
  assert.ok(tree.nodes.length>1)
  assert.equal(parkedRunTree(g),tree)
  for(let x=-1;x<9;x+=.3) for(let y=-1;y<9;y+=.3) {
    const ray=new T.Ray(new T.Vector3(x,y,4),new T.Vector3(.02,-.01,-1).normalize())
    const brute=boxes.flatMap((box,i)=>ray.intersectsBox(box)?[i]:[])
    assert.deepEqual(candidateRuns(g,ray,out,stack).sort((a,b)=>a-b),brute)
  }
  assert.equal(stack.length,0)
})
