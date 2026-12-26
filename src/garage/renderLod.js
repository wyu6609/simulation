import * as T from 'three'
import { registerVariants } from '../disposeRooms.js'
import { validGarageLodRecord } from './lodCache.js'

// Render-only index LOD. Keep the exact positions, packed normals, materials,
// hinges and raycast geometry. Merge vertices within small local cells,
// never across finish, color or sharp normal boundaries. No extra vertex
// buffers are uploaded; only the alternate element buffer is allocated.
const chunk = 96 * 3
export function lowIndex(g, cell) {
  const p = g.attributes.position, n = g.attributes.normal
  if (!g.index || g.index.count < 1500 || !n || g.groups.length ||
      Object.keys(g.morphAttributes).length) return
  const ids = g.index.array
  // A bounded open-addressing table avoids boxed number keys and Map
  // growth churn. Retain the representative index for exact comparisons.
  const capacity=2**Math.ceil(Math.log2(Math.max(16,p.count*1.5)))
  // Optional simplification fails open for unusually large future
  // assets instead of risking a huge contiguous scratch allocation.
  if (capacity>2**20) return
  let table, keys, remap
  try {
    table=new Uint32Array(capacity)
    keys=new Float64Array(p.count)
    remap=new Uint32Array(p.count)
  } catch { return }
  const mask=capacity-1, finish=g.attributes.finish, color=g.attributes.color
  const standard=T.BufferAttribute.prototype
  const packedNormal=n.isBufferAttribute && n.itemSize===3 && n.normalized &&
    n.array instanceof Int16Array && n.getX===standard.getX && n.getY===standard.getY && n.getZ===standard.getZ
  const raw=packedNormal ? n.array : null
  const xyz=p.isBufferAttribute && p.itemSize===3 && !p.normalized &&
    p.array instanceof Float32Array && p.getX===standard.getX && p.getY===standard.getY && p.getZ===standard.getZ ? p.array : null
  const finishes=finish?.isBufferAttribute && finish.itemSize===1 && !finish.normalized &&
    finish.array instanceof Uint8Array && finish.getX===standard.getX ? finish.array : null
  const rgb=color?.isBufferAttribute && color.itemSize===3 && color.normalized &&
    color.array instanceof Uint8Array && color.getX===standard.getX && color.getY===standard.getY && color.getZ===standard.getZ ? color.array : null
  // Three's signed-normalized short maps to [-1,1]. These thresholds
  // are exactly Math.round(denormalize(v)), including -32768.
  const direction = v => v < -16383 ? -1 : v > 16383 ? 1 : 0
  // Pearl coordinates are in metres and all rigid parts fit in this
  // range. Fail open rather than alias cells for a future large model.
  for (let i=0;i<p.count;i++) {
    const j=i*3
    const x=Math.round((xyz ? xyz[j] : p.getX(i))/cell)
    const y=Math.round((xyz ? xyz[j+1] : p.getY(i))/cell)
    const z=Math.round((xyz ? xyz[j+2] : p.getZ(i))/cell)
    if (Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>=512) return
    const normal=raw ? (direction(raw[i*3])+1)*9+(direction(raw[i*3+1])+1)*3+direction(raw[i*3+2])+1 :
      (Math.round(n.getX(i))+1)*9+(Math.round(n.getY(i))+1)*3+Math.round(n.getZ(i))+1
    const tint=rgb ? Math.round(rgb[j]/17)*256+Math.round(rgb[j+1]/17)*16+Math.round(rgb[j+2]/17) :
      color ? Math.round(color.getX(i)*15)*256+Math.round(color.getY(i)*15)*16+Math.round(color.getZ(i)*15) : 0
    const material=finishes ? finishes[i] : finish?.getX(i) ?? 0
    const key=(((material*4096+tint)*27+normal)*1024+x+512)*1048576+(y+512)*1024+z+512
    if (!Number.isSafeInteger(key)) return
    // Keys can exceed 32 bits. Hash both words but compare the complete
    // safe-integer value, so collision resolution preserves old results.
    let h=Math.imul(key|0,0x9e3779b1)^Math.imul(Math.floor(key/4294967296),0x85ebca6b)
    h=Math.imul(h^(h>>>16),0x7feb352d)
    h=(h^(h>>>15))&mask
    while (table[h] && keys[table[h]-1]!==key) h=(h+1)&mask
    if (!table[h]) {
      keys[i]=key
      table[h]=i+1
    }
    remap[i]=table[h]-1
  }
  const out=new ids.constructor(ids.length), offsets=new Uint32Array(Math.ceil(ids.length/chunk)+1)
  let used=0
  for (let i=0;i<ids.length;i+=3) {
    if (i%chunk===0) offsets[i/chunk]=used
    const a=remap[ids[i]], b=remap[ids[i+1]], c=remap[ids[i+2]]
    if (a===b || b===c || a===c) continue
    out[used++]=a; out[used++]=b; out[used++]=c
  }
  offsets[offsets.length-1]=used
  // Never exchange a solid tiny object for an empty mesh, or add an
  // alternate GPU allocation where simplification did not pay for itself.
  if (!used || used>ids.length*.82) return
  return variant(g,out.slice(0,used),offsets)
}

