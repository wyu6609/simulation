import { BufferAttribute, BufferGeometry, FrontSide, Vector3 } from 'three'
import { registerVariants } from './disposeRooms.js'
import { staticRanges } from './staticRanges.js'
import { deskChair, seatedEyeOffset } from './navigation.js'

// The chair lets the eye turn and tilt in place before it swivels. From
// that fixed point the facing of an opaque triangle never changes. Test
// the inset top and monitor planes too. The cone behind each is convex,
// so all three vertices must be behind the *same* surface to omit a face.
function hidden(x, y, z, eye, screen) {
  if (y < .759) {
    const t = (eye.y - .76) / (eye.y - y)
    const depth = eye.z + t * (z - eye.z)
    if (depth > .19 && depth < 1.01 && Math.abs(eye.x + t * (x - eye.x)) < 1.04) return 1
  }
  // The sides of the curved panel wrap towards the viewer. Use the
  // tangent at its centre, leaving the bezel and the outer edges intact.
  if (z < screen.z - .002) {
    const t = (eye.z - screen.z) / (eye.z - z)
    if (Math.abs(eye.x + t * (x - eye.x) - screen.x) < .435 &&
        Math.abs(eye.y + t * (y - eye.y) - screen.y) < .18) return 2
  }
  return 0
}

// The fixed eye and full swivel circle share source vertices and triangle
// normals. Keep their occlusion masks and face tests independent, but
// calculate the cross product and length only once when either needs it.
export function seatedPair(full, eye, axis, screen, radius) {
  const {position}=full.attributes
  const p=position.array, ids=full.index.array
  const occluded=new Uint8Array(position.count)
  // The four corners conservatively bound the entire swivel circle.
  const eyes=[-radius,radius].flatMap(dx=>[-radius,radius].map(dz=>
    new Vector3(axis.x+dx,axis.y,axis.z+dz)))
  for(let i=0;i<position.count;i++){
    const x=p[i*3],y=p[i*3+1],z=p[i*3+2]
    let mask=3
    for(const sample of eyes){
      mask&=hidden(x,y,z,sample,screen)
      if(!mask)break
    }
    occluded[i]=hidden(x,y,z,eye,screen)|(mask<<2)
  }
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  const still=new ids.constructor(ids.length),swivel=new ids.constructor(ids.length)
  let stillCount=0,swivelCount=0
  for(let i=0;i<ids.length;i+=3){
    const x=ids[i],y=ids[i+1],z=ids[i+2]
    const mask=occluded[x]&occluded[y]&occluded[z]
    const fixedVisible=!(mask&3),circleVisible=!(mask&12)
    if(!fixedVisible&&!circleVisible)continue
    a.fromArray(p,3*x)
    b.fromArray(p,3*y).sub(a)
    c.fromArray(p,3*z).sub(a)
    const normal=b.cross(c), tolerance=.0001*normal.length()
    if(fixedVisible && !(normal.x*(a.x-eye.x)+normal.y*(a.y-eye.y)+normal.z*(a.z-eye.z)>tolerance)){
      still[stillCount++]=x;still[stillCount++]=y;still[stillCount++]=z
    }
    if(circleVisible && !(normal.x*(a.x-axis.x)+normal.y*(a.y-axis.y)+normal.z*(a.z-axis.z)>radius*Math.hypot(normal.x,normal.z)+tolerance)){
      swivel[swivelCount++]=x;swivel[swivelCount++]=y;swivel[swivelCount++]=z
    }
  }
  function geometry(indices,count){
    const seated=new BufferGeometry()
    for(const [name,attribute] of Object.entries(full.attributes))seated.setAttribute(name,attribute)
    seated.boundingBox=full.boundingBox
    seated.boundingSphere=full.boundingSphere
    seated.setIndex(new BufferAttribute(indices.slice(0,count),1))
    return seated
  }
  return [geometry(still,stillCount),geometry(swivel,swivelCount)]
}

export function createSeatedDesk(desk, ranges, deskAngle) {
  const screen = desk.screen.getWorldPosition(new Vector3())
  const eye = new Vector3(deskChair.x, screen.y + .115, deskChair.z - seatedEyeOffset)
  // The opaque PC chassis is baked in the same world coordinates. Its
  // separately rendered glass, fans and click target are not eligible.
  const batches = desk.solids.filter(mesh => mesh.material.side === FrontSide &&
    (mesh.name === 'Desk' || mesh.name === 'Desk hammocks' || mesh.name === 'Gaming PC'))
    .map(mesh => ({ mesh, full: mesh.geometry }))
  const axis = new Vector3(deskChair.x,eye.y,deskChair.z)
  let active = 0
  return (position, eligible) => {
    // Use the exact eye's smaller subset while looking straight ahead.
    // Swivelling previously reverted to the complete desk index buffer
    // on every turn, even though most triangles were still invisible.
    const atCenter = position.distanceToSquared(eye)<1e-12
    const onCircle = Math.abs(position.y-eye.y)<1e-6 &&
      Math.abs(Math.hypot(position.x-axis.x,position.z-axis.z)-seatedEyeOffset)<1e-6
    const use = !eligible ? 0 : atCenter ? 1 : onCircle ? 2 : 0
    if (active === use) return active
    active = use
    for (const batch of batches) {
      const { mesh, full } = batch
      if (!batch.seated) {
        // Sort the shorter index by angle so narrow phone views can
        // trim both sides of the desk without introducing extra draws.
        const [fixed, swivel] = seatedPair(full,eye,axis,screen,seatedEyeOffset)
        batch.seated = fixed
        batch.swivel = swivel
        const block = mesh.name==='Gaming PC' ? 96 : 6
        ranges.set(batch.seated, staticRanges(batch.seated, deskAngle, block))
        ranges.set(batch.swivel,staticRanges(batch.swivel,deskAngle,block))
        registerVariants(mesh,full,batch.seated,batch.swivel)
      }
      mesh.geometry = use===1 ? batch.seated : use===2 ? batch.swivel : full
    }
    return active
  }
}
