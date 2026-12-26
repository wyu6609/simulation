import * as T from 'three'
import { registerVariants } from '../disposeRooms.js'

// Render-only index LOD. Keep the exact positions, packed normals, materials,
// hinges and raycast geometry. Merge vertices within small local cells,
// never across finish, color or sharp normal boundaries. No extra vertex
// buffers are uploaded; only the alternate element buffer is allocated.
const chunk = 96 * 3
export function lowIndex(g, cell) {
  const p = g.attributes.position, n = g.attributes.normal
  if (!g.index || g.index.count < 1500 || !n || g.groups.length ||
      Object.keys(g.morphAttributes).length) return
  const ids = g.index.array, remap = new Uint32Array(p.count)
  const table = new Map(), finish = g.attributes.finish, color = g.attributes.color
  // Pearl coordinates are in metres and all rigid parts fit in this
  // range. Fail open rather than alias cells for a future large model.
  for (let i=0;i<p.count;i++) {
    const x=Math.round(p.getX(i)/cell), y=Math.round(p.getY(i)/cell), z=Math.round(p.getZ(i)/cell)
    if (Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>=512) return
    const normal=(Math.round(n.getX(i))+1)*9+(Math.round(n.getY(i))+1)*3+Math.round(n.getZ(i))+1
    const tint=color ? Math.round(color.getX(i)*15)*256+Math.round(color.getY(i)*15)*16+Math.round(color.getZ(i)*15) : 0
    const key=((((finish?.getX(i) ?? 0)*4096+tint)*27+normal)*1024+x+512)*1048576+(y+512)*1024+z+512
    if (!Number.isSafeInteger(key)) return
    let first=table.get(key)
    if (first===undefined) { first=i; table.set(key,i) }
    remap[i]=first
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
  const geometry=new T.BufferGeometry()
  for (const [name,attr] of Object.entries(g.attributes)) geometry.setAttribute(name,attr)
  geometry.setIndex(new T.BufferAttribute(out.slice(0,used),1))
  if (!g.boundingBox) g.computeBoundingBox()
  if (!g.boundingSphere) g.computeBoundingSphere()
  geometry.boundingBox=g.boundingBox.clone()
  geometry.boundingSphere=g.boundingSphere.clone()
  function range(start,count) {
    const first=offsets[Math.floor(start/chunk)]
    const last=offsets[Math.min(offsets.length-1,Math.ceil((start+count)/chunk))]
    geometry.setDrawRange(first,last-first)
  }
  return {geometry,range}
}

export function garageRenderLod(vehicle) {
  const variants=new Map(), parts=[], swapped=[]
  let prepared=false
  function prepare() {
    if (prepared) return
    prepared=true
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
      if (!variants.has(g)) variants.set(g,lowIndex(g,paint ? .012 : wheel ? .016 : .025))
      const lod=variants.get(g)
      if (!lod) return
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
    })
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
  return {prepare,apply,restore,dispose}
}