function variant(g,indices,offsets) {
  const geometry=new T.BufferGeometry()
  for (const [name,attr] of Object.entries(g.attributes)) geometry.setAttribute(name,attr)
  geometry.setIndex(new T.BufferAttribute(indices,1))
  if (!g.boundingBox) g.computeBoundingBox()
  if (!g.boundingSphere) g.computeBoundingSphere()
  geometry.boundingBox=g.boundingBox.clone()
  geometry.boundingSphere=g.boundingSphere.clone()
  function range(start,count) {
    const first=offsets[Math.floor(start/chunk)]
    const last=offsets[Math.min(offsets.length-1,Math.ceil((start+count)/chunk))]
    geometry.setDrawRange(first,last-first)
  }
  return {geometry,range,offsets}
}

// The revision covers the generator. Sample source bytes as a second
// layout check, including geometries with the same counts and names.
function sampledBytes(array) {
  if(!array)return 0
  const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength)
  let hash=2166136261
  for(let i=0;i<32;i++){
    const k=Math.floor((bytes.length-1)*i/31)
    hash=Math.imul(hash^bytes[k],16777619)
  }
  return hash>>>0
}
export function garageRenderLod(vehicle) {
  const variants=new Map(), parts=[], swapped=[]
  let prepared=false,cacheHit=false
  function prepare(cache,collect=false) {
    if (prepared) return
    prepared=true
    const eligible=[],sources=new Map()
    vehicle.traverse(mesh=>{
      const m=mesh.material, g=mesh.geometry
      if (!mesh.isMesh || mesh.isSkinnedMesh || !m?.isMeshStandardMaterial ||
          m.transparent || m.map || m.alphaMap || m.normalMap || m.emissive?.getHex() ||
          mesh.userData.liftgateStrut || mesh.parent.name==='Gear selector' ||
          mesh.name.endsWith(' needle') || m.userData.runningIntensity || m.userData.turnSide) return
      // Preserve body creases and wheel silhouette more closely than
      // hidden cabin, brake or underbody detail.
      const paint=m.name==='pearl-paint'
      const wheel=mesh.name==='All-terrain tread and casing' || mesh.name==='Black alloy'
      if (!sources.has(g)) {
        const cell=paint ? .012 : wheel ? .016 : .025
        sources.set(g,{mesh,cell})
      }
      eligible.push(mesh)
    })
    const rows=[]
    for (const [g,{mesh,cell}] of sources) {
      const vertices=g.attributes.position.count,count=g.index?.count ?? 0
      const signature=cache || collect ? JSON.stringify([mesh.name,mesh.parent.name,mesh.material.name,vertices,count,cell,
        g.index?.array.constructor.name,sampledBytes(g.index?.array),g.groups.length,Object.keys(g.morphAttributes),
        ...Object.entries(g.attributes).map(([name,a])=>[name,a.array.constructor.name,a.count,a.itemSize,a.normalized,sampledBytes(a.array)])]) : undefined
      rows.push({g,signature,vertices,count,cell})
    }
    const hit=cache && validGarageLodRecord(cache) && cache.length===rows.length && rows.every((row,i)=>row.signature===cache[i].signature &&
      row.vertices===cache[i].vertices && row.count===cache[i].count && row.cell===cache[i].cell &&
      (!cache[i].indices || cache[i].indices.constructor===row.g.index?.array.constructor))
    cacheHit=!!hit
    // A valid cache hit needs no new record or write. A layout mismatch
    // still collects a fresh record for the writable cache connection.
    const entries=collect && !hit ? [] : undefined
    for(let i=0;i<rows.length;i++){
      const {g,signature,vertices,count,cell}=rows[i], saved=hit && cache[i]
      const lod=saved ? saved.indices ? variant(g,saved.indices,saved.offsets) : undefined : lowIndex(g,cell)
      variants.set(g,lod)
      if(entries)entries.push({signature,vertices,count,cell,indices:lod?.geometry.index.array??null,offsets:lod?.offsets??null})
    }
    for (const mesh of eligible) {
      const g=mesh.geometry, lod=variants.get(g)
      if (!lod) continue
      let panel, engine=false
      for (let node=mesh;node!==vehicle;node=node.parent) {
        panel ??= node.userData.panel
        engine ||= node.name==='engine-bay'
      }
      // Context loss happens between draws, when the original geometry
      // is active. Retire the inactive variant's old Three.js GL listeners
      // along with its shared attributes before WebGLRenderer rebuilds.
      registerVariants(mesh,g,lod.geometry)
      parts.push({mesh,g,lod,panel,engine})
    }
    return entries
  }
  function apply(panels) {
    prepare()
    // The original geometry stays in the picker and occlusion system.
    // Only swap after visibility/crop, then restore before the next frame.
    for (const part of parts) {
      const {mesh,g,lod,panel,engine}=part
      if (!mesh.visible || !mesh.layers.mask || !g.drawRange.count ||
          (panel && panels?.[panel]) || (engine && panels?.hood)) continue
      lod.range(g.drawRange.start,g.drawRange.count)
      mesh.geometry=lod.geometry
      swapped.push(part)
    }
  }
  function restore() {
    while (swapped.length) {
      const {mesh,g}=swapped.pop()
      mesh.geometry=g
    }
  }
  function dispose() {
    restore()
    for (const part of parts) registerVariants(part.mesh)
    for (const lod of variants.values()) lod?.geometry.dispose()
    variants.clear()
    parts.length=0
  }
  return {prepare,apply,restore,dispose,get cacheHit(){return cacheHit}}
}
