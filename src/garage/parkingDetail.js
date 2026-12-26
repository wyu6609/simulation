import * as THREE from 'three'
import { batchParkedFinishes } from './parkedFinishes.js'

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

// Keep full-precision positions for hinges, glass seams and picking. Signed
// normalized shorts give a worst-case normal error below 0.000016 per axis.
function packNormals(g) {
  const normal = g.attributes.normal
  if (!normal || normal.isInterleavedBufferAttribute || normal.usage!==THREE.StaticDrawUsage ||
      !(normal.array instanceof Float32Array)) return
  const packed = new Int16Array(normal.array.length)
  for (let i=0;i<packed.length;i++) {
    packed[i] = Math.round(Math.max(-1,Math.min(1,normal.array[i]))*32767)
  }
  g.setAttribute('normal',new THREE.BufferAttribute(packed,3,true))
}

// The indexed, unskinned Pearl sheets use packed XYZ float positions.
export function boundsOfRun(g,start,end,box) {
  const a = g.attributes.position.array, index = g.index.array
  let x0 = Infinity, y0 = Infinity, z0 = Infinity
  let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
  for (let i=start;i<end;i++) {
    const j = index[i]*3, x = a[j], y = a[j+1], z = a[j+2]
    if (x<x0) x0=x
    if (y<y0) y0=y
    if (z<z0) z0=z
    if (x>x1) x1=x
    if (y>y1) y1=y
    if (z>z1) z1=z
  }
  box.min.set(x0,y0,z0)
  box.max.set(x1,y1,z1)
  return box
}

// Reuse Pearl's part boundaries. Keep small fittings at the end of opaque
// batches so a shorter draw range is enough for distant views. No
// alternate vertex buffers, uploads on approach or changes to glass order.
function distantRange(mesh) {
  const g = mesh.geometry, pieces = g.userData.pieces
  if (!pieces || !g.index || mesh.material.transparent || mesh.material.name === 'pearl-paint' ||
      mesh.material.isShaderMaterial || mesh.parent.name==='engine-bay') return
  const index = g.index.array
  const box = new THREE.Box3(), v = new THREE.Vector3()
  const large = [], small = []
  let start = 0
  for (const {end,assembly} of pieces) {
    // Leave the lenses, painted surfaces and door hardware intact.
    const limit = /^(dash|seats|doorCard)$/.test(assembly) ? .15 :
      /^(tail|curtBolt|lampHousing|gateLiner|doorEdgeSeal|trim)$/.test(assembly) ? .075 : 0
    const fine = limit && boundsOfRun(g,start,end,box).getSize(v).lengthSq()<limit*limit
    const batch = fine ? small : large
    batch.push({start,end,assembly})
    start = end
  }
  if (!small.length) return
  const copy = index.slice()
  let offset = 0
  pieces.length = 0
  for (const {start,end,assembly} of [...large,...small]) {
    index.set(copy.subarray(start,end),offset)
    offset += end-start
    pieces.push({end:offset,assembly})
  }
  return {mesh,count:large.length ? pieces[large.length-1].end : 0}
}

