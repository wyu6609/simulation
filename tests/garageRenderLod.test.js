import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { lowIndex, garageRenderLod } from '../src/garage/renderLod.js'
import { disposeRooms } from '../src/disposeRooms.js'

function dense() {
  const g = new T.PlaneGeometry(.8,.8,100,100)
  g.clearGroups()
  return g
}
test('garage alternate indices share the exact attributes and preserve crop boundaries',()=>{
  const source = dense(), index=source.index.array.slice()
  const lod=lowIndex(source,.025)
  assert.ok(lod.geometry.index.count<source.index.count*.5)
  assert.equal(lod.geometry.attributes.position,source.attributes.position)
  assert.equal(lod.geometry.attributes.normal,source.attributes.normal)
  lod.range(2880,2880)
  assert.ok(lod.geometry.drawRange.start>0)
  assert.ok(lod.geometry.drawRange.count<lod.geometry.index.count)
  lod.range(0,Infinity)
  assert.equal(lod.geometry.drawRange.count,lod.geometry.index.count)
  assert.deepEqual(source.index.array,index)
})
test('render LOD keeps the original picker surface and restores open panel and engine detail',()=>{
  const car=new T.Group(), door=new T.Group(), bay=new T.Group()
  door.userData.panel='frontLeft'; bay.name='engine-bay'
  const mat=new T.MeshStandardMaterial(), geometry=dense()
  const wheel=new T.Mesh(geometry,mat), moving=new T.Mesh(geometry,mat), engine=new T.Mesh(geometry,mat)
  car.add(wheel,door,bay); door.add(moving); bay.add(engine)
  const lod=garageRenderLod(car)
  lod.prepare()
  lod.apply({frontLeft:0,hood:0})
  assert.notEqual(wheel.geometry,geometry)
  assert.equal(wheel.geometry,moving.geometry)
  let freed=0
  wheel.geometry.addEventListener('dispose',()=>freed++)
  lod.restore()
  assert.equal(wheel.geometry,geometry)
  assert.equal(moving.geometry,geometry)
  lod.apply({frontLeft:.5,hood:.5})
  assert.notEqual(wheel.geometry,geometry)
  assert.equal(moving.geometry,geometry)
  assert.equal(engine.geometry,geometry)
  lod.dispose()
  assert.equal(freed,1)
  assert.equal(wheel.geometry,geometry)
})
test('transparent, textured and moving display meshes remain unchanged',()=>{
  const car=new T.Group(), g=dense(), transparent=new T.Mesh(g,new T.MeshStandardMaterial({transparent:true}))
  const mapped=new T.Mesh(g,new T.MeshStandardMaterial({map:new T.Texture()}))
  const needle=new T.Mesh(g,new T.MeshStandardMaterial()); needle.name='fuel needle'
  car.add(transparent,mapped,needle)
  const lod=garageRenderLod(car); lod.apply({})
  for(const mesh of car.children) assert.equal(mesh.geometry,g)
  lod.dispose()
})

test('context loss retires inactive LOD GPU listeners once, retaining the CPU variant for recovery',()=>{
  const car=new T.Group(), g=dense(), mat=new T.MeshStandardMaterial()
  const a=new T.Mesh(g,mat), b=new T.Mesh(g,mat)
  car.add(a,b)
  const lod=garageRenderLod(car)
  lod.apply({})
  const variant=a.geometry
  assert.equal(b.geometry,variant)
  assert.notEqual(variant,g)
  let exactReleases=0, variantReleases=0
  g.addEventListener('dispose',()=>exactReleases++)
  variant.addEventListener('dispose',()=>variantReleases++)
  lod.restore()
  // watchContext traverses the original scene after the render pass.
  disposeRooms(car)
  assert.deepEqual([exactReleases,variantReleases],[1,1])
  lod.apply({})
  assert.equal(a.geometry,variant)
  assert.equal(variant.attributes.position,g.attributes.position)
  lod.restore()
  disposeRooms(car)
  assert.deepEqual([exactReleases,variantReleases],[2,2])
  lod.dispose()
  disposeRooms(car)
  assert.deepEqual([exactReleases,variantReleases],[3,3])
})

