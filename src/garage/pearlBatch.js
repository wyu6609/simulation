import { BoxGeometry, BufferGeometry, BufferAttribute, Curve, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// Pearl's two-segment fillets share one template. Low builds a second
// single-segment template for millimetre-scale untextured trim.
// Cache the corner directions in double precision and change dimensions
// only. This keeps the exact flat triangle seams of RoundedBoxGeometry
// without computing thousands of arc UVs that are immediately discarded.
let detailed, compact
function cornerDirections(n) {
  const grid = new BoxGeometry(1,1,1,n,n,n)
  const offset = .5/n
  const vertices = grid.attributes.position.array
  const indices = grid.index.array
  const result = new Float64Array(indices.length * 3)
  for (let i = 0; i < indices.length; i++) {
    const start = indices[i] * 3
    const x = vertices[start], y = vertices[start+1], z = vertices[start+2]
    const a = x-Math.sign(x)*offset, b = y-Math.sign(y)*offset, c = z-Math.sign(z)*offset
    const scale = 1/Math.sqrt(a*a+b*b+c*c)
    result[3*i] = a*scale
    result[3*i+1] = b*scale
    result[3*i+2] = c*scale
  }
  return result
}

export function trimBox([w,h,d],bevel,low=false) {
  const corners = low && bevel <= .01 ? (compact ??= cornerDirections(3)) : (detailed ??= cornerDirections(5))
  const r = Math.min(w/2,h/2,d/2,bevel)
  const x = w/2-r, y = h/2-r, z = d/2-r
  const pos = new Float32Array(corners.length)
  for (let i=0; i<pos.length; i+=3) {
    pos[i] = x*Math.sign(corners[i])+corners[i]*r
    pos[i+1] = y*Math.sign(corners[i+1])+corners[i+1]*r
    pos[i+2] = z*Math.sign(corners[i+2])+corners[i+2]*r
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(pos,3))
}

// Concatenate the already indexed sheets directly. Every original index
// still addresses its own normal and color, including deliberate creases.
export function joinFinish(batch) {
  let vertices = 0, count = 0
  for (const { index, attributes } of batch) {
    vertices += attributes.position.count
    count += index?.count ?? attributes.position.count
  }
  const geometry = new BufferGeometry()
  const ids = vertices < 65535 ? new Uint16Array(count) : new Uint32Array(count)
  let start = 0, cursor = 0
  for (const { index, attributes } of batch) {
    if (index) {
      for (let i=0; i<index.count; i++) ids[cursor++] = start+index.array[i]
    } else {
      for (let i=0; i<attributes.position.count; i++) ids[cursor++] = start+i
    }
    start += attributes.position.count
  }
  geometry.setIndex(new BufferAttribute(ids,1))
  for (const [name,attr] of Object.entries(batch[0].attributes)) {
    const array = new attr.array.constructor(vertices*attr.itemSize)
    let cursor = 0
    for (const part of batch) {
      const data = part.attributes[name].array
      array.set(data,cursor)
      cursor += data.length
    }
    geometry.setAttribute(name,new BufferAttribute(array,attr.itemSize,attr.normalized))
  }
  return geometry
}

// Calculate the original Three line-length samples without allocating
// hundreds of temporary vectors or keeping unused per-segment tables.
export class ParkedLinePath extends Curve {
  constructor(points) {
    super();
    this.points=points;
    this.ends=[];
    this.lengths=[];
    let total=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
      let x=dx*0+a[0],y=dy*0+a[1],z=dz*0+a[2],length=0;
      for(let j=1;j<=200;j++){
        const t=j/200;
        const nx=j===200?b[0]:dx*t+a[0],ny=j===200?b[1]:dy*t+a[1],nz=j===200?b[2]:dz*t+a[2];
        const sx=nx-x,sy=ny-y,sz=nz-z;
        length+=Math.sqrt(sx*sx+sy*sy+sz*sz);
        x=nx;y=ny;z=nz;
      }
      this.lengths.push(length);
      total+=length;
      this.ends.push(total);
    }
    this.total=total;
  }
  getLength() { return this.total }
  getPoint(t,target=new Vector3()) {
    const d=t*this.total,ends=this.ends;
    let lo=0,hi=ends.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(ends[mid]>=d) hi=mid;
      else lo=mid+1;
    }
    if(lo===ends.length)return null;
    const length=this.lengths[lo];
    const u=length===0?0:1-(ends[lo]-d)/length;
    const a=this.points[lo],b=this.points[lo+1];
    if(u===1)return target.set(b[0],b[1],b[2]);
    return target.set((b[0]-a[0])*u+a[0],(b[1]-a[1])*u+a[1],(b[2]-a[2])*u+a[2])
  }
}