// A distant, low-power view doesn't need a separate shader and draw for
// every plastic trim finish. Collapse only opaque fittings into one indexed
// mesh per hinge. Keep Pearl paint, glass, lights, displays and all moving
// mechanisms untouched. Local cells never join different source finishes.
function compactTrim(vehicle) {
  const batches = new Map(), sources = [], copies = []
  vehicle.traverseVisible(mesh=>{
    const m = mesh.material
    if (!mesh.geometry?.userData.pieces || !mesh.geometry.index || !m.isMeshStandardMaterial ||
        !m.visible || m.name || m.map || m.transparent || m.emissive.getHex() ||
        m.userData.runningIntensity || m.userData.turnSide ||
        mesh.parent.name==='Gear selector' || mesh.parent.name==='engine-bay') return
    if (!batches.has(mesh.parent)) batches.set(mesh.parent,[])
    batches.get(mesh.parent).push(mesh)
  })
  const material = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})
  // Reuse one numeric cell table for this synchronous build. At most
  // 1.5 MiB of scratch; unusually large meshes retain Map semantics.
  let keys, values, mask
  for (const [parent,meshes] of batches) {
    let maxVertices=0, maxElements=0
    for (const {geometry:g} of meshes) {
      maxVertices += g.attributes.position.count
      maxElements += Math.min(g.index.count,g.drawRange.count)
    }
    const xyz = new Float32Array(3*maxVertices), normals = new Int16Array(3*maxVertices)
    const colors = new Uint8Array(3*maxVertices), indices = new Uint32Array(maxElements)
    const remap = new Uint32Array(maxVertices)
    let vertices = 0, cursor = 0
    for (const mesh of meshes) {
      const g = mesh.geometry, pos = g.attributes.position, n = g.attributes.normal
      const palette = mesh.material.userData.trimColors, ids = g.attributes.finish?.array
      const index = g.index.array, end = Math.min(g.drawRange.count,index.length)
      const packedCells = pos.count<=65536
      let fallback
      if (packedCells) {
        const capacity = 2**Math.ceil(Math.log2(Math.max(16,pos.count*2)))
        if (!keys || keys.length < capacity) {
          keys=new Float64Array(capacity); values=new Uint32Array(capacity); mask=capacity-1
        } else values.fill(0)
      }
      remap.fill(0,0,pos.count)
      for (let i=0;i<end;i++) {
        const src = index[i]
        if (remap[src]) continue
        const x = pos.getX(src), y = pos.getY(src), z = pos.getZ(src)
        // Two centimetres span roughly one pixel on a 360p phone
        // across the aisle. Use the source vertex, never a grid centre.
        const id = ids ? ids[src] : 0
        const cell = id*1073741824+Math.round(x*50)*1048576+Math.round(y*50)*1024+Math.round(z*50)
        let target, slot=-1
        if (packedCells && Number.isSafeInteger(cell)) {
          let hash=(cell|0)^Math.floor(cell/4294967296)
          hash=Math.imul(hash^(hash>>>16),0x7feb352d)
          hash=Math.imul(hash^(hash>>>15),0x846ca68b)
          slot=(hash^(hash>>>16))&mask
          // Compare the original numeric cell, not its 32-bit hash.
          while(values[slot] && keys[slot]!==cell) slot=(slot+1)&mask
          target=values[slot]-1
        } else {
          fallback??=new Map()
          target=fallback.get(cell)??-1
        }
        if(target<0){
          target=vertices++
          if(slot>=0){keys[slot]=cell; values[slot]=target+1}
          else fallback.set(cell,target)
          const k = 3*target
          xyz[k]=x; xyz[k+1]=y; xyz[k+2]=z
          normals[k]=n.array[3*src]; normals[k+1]=n.array[3*src+1]; normals[k+2]=n.array[3*src+2]
          const {r,g:green,b} = palette ? palette[id] : mesh.material.color
          colors[k]=Math.round(255*r); colors[k+1]=Math.round(255*green); colors[k+2]=Math.round(255*b)
        }
        remap[src] = target+1
      }
      for (let i=0;i<end;i+=3) {
        const a=remap[index[i]], b=remap[index[i+1]], c=remap[index[i+2]]
        if (a===b || b===c || a===c) continue
        indices[cursor++]=a-1; indices[cursor++]=b-1; indices[cursor++]=c-1
      }
      sources.push({mesh,mask:mesh.layers.mask})
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.BufferAttribute(xyz.slice(0,vertices*3),3))
    geometry.setAttribute('normal',new THREE.BufferAttribute(normals.slice(0,vertices*3),3,true))
    geometry.setAttribute('color',new THREE.BufferAttribute(colors.slice(0,vertices*3),3,true))
    geometry.setIndex(vertices<65536 ? new THREE.Uint16BufferAttribute(indices.subarray(0,cursor),1)
      : new THREE.BufferAttribute(indices.slice(0,cursor),1))
    const trim = new THREE.Mesh(geometry,material)
    trim.userData.distantTrim = true
    trim.matrixAutoUpdate = false
    copies.push(trim)
    parent.add(trim)
  }
  function display(enabled) {
    // Keep the full-resolution geometry available to the custom picker.
    for (const {mesh,mask} of sources) mesh.layers.mask = enabled ? 0 : mask
    for (const trim of copies) trim.visible = enabled
  }
  function dispose() {
    display(false)
    for (const trim of copies) {
      trim.removeFromParent()
      trim.geometry.dispose()
    }
    material.dispose()
  }
  return {display,dispose}
}

