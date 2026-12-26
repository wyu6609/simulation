import * as THREE from 'three'
import { boundsOfRun } from './parkingDetail.js'

// One paint batch can span the entire car. Bound consecutive runs of
// triangles in local space once so turning the camera doesn't test every
// triangle on the car. Raycast the candidate ranges with Three's normal
// sidedness, UV and transform logic, then restore the current render LOD.
const runs = new WeakMap()
export const runSize = 96*3
export function parkedRuns(g) {
  if (runs.has(g)) return runs.get(g)
  const index = g.index?.array
  if (!index || index.length<8*runSize) return
  const boxes = [], bounds = new THREE.Box3()
  for (let start=0;start<index.length;start+=runSize) {
    const box = boundsOfRun(g,start,Math.min(start+runSize,index.length),new THREE.Box3())
    boxes.push(box)
    bounds.union(box)
  }
  g.boundingBox = bounds
  runs.set(g,boxes)
  return boxes
}

// A median split of the already bounded triangle runs. Build once for
// sizable rigid batches; small meshes keep their cheap linear test.
// The leaves still contain the exact original run IDs, so no ray or
// triangle is discarded simply because a display LOD is active.
const trees=new WeakMap()
export function parkedRunTree(g) {
  if (trees.has(g)) return trees.get(g)
  const boxes=parkedRuns(g)
  if (!boxes || boxes.length<24) return
  const order=Array.from({length:boxes.length},(_,i)=>i)
  const nodes=[]
  function split(start,end) {
    const box=new THREE.Box3(), center=new THREE.Box3()
    for(let i=start;i<end;i++) {
      const b=boxes[order[i]]
      box.union(b)
      center.expandByPoint(b.getCenter(point))
    }
    const id=nodes.length
    const node={box,start,end,left:-1,right:-1}
    nodes.push(node)
    if(end-start>6) {
      center.getSize(size)
      const axis=size.x>=size.y && size.x>=size.z ? 'x' : size.y>=size.z ? 'y' : 'z'
      const sorted=order.slice(start,end).sort((a,b)=>
        boxes[a].min[axis]+boxes[a].max[axis]-boxes[b].min[axis]-boxes[b].max[axis])
      for(let i=0;i<sorted.length;i++) order[start+i]=sorted[i]
      const mid=(start+end)>>1
      node.left=split(start,mid)
      node.right=split(mid,end)
    }
    return id
  }
  const point=new THREE.Vector3(),size=new THREE.Vector3()
  split(0,order.length)
  const tree={nodes,order,boxes}
  trees.set(g,tree)
  return tree
}

// Both scratch arrays are owned by the picker. No per-query lists,
// recursion frames or temporary Box3 allocations during camera input.
export function candidateRuns(g,ray,out,stack) {
  out.length=stack.length=0
  const tree=parkedRunTree(g)
  if(!tree) {
    const boxes=parkedRuns(g)
    if(!boxes) out.push(0)
    else for(let i=0;i<boxes.length;i++) if(ray.intersectsBox(boxes[i])) out.push(i)
    return out
  }
  const {nodes,order,boxes}=tree
  stack.push(0)
  while(stack.length) {
    const node=nodes[stack.pop()]
    if(!ray.intersectsBox(node.box)) continue
    if(node.left!==-1) stack.push(node.left,node.right)
    else for(let j=node.start;j<node.end;j++) {
      const i=order[j]
      if(ray.intersectsBox(boxes[i])) out.push(i)
    }
  }
  return out
}
