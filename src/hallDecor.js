import * as T from 'three'
import { layout } from './entryLayout.js'
import { bedroom } from './bedroomLayout.js'

// One tiny atlas for the original woven runner and original pixel landscape.
// A single matte draw, two quads, no normal/bump maps or moving geometry.
const width=256,height=512
const rug={x:8,y:8,w:112,h:384}
const art={x:136,y:8,w:112,h:176}
export const hallDecor={
  runner:{x:4.2,z:6.44,w:.96,d:3.52},
  picture:{x:4.2,y:1.57,z:bedroom.back+.12+.026,w:.79,h:1.08},
}
function noise(x,y) {
  let h=Math.imul(x+17,374761393)^Math.imul(y+47,668265263)
  h=Math.imul(h^(h>>>13),1274126177)
  return ((h^(h>>>16))>>>0)/4294967295
}
function mix(a,b,t) { return a.map((v,i)=>Math.round(v+(b[i]-v)*t)) }
function rugColor(x,y) {
  const d=Math.min(x,rug.w-1-x,y,rug.h-1-y)
  // Alternate warp and weft at physical scale, with a narrow dark woven
  // border and a larger inset line, like a natural jute runner.
  const border=d<2 ? 22 : d<4 ? -20 : d<6 ? 8 : d<9 ? -12 : 0
  const strand=(x%4<2 ? 7 : -7)+(y%4<2 ? 8 : -8)+((x+y)%4<2 ? 4 : -4)
  const shade=border+strand+Math.round((noise(x,y)-.5)*24)
  return [174+shade,139+shade,95+shade]
}
function artColor(x,y) {
  const u=x/art.w, v=1-y/art.h
  const sky=mix([172,194,188],[248,223,167],Math.min(1,v*2.1))
  const far=.45+.055*Math.sin(u*15)+.045*Math.cos(u*29+.7)
  const mid=.58+.075*Math.sin(u*11+1.8)+.035*Math.cos(u*25)
  const near=.72+.1*Math.sin(u*7.6-1.2)+.045*Math.cos(u*23)
  let c=sky
  if ((u-.65)**2+((v-.30)*1.58)**2<.077**2) c=[249,220,153]
  if(v>far) c=[125,154,145]
  if(v>mid) c=[79,121,114]
  if(v>near) c=[38,78,72]
  // An inlet winds through dark hills. Warm reflections and ridges echo
  // the reference palette without copying any existing illustration.
  const channel=.50+.15*Math.sin((v-.57)*9)
  const riverWidth=.012+Math.max(0,v-.62)*.26
  if(v>.61 && Math.abs(u-channel)<riverWidth) c=[152,180,164]
  if(v>.68 && Math.abs(u-channel)<riverWidth*.87 && (Math.floor(v*73)%6===0)) c=[220,193,137]
  if(v>.73 && Math.abs(u-channel)>riverWidth && noise(x>>2,y>>2)>.85) c=mix(c,[214,179,114],.35)
  const grain=Math.round((noise(x,y)-.5)*8)
  return c.map(k=>k+grain)
}
export function hallAtlas() {
  const data=new Uint8Array(width*height*4)
  for(let i=3;i<data.length;i+=4) data[i]=255
  // Duplicate the outer texels into gutters for stable mipmapped edges.
  for(const [tile,paint] of [[rug,rugColor],[art,artColor]]) {
    for(let y=-6;y<tile.h+6;y++) for(let x=-6;x<tile.w+6;x++) {
      const rgb=paint(Math.max(0,Math.min(tile.w-1,x)),Math.max(0,Math.min(tile.h-1,y)))
      const i=4*((tile.y+y)*width+tile.x+x)
      data.set(rgb,i)
    }
  }
  const tex=new T.DataTexture(data,width,height)
  tex.name='Hall runner and landscape atlas'
  tex.colorSpace=T.SRGBColorSpace
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

export function addHallDecor(scene,box) {
  const r=hallDecor.runner, p=hallDecor.picture
  // Slightly raised binding, no collision object or door-sweep change.
  box(0x94704b,r.x,.003,r.z,r.w,.006,r.d)
  box(0x9a7751,p.x,p.y,p.z,p.w,p.h,.046,.005)
  box(0xe8d9b9,p.x,p.y,p.z+.025,p.w-.055,p.h-.055,.007)
  const x0=r.x-r.w/2+.006,x1=r.x+r.w/2-.006,z0=r.z-r.d/2+.006,z1=r.z+r.d/2-.006
  const pz=p.z+.0295,py0=p.y-p.h/2+.065,py1=p.y+p.h/2-.065,px0=p.x-p.w/2+.065,px1=p.x+p.w/2-.065
  const xyz=[x0,.007,z0,x0,.007,z1,x1,.007,z1,x1,.007,z0,
    px0,py0,pz,px1,py0,pz,px1,py1,pz,px0,py1,pz]
  const uv=[]
  for(const tile of [rug,art]) {
    const u0=(tile.x+.5)/width,u1=(tile.x+tile.w-.5)/width
    const v0=(tile.y+.5)/height,v1=(tile.y+tile.h-.5)/height
    if(tile===rug) uv.push(u0,v0,u0,v1,u1,v1,u1,v0)
    else uv.push(u0,v0,u1,v0,u1,v1,u0,v1)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex([0,1,2,0,2,3,4,5,6,4,6,7])
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({map:hallAtlas()}))
  mesh.name='Hallway runner and landscape'
  mesh.matrixAutoUpdate=false
  mesh.receiveShadow=true
  scene.add(mesh)
  return mesh
}