test('index welding never joins quantized cells with different finish IDs or normals',()=>{
  const sheet=dense(), n=sheet.attributes.position.count, g=new T.BufferGeometry()
  const pos=new Float32Array(n*3*2), norm=new Float32Array(n*3*2)
  pos.set(sheet.attributes.position.array)
  pos.set(sheet.attributes.position.array,n*3)
  norm.set(sheet.attributes.normal.array)
  norm.set(sheet.attributes.normal.array,n*3)
  // Reverse one normal sheet, using the same positions as the first.
  const finish=new Uint8Array(n*2)
  finish.fill(1,n)
  for(let i=n*3;i<norm.length;i+=3) norm[i+2]*=-1
  const index=new Uint16Array(sheet.index.count*2)
  index.set(sheet.index.array)
  for(let i=0;i<sheet.index.count;i++) index[sheet.index.count+i]=sheet.index.array[i]+n
  g.setAttribute('position',new T.BufferAttribute(pos,3))
  g.setAttribute('normal',new T.BufferAttribute(norm,3))
  g.setAttribute('finish',new T.BufferAttribute(finish,1))
  g.setIndex(new T.BufferAttribute(index,1))
  const lod=lowIndex(g,.025)
  assert.ok(lod)
  const ids=lod.geometry.index.array
  let a=0,b=0
  for(let i=0;i<ids.length;i+=3) {
    const [x,y,z]=ids.subarray(i,i+3)
    assert.equal(x<n,y<n)
    assert.equal(x<n,z<n)
    if(x<n) a++
    else b++
  }
  assert.equal(a,b)
  assert.ok(a>0)
  assert.equal(lod.geometry.attributes.position,g.attributes.position)
  // A future unusually large asset must retain its exact index instead
  // of silently wrapping a coordinate into a different cell.
  g.attributes.position.setX(0,100)
  assert.equal(lowIndex(g,.025),undefined)
})

test('packed signed normals quantize to the same render indices as generic getters',()=>{
  const g=dense(), pos=g.attributes.position
  const values=[-32768,-32767,-16385,-16384,-16383,-1,0,1,16383,16384,16385,32767]
  const raw=new Int16Array(pos.count*3)
  // Adjacent cells repeat the same boundary values, so the alternate
  // index is useful while including both sides of every rounding edge.
  for(let i=0;i<pos.count;i++){
    const k=Math.floor(i/101/20)
    for(let j=0;j<3;j++) raw[3*i+j]=values[(k*3+j)%values.length]
  }
  const normal=new T.BufferAttribute(raw,3,true)
  g.setAttribute('normal',normal)
  const packed=lowIndex(g,.025)
  assert.ok(packed)
  // Override getters without changing values to exercise the generic path.
  const generic=g.clone(), n=generic.attributes.normal
  for(const key of ['getX','getY','getZ']) n[key]=function(i){return T.BufferAttribute.prototype[key].call(this,i)}
  const reference=lowIndex(generic,.025)
  assert.ok(reference)
  assert.deepEqual(packed.geometry.index.array,reference.geometry.index.array)
  assert.deepEqual(packed.offsets,reference.offsets)
  assert.equal(packed.geometry.attributes.normal,normal)
})

test('packed positions, byte finish and normalized color retain generic LOD indices and offsets',()=>{
  const g=dense(), count=g.attributes.position.count
  const finish=new Uint8Array(count), color=new Uint8Array(count*3)
  for(let i=0;i<count;i++){
    const v=Math.floor(i/12)%256
    finish[i]=Math.floor(i/1010)
    color.set([v,255-v,(v*17)%256],i*3)
  }
  g.setAttribute('finish',new T.BufferAttribute(finish,1))
  g.setAttribute('color',new T.BufferAttribute(color,3,true))
  const packed=lowIndex(g,.025)
  assert.ok(packed)
  const generic=g.clone()
  for(const name of ['position','finish','color']){
    const attr=generic.attributes[name]
    for(const key of ['getX','getY','getZ'].slice(0,attr.itemSize))
      attr[key]=function(i){return T.BufferAttribute.prototype[key].call(this,i)}
  }
  const reference=lowIndex(generic,.025)
  assert.ok(reference)
  assert.deepEqual(packed.geometry.index.array,reference.geometry.index.array)
  assert.deepEqual(packed.offsets,reference.offsets)
  for(let v=0;v<256;v++)assert.equal(Math.round(v/17),Math.round(v/255*15))
  assert.equal(packed.geometry.attributes.color,g.attributes.color)
})