export function parkingDetail(vehicle) {
  const processed = new Set(), ranges = []
  vehicle.traverse(o=>{
    if (!o.isMesh || o.isSkinnedMesh || o.parent.name==='Gear selector' || processed.has(o.geometry)) return
    processed.add(o.geometry)
    indexRigid(o.geometry)
    packNormals(o.geometry)
  })
  const trimLighting = batchParkedFinishes(vehicle,boundsOfRun)
  processed.clear()
  vehicle.traverse(o=>{
    if (!o.isMesh || o.isSkinnedMesh || o.parent.name==='Gear selector' || processed.has(o.geometry)) return
    processed.add(o.geometry)
    const range = distantRange(o)
    if (range) ranges.push(range)
  })
  vehicle.updateMatrixWorld(true)
  vehicle.traverse(o=>{
    if (o.userData.panel || o.userData.liftgateStrut || o.isPoints || o.name.endsWith(' needle')) return
    o.matrixAutoUpdate = false
  })
  const wheels = vehicle.getObjectByName('18-inch SE wheels')
  const hubs = wheels.children.map(hub=>{
    const face = [], hardware = []
    hub.traverse(o=>{
      if (!o.isMesh || o.name==='All-terrain tread and casing') return
      if (o.name==='Black alloy' || o.name==='Inner barrel and brake shield') face.push(o)
      else hardware.push(o)
    })
    return {hub,face,hardware}
  })
  let distant = false, lastSide, lastFace, lastTier, trim
  function update(eye,low=false,tier=1,constrained=false) {
    const x = eye.x, z = eye.z-vehicle.position.z
    const distance2=x*x+z*z
    // On a struggling Low device, omit only sub-15 cm fittings a little
    // sooner. Keep the close inspection zone and every panel/picker intact.
    const tight = tier===1 && constrained
    const far = low ? distance2>(distant ? (tight ? 4.4 : 4.8) : (tight ? 4.9 : 5.3))**2 :
      tier===2 && distance2>(distant ? 6.9 : 7.6)**2
    const ultra = tier===0
    const side = Math.abs(x)>Math.abs(z)*1.8 && Math.abs(x)>1.35 ? Math.sign(x) : 0
    const facing = low && Math.abs(x)>=.8 ? Math.sign(x) : 0
    if (distant===far && side===lastSide && facing===lastFace && lastTier===tier) return false
    if (lastTier!==tier) trimLighting?.(tier<=1)
    lastTier = tier
    lastSide = side
    lastFace = facing
    if (far!==distant) {
      distant = far
      for (const {mesh,count} of ranges) {
        mesh.visible = !far || count>0
        mesh.geometry.setDrawRange(0,far ? count : Infinity)
      }
    }
    // At diagonal approaches retain the outer tire silhouette. Its farther
    // outboard face is hidden by the casing, floor and wheel well.
    for (const {hub,face,hardware} of hubs) {
      hub.visible = side*hub.position.z>=0
      const show = facing*hub.position.z>=0
      for (const part of face) part.visible = show
      for (const part of hardware) part.visible = show && !(low && far)
    }
    if (ultra && far) trim ??= compactTrim(vehicle)
    trim?.display(ultra && far)
    if (!ultra && trim) {
      trim.dispose()
      trim = null
    }
    return true
  }
  update.dispose = () => trim?.dispose()
  return update
}
