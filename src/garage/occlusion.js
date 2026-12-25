import { Vector3 } from 'three'
import { dividers } from './architecturalSurfaces.js'

// Perspective projection of an interval at both depth extremes of a
// bounding box. The extrema cover all eight projected corners. Fail open
// for any box crossing the occluder plane or grazing a silhouette.
function inside(t0,t1,eye,lo,hi,left,right) {
  const a=lo-eye, b=hi-eye
  return eye+Math.min(t0*a,t1*a)>left && eye+Math.max(t0*b,t1*b)<right
}

export function behindZ(eye,box,z,left,right,bottom,top) {
  const a=box.min, b=box.max, d=z-eye.z
  if (d>0 ? a.z<=z : d===0 || b.z>=z) return false
  const t0=d/(a.z-eye.z), t1=d/(b.z-eye.z)
  return inside(t0,t1,eye.x,a.x,b.x,left,right) && inside(t0,t1,eye.y,a.y,b.y,bottom,top)
}

function behindX(eye,box,x,left,right,bottom,top) {
  const a=box.min, b=box.max, d=x-eye.x
  if (d>0 ? a.x<=x : d===0 || b.x>=x) return false
  const t0=d/(a.x-eye.x), t1=d/(b.x-eye.x)
  return inside(t0,t1,eye.z,a.z,b.z,left,right) && inside(t0,t1,eye.y,a.y,b.y,bottom,top)
}

// Only the reinforced core of each column is solid from floor to beam.
// These faces sit 2 cm inside the structure, excluding signs and guards.
const columns = dividers.slice(1,-1).flatMap(x=>[.19,-6.62].map(z=>({x,z})))
export function behindColumn(eye,box) {
  for (let i=0;i<columns.length;i++) {
    const {x,z}=columns[i]
    const dx=eye.x-x, dz=eye.z-z
    if (Math.abs(dx)>.32 && behindX(eye,box,x+Math.sign(dx)*.32,z-.32,z+.32,0,3.14)) return true
    if (Math.abs(dz)>.32 && behindZ(eye,box,z+Math.sign(dz)*.32,x-.32,x+.32,0,3.14)) return true
  }
  return false
}

// Fixed opaque sheets in Pearl. Never infer solidity from the car's
// silhouette, windshield, wheel wells or transparent headlamp covers.
function insidePearl(eye,box,z) {
  if (behindZ(eye,box,z+.937,-.69,.69,.45,.96)) return true // firewall
  // The grille backing curves between two depths. A ray must cross
  // both inset rectangles to be guaranteed to hit the real surface.
  if (behindZ(eye,box,z+2.25,-.73,.73,.33,.99) &&
      behindZ(eye,box,z+1.94,-.73,.73,.33,.99)) return true
  const side=eye.x<0 ? -.805 : .805
  return behindX(eye,box,side,z-.12,z+.68,.38,1.06) ||
         behindX(eye,box,side,z-.68,z-.28,.38,1.06)
}

export function pearlOcclusion(vehicle) {
  const parts=[], blocked=[], hidden=[]
  const last=new Vector3(Infinity,Infinity,Infinity)
  const z=vehicle.position.z
  vehicle.updateMatrixWorld(true)
  vehicle.traverse(mesh=>{
    if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.material.isShaderMaterial ||
        mesh.geometry.morphAttributes.position || mesh.userData.liftgateStrut) return
    const g=mesh.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    // Parked hybrid motion is sub-centimetre. Pad the rest pose rather
    // than reprojecting every vertex on every frame.
    const bounds=g.boundingBox.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(.025)
    if (!bounds.isEmpty()) parts.push({mesh,bounds})
  })
  function apply(eye,panels) {
    // The precomputed bounds describe the closed pose only. Restore
    // every part before a hinge moves, even when the viewer stands still.
    if (panels && (panels.hood || panels.hatch || panels.frontLeft || panels.frontRight ||
        panels.rearLeft || panels.rearRight)) return
    if (!last.equals(eye)) {
      last.copy(eye)
      blocked.length=0
      for (let i=0;i<parts.length;i++) {
        const {mesh,bounds}=parts[i]
        if (insidePearl(eye,bounds,z)) blocked.push(mesh)
      }
    }
    for (let i=0;i<blocked.length;i++) {
      const mesh=blocked[i]
      if (!mesh.visible) continue
      hidden.push(mesh)
      mesh.visible=false
    }
  }
  function restore() {
    while (hidden.length) hidden.pop().visible=true
  }
  return {apply,restore}
}
