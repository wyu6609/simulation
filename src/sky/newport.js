import * as THREE from 'three'
import { trimCoast } from './coastRanges.js'
import { newportGlass } from './newportGlass.js'

// Site plan in metres, using positive depth for distance toward the Hudson.
// The retail deck and the promenade meet at the same waterfront datum.
export const newportLots = [
  // name, x, depth, podium width, length, residential storeys, yaw, plan
  ['Ellipse residences', -120, 150, 52, 48, 44, .17, 'drum'],
  ['Newport park residences', -117, 82, 42, 38, 42, .24, 'slab'],
  ['River Drive residences', -168, 179, 38, 30, 35, -.18, 'stone'],
  ['Newport waterfront residences', -204, 121, 54, 57, 38, .11, 'stone'],
  ['Newport pool terrace', -65, 171, 42, 42, 0, 0, 'terrace'],
  ['Exchange Place glass residences', 154, 94, 49, 51, 39, -.17, 'slab'],
  ['575 Washington Blvd', 212, 70, 63, 55, 27, -.12, 'office'],
]

const steel = 0x9aa5a6, silver = 0xd4d7d2, charcoal = 0x414e53, coping = 0xc4bfb3
const glass = 0x638085, bronze = 0x67584b, concrete = 0xafa99a
const point = ([x,z], y) => [x,y,z]
const width = (a,b) => Math.hypot(b[0]-a[0],b[1]-a[1])
const around = (x,z,w,d) => [
  [x-w/2,z+d/2], [x+w/2,z+d/2], [x+w/2,z-d/2], [x-w/2,z-d/2],
]

