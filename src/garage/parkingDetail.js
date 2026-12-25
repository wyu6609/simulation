import * as THREE from 'three'

// The exploded-view asset stores each triangle separately for servicing.
// Reindex rigid batches while parked. Use the full vertex tuple for equality
// (including colors, normals and UV seams), with no position quantization.
// Open addressing avoids millions of temporary strings during first entry.
export function indexRigid(g) {
  if (g.index || Object.keys(g.morphAttributes).length) return
  const attrs = Object.values(g.attributes)
  const {position:pos} = g.attributes
  if (pos.count<300 || attrs.some(a=>a.isInterleavedBufferAttribute || a.count!==pos.count ||
      a.isInstancedBufferAttribute || a.usage!==THREE.StaticDrawUsage)) return
  const count = pos.count, mask = (1 << Math.ceil(Math.log2(count*1.5)))-1
  const table = new Uint32Array(mask+1), ids = new Uint32Array(count)
  const words = new Uint32Array(pos.array.buffer,pos.array.byteOffset,3*count)
  const unique = new Uint32Array(count)
  let used = 0
  for (let i=0;i<count;i++) {
    let h = Math.imul(words[3*i],73856093) ^ Math.imul(words[3*i+1],19349663) ^
            Math.imul(words[3*i+2],83492791)
    h = (h ^ (h>>>16)) & mask
    search: while (table[h]) {
      const j = unique[table[h]-1]
      for (const {array,itemSize:n} of attrs) {
        for (let k=0;k<n;k++) if (array[i*n+k]!==array[j*n+k]) {
          h = (h+1)&mask
          continue search
        }
      }
      break
    }
    if (!table[h]) {
      unique[used] = i
      table[h] = ++used
    }
    ids[i] = table[h]-1
  }
  if (used>=count*.83) return
  for (const [name,a] of Object.entries(g.attributes)) {
    const n = a.itemSize
    const data = new a.array.constructor(used*n)
    for(let i=0;i<used;i++) for(let j=0;j<n;j++) data[i*n+j] = a.array[unique[i]*n+j]
    g.setAttribute(name,new THREE.BufferAttribute(data,n,a.normalized))
  }
  g.setIndex(used<65535 ? new THREE.Uint16BufferAttribute(ids,1) : new THREE.BufferAttribute(ids,1))
}

export function parkingDetail(vehicle) {
  const processed = new Set()
  vehicle.traverse(o=>{
    if (!o.isMesh || o.isSkinnedMesh || o.parent.name==='Gear selector' || processed.has(o.geometry)) return
    processed.add(o.geometry)
    indexRigid(o.geometry)
  })
  vehicle.updateMatrixWorld(true)
  vehicle.traverse(o=>{
    if (o.userData.panel || o.userData.liftgateStrut || o.isPoints || o.name.endsWith(' needle')) return
    o.matrixAutoUpdate = false
  })
  const wheels = vehicle.getObjectByName('18-inch SE wheels')
  return eye=>{
    const x = eye.x, z = eye.z-vehicle.position.z
    // A wheel hidden fully behind the rocker and cabin floor cannot be
    // seen by the standing camera. Keep all four at diagonal approaches.
    const side = Math.abs(x) > Math.abs(z)*1.8 && Math.abs(x)>1.35
    for (const hub of wheels.children) hub.visible = !side || x*hub.position.z>0
  }
}
