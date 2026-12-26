import * as T from 'three'
import { islandSeat } from './island.js'
const pattern=['0110110','1111111','1111111','0111110','0011100','0001000']
export function makeCompanionHeart() {
  const v=[], c=[], indices=[], tint=new T.Color()
  for (let y=0;y<pattern.length;y++) for(let x=0;x<7;x++) {
    if (pattern[y][x]==='0') continue
    const a=(x-3.5)*.016,b=(3-y)*.016,i=v.length/3
    v.push(a,b,0,a+.016,b,0,a+.016,b+.016,0,a,b+.016,0)
    tint.setHex(x===1&&y===1?0xffcaca:0xff4169)
    for(let j=0;j<4;j++) c.push(tint.r,tint.g,tint.b)
    indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(v,3))
  g.setAttribute('color',new T.Float32BufferAttribute(c,3))
  g.setIndex(indices)
  const heart=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}))
  heart.name='Companion pixel heart'
  heart.visible=false
  return heart
}
// Three inexpensive world-space volumes, not a full character raycast.
export function companionPicker() {
  const spheres=[
    new T.Sphere(new T.Vector3(islandSeat.x,1.39,islandSeat.z+.145),.145),
    new T.Sphere(new T.Vector3(islandSeat.x,1.105,islandSeat.z+.055),.205),
    new T.Sphere(new T.Vector3(islandSeat.x,.845,islandSeat.z+.15),.18)
  ], point=new T.Vector3()
  return ray=>{
    let nearest=Infinity
    for(const sphere of spheres) if(ray.intersectSphere(sphere,point)) nearest=Math.min(nearest,point.distanceTo(ray.origin))
    return nearest
  }
}