// Fender sheets contain indexed Float32 positions and normalized RGB bytes.
// Cache each source vertex's first welded index: repeated triangle corners
// never need another attribute hash. Keep Three's 1e-5 position bins and
// first-occurrence order. Color bytes map one-to-one to its quantized bins.
export function weldFenderSheets(geometry) {
  const {position:p,color:c}=geometry.attributes
  const index=geometry.index
  if (!index?.isBufferAttribute || index.normalized || index.itemSize!==1 ||
      !(index.array instanceof Uint16Array || index.array instanceof Uint32Array) ||
      Object.keys(geometry.attributes).join(',')!=='position,color' ||
      !p?.isBufferAttribute || p.normalized || p.itemSize!==3 ||
      !(p.array instanceof Float32Array) || p.count>65535 ||
      !c?.isBufferAttribute || !c.normalized || c.itemSize!==3 ||
      !(c.array instanceof Uint8Array) || c.count!==p.count ||
      Object.keys(geometry.morphAttributes).length || geometry.morphTargetsRelative || geometry.groups.length ||
      Object.keys(geometry.userData).length || geometry.name ||
      geometry.boundingBox || geometry.boundingSphere ||
      geometry.drawRange.start!==0 || geometry.drawRange.count!==Infinity) {
    return mergeVertices(geometry,1e-5)
  }
  const xyz=p.array,rgb=c.array
  const remap=new Uint16Array(p.count),ids=new Uint16Array(index.count)
  const outPositions=new Float32Array(xyz.length),outColors=new Uint8Array(rgb.length)
  const lookup=new Map()
  // The same scale/additive that mergeVertices derives for tolerance 1e-5.
  const scale=Math.pow(10,Math.log10(1/1e-5)),add=.5e-5*scale
  let count=0
  for(let i=0;i<index.count;i++){
    const original=index.array[i],cached=remap[original]
    if(original>=p.count)return mergeVertices(geometry,1e-5)
    if(cached){ids[i]=cached-1;continue}
    const offset=3*original
    const key=(~~(xyz[offset]*scale+add))+','+(~~(xyz[offset+1]*scale+add))+','+(~~(xyz[offset+2]*scale+add))+','+
      ((rgb[offset]<<16)|(rgb[offset+1]<<8)|rgb[offset+2])
    let next=lookup.get(key)
    if(next===undefined){
      next=count++
      lookup.set(key,next)
      const out=3*next
      outPositions[out]=xyz[offset];outPositions[out+1]=xyz[offset+1];outPositions[out+2]=xyz[offset+2]
      outColors[out]=rgb[offset];outColors[out+1]=rgb[offset+1];outColors[out+2]=rgb[offset+2]
    }
    remap[original]=next+1
    ids[i]=next
  }
  return new BufferGeometry()
    .setAttribute('position',new BufferAttribute(outPositions.slice(0,count*3),3))
    .setAttribute('color',new BufferAttribute(outColors.slice(0,count*3),3,true))
    .setIndex(new BufferAttribute(ids,1))
}

// Exact indexed normal accumulation for fresh packed Float32 sheets.
// Avoid the generic attribute accessors in every triangle and every vertex.
// Preserve the per-triangle Float32 accumulation and normalization order.
export function parkedNormals(g) {
  const {position,normal}=g.attributes, index=g.index
  if (!index?.isBufferAttribute || index.normalized || index.itemSize!==1 ||
      !(index.array instanceof Uint16Array || index.array instanceof Uint32Array) ||
      index.count%3 || !position?.isBufferAttribute || position.normalized ||
      position.itemSize!==3 || !(position.array instanceof Float32Array) ||
      (normal && (!normal.isBufferAttribute || normal.normalized || normal.itemSize!==3 ||
        normal.count!==position.count || !(normal.array instanceof Float32Array)))) {
    g.computeVertexNormals()
    return
  }
  const p=position.array,ids=index.array
  const attr=normal ?? new BufferAttribute(new Float32Array(p.length),3)
  const n=attr.array
  if(normal)n.fill(0)
  else g.setAttribute('normal',attr)
  for(let i=0;i<ids.length;i+=3){
    const a=ids[i]*3,b=ids[i+1]*3,c=ids[i+2]*3
    const x=p[c]-p[b],y=p[c+1]-p[b+1],z=p[c+2]-p[b+2]
    const u=p[a]-p[b],v=p[a+1]-p[b+1],w=p[a+2]-p[b+2]
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
    // Three reads all three previous values before writing the new ones.
    // Repeated indices produce a zero cross product, but keep this
    // ordering for exact degenerate triangles as well.
    const ax=n[a]+nx,ay=n[a+1]+ny,az=n[a+2]+nz
    const bx=n[b]+nx,by=n[b+1]+ny,bz=n[b+2]+nz
    const cx=n[c]+nx,cy=n[c+1]+ny,cz=n[c+2]+nz
    n[a]=ax;n[a+1]=ay;n[a+2]=az
    n[b]=bx;n[b+1]=by;n[b+2]=bz
    n[c]=cx;n[c+1]=cy;n[c+2]=cz
  }
  for(let i=0;i<n.length;i+=3){
    const x=n[i],y=n[i+1],z=n[i+2]
    const inv=1/(Math.sqrt(x*x+y*y+z*z)||1)
    n[i]=x*inv;n[i+1]=y*inv;n[i+2]=z*inv
  }
  attr.needsUpdate=true
}
