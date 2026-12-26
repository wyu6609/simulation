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