// One indexed mesh per lot. Each wall gets local UVs in bays and floors,
// so long continuous walls need only four vertices. Balconies actually
// recess into the building, with returns, a soffit and a separate guard.
function buildLot([name,x,depth,w,d,floors,yaw,plan], material, river) {
  const vertices = [], uv = [], finish = [], colors = [], ids = []
  const tint = new THREE.Color()
  // The camera always stays inside this apartment envelope, including
  // during sit/stand transitions. These towers are outside the river
  // capture. Exclude a planar face only if every eye sees its back.
  const a0 = new THREE.Vector3(), b0 = new THREE.Vector3(), d0 = new THREE.Vector3()
  const eye = new THREE.Vector3(), n = new THREE.Vector3()
  let angle = 0
  const c = Math.cos(yaw), s = Math.sin(yaw)
  function face(a,b,e,f,paint,surface=0,u=1,v=1,start=0) {
    a0.fromArray(a)
    n.crossVectors(b0.fromArray(b).sub(a0),d0.fromArray(f).sub(a0))
    if (angle) {
      n.set(c*n.x+s*n.z,n.y,c*n.z-s*n.x)
      a0.set(c*a0.x+s*a0.z,a0.y,c*a0.z-s*a0.x)
    }
    eye.set((n.x>0 ? 12 : -6)-x, (n.y>0 ? 4 : -1)-river-2, (n.z>0 ? 13 : -1)+depth)
    if (n.dot(eye.sub(a0)) < 0) return
    const offset = vertices.length/3
    tint.set(paint)
    for (const [i,j,k] of [a,b,e,f]) {
      if (angle) vertices.push(c*i+s*k,j,c*k-s*i)
      else vertices.push(i,j,k)
      finish.push(surface)
      colors.push(tint.r,tint.g,tint.b)
    }
    uv.push(start,0,start+u,0,start+u,v,start,v)
    ids.push(offset,offset+1,offset+2,offset,offset+2,offset+3)
  }
  function wall(a,b,y,h,color,surface=0,u=1,v=1,start=0) {
    face(point(a,y),point(b,y),point(b,y+h),point(a,y+h),color,surface,u,v,start)
  }
  function box(px,pz,y,breadth,length,h,paint,surface=0,top=paint,cap=0) {
    const border = around(px,pz,breadth,length)
    for (let i=0; i<4; i++) {
      const a = border[i], b = border[(i+1)%4]
      const bays = Math.max(1,Math.round(width(a,b)/1.58))
      const rows = surface === 4 ? h/.31 : Math.max(1,Math.round(h/3.6))
      wall(a,b,y,h,paint,surface,bays,rows,Math.floor(x)+i*37)
    }
    const [a,b,e,f] = border.map(t => point(t,y+h))
    face(a,b,e,f,top,cap,breadth/1.6,length/1.6)
  }

  // Storefront glazing sits behind a stone colonnade and bronze canopies.
  const base = 10.4
  box(0,0,0,w-1.8,d-1.8,5.1,glass,3)
  box(0,0,5.1,w-.56,d-.56,4.8,glass,3)
  box(0,0,9.9,w,d,.5,coping,0,concrete,7)
  const border = around(0,0,w-.56,d-.56)
  for (let i=0; i<4; i++) {
    const a = border[i], b = border[(i+1)%4]
    const bays = Math.round(width(a,b)/5.3)
    for (let j=0; j<bays; j++) {
      const u = (b[0]-a[0])/bays, v = (b[1]-a[1])/bays
      const px = a[0]+j*u, pz = a[1]+j*v
      box(px,pz,0,.48,.48,9.9,concrete)
      box(px+u/2,pz+v/2,4.24,Math.abs(u)||.47,Math.abs(v)||.47,.52,j%3 ? bronze : charcoal)
    }
    wall(a,b,base,.9,steel,5,bays*4)
    wall(a,b,base+.9,.12,silver)
  }

  if (plan === 'terrace') {
    // Set back a glazed club room and cooling plant from the sun deck.
    box(-9,-6,base,15,21,4.5,glass,3)
    box(-9,-6,base+4.5,16,22,.38,coping,0,steel,7)
    for (const x of [-12,-7]) box(x,-11,base+4.88,3.8,4,1.7,steel,4)
    box(8,0,base,11.8,26,.21,silver)
    box(8,0,base+.21,10.5,24.7,.045,0x4cabbc,6)
    for (let i=0; i<8; i++) {
      const z = i*3.05-10.6
      box(16.3,z,base,2.25,.98,.38,bronze,0,silver)
      box(17.04,z,base+.38,.67,.98,.36,coping)
    }
    for (let i=0; i<3; i++) {
      box(-13+5.4*i,14,base,4.9,2.8,.68,charcoal)
      box(-13+5.4*i,14,base+.68,4.5,2.5,1.2,0x687647)
    }
  } else {
    angle = yaw
    const pitch = plan === 'office' ? 3.86 : 3.2
    const top = base + floors*pitch
    function balcony(a,b,innerA,innerB,bays,start,left=true,right=true) {
      wall(innerA,innerB,base,top-base,glass,2,bays,floors,start)
      if (left) wall(a,innerA,base,top-base,steel)
      if (right) wall(innerB,b,base,top-base,steel)
      for (let i=0; i<floors; i++) {
        const y = base+i*pitch
        if (i) {
          face(point(a,y),point(b,y),point(innerB,y),point(innerA,y),0x717a7d)
          face(point(innerA,y-.24),point(innerB,y-.24),point(b,y-.24),point(a,y-.24),0x525b60)
          wall(a,b,y-.24,.24,silver)
        }
        wall(a,b,y,1.04,0x677f82,5,bays)
        wall(a,b,y+1.04,.096,silver)
      }
    }

    if (plan === 'drum') {
      const segments = 48
      const oval = (i,inset=0) => {
        const t = i * Math.PI*2/segments
        return [Math.sin(t)*(16.25-inset),Math.cos(t)*(14.3-inset)]
      }
      for (let i=0; i<segments; i++) {
        const a = oval(i), b = oval(i+1)
        if (i >= 44 || i < 2 || (i >= 11 && i < 14)) {
          balcony(a,b,oval(i,1.67),oval(i+1,1.67),1,i,i === 44 || i === 11,i === 1 || i === 13)
        } else {
          wall(a,b,base,top-base,glass,1,1,floors,i)
        }
        // Close the roof and the innermost edge over the recessed suites.
        const mid = oval(i+.5)
        face(point(a,top),point(mid,top),point(b,top),[0,top,0],steel)
        wall(a,b,top,.45,silver)
        wall(a,b,top+.45,.83,steel,5)
        wall(a,b,top+1.28,.11,silver)
      }
    } else {
      const stone = plan === 'stone', office = plan === 'office'
      const breadth = office ? 49 : stone ? 25 : 31
      const length = office ? 34 : stone ? 24 : 24.5
      const rim = around(0,0,breadth,length)
      const [a,b,e,f] = rim.map(t => point(t,top))
      face(a,b,e,f,steel,7,breadth/2,length/2)
      for (let i=0; i<4; i++) {
        const a = rim[i], b = rim[(i+1)%4], span = width(a,b)
        const u = (b[0]-a[0])/span, v = (b[1]-a[1])/span
        const at = (s,inset=0) => [a[0]+u*s+v*inset,a[1]+v*s-u*inset]
        const offset = i*32 + Math.floor(depth)
        if (office || i%2) {
          wall(a,b,base,top-base,glass,1,Math.round(span/1.42),floors,offset)
        } else {
          const first = span*.14, last = span*.35
          wall(a,at(first),base,top-base,glass,1,3,floors,offset)
          balcony(at(first),at(last),at(first,1.75),at(last,1.75),4,offset+3)
          wall(at(last),b,base,top-base,glass,1,Math.round((span-last)/1.48),floors,offset+7)
        }
        for (let k=0; k<(stone ? 5 : 1); k++) {
          if (i%2 === 0 && k === 1) continue
          const [px,pz] = at(span*k/5)
          const size = stone ? .57 : .25
          box(px,pz,base,size,size,top-base+.55,stone ? coping : steel)
        }
        wall(a,b,top,.58,coping)
        wall(a,b,top+.58,.76,charcoal,5,Math.round(span/1.5))
        wall(a,b,top+1.34,.12,silver)
      }
    }
    // Elevator overrun, louvered penthouse, condensers and guard posts.
    box(0,0,top,15,11,4.25,steel,4)
    box(0,0,top+4.25,15.6,11.6,.32,coping)
    for (const u of [-4.8,0,4.8]) {
      box(u,0,top+4.57,3.6,5,.94,steel,4)
      for (const v of [-1.2,1.2]) box(u,v,top+5.51,2,2,.11,charcoal)
    }
    box(6,-3,top+4.57,.14,.14,3.6,steel)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setAttribute('finish',new THREE.Uint8BufferAttribute(finish,1))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setIndex(ids)
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  const mesh = new THREE.Mesh(geo,material)
  trimCoast(mesh, 1)
  mesh.name = name
  mesh.position.set(x,river+2,-depth)
  mesh.userData.floors = floors
  mesh.boundingBox = geo.boundingBox.clone().translate(mesh.position)
  return mesh
}

export function createNewport(sky,river,buildings) {
  const group = new THREE.Group()
  group.name = 'Newport residential waterfront'
  const material = newportGlass(sky)
  for (const lot of newportLots) {
    const tower = buildLot(lot,material,river)
    buildings.push(tower)
    group.add(tower)
  }
  return group
}
