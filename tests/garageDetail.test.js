import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { parkingDetail } from '../src/garage/parkingDetail.js'
import { panelPicker } from '../src/garage/level.js'

test('Low defers small cabin fittings and far wheel hardware, and restores them on approach',()=>{
  const vehicle = new T.Group(), wheels = new T.Group(), hub = new T.Group()
  wheels.name = '18-inch SE wheels'
  const tire = new T.Mesh(), alloy = new T.Mesh(), bolts = new T.Mesh()
  for (const part of [tire,alloy,bolts]) part.geometry = new T.BoxGeometry()
  tire.name = 'All-terrain tread and casing'
  alloy.name = 'Black alloy'
  bolts.name = 'Lug nuts'
  hub.position.z = .805
  hub.add(tire,alloy,bolts)
  wheels.add(hub)
  const trim = new T.BoxGeometry(.01,.01,.01).translate(.3,0,0)
  const seat = new T.SphereGeometry(.25)
  const g = mergeGeometries([trim,seat])
  const {position,normal} = g.attributes
  const indices = g.index.array.slice()
  g.userData.pieces = [{end:trim.index.count,assembly:'dash'}, {end:g.index.count,assembly:'seats'}]
  vehicle.add(wheels,new T.Mesh(g))
  const detail = parkingDetail(vehicle)
  detail({x:-2.65,z:8.95},true)
  assert.ok(tire.visible && !bolts.visible && !alloy.visible)
  assert.equal(g.drawRange.count,seat.index.count)
  assert.equal(g.attributes.position,position)
  assert.ok(g.attributes.normal.normalized && g.attributes.normal.array instanceof Int16Array)
  for (let i=0;i<normal.count;i++) assert.ok(Math.abs(g.attributes.normal.getY(i)-normal.getY(i))<.000016)
  detail({x:0,z:5},true)
  assert.equal(g.drawRange.count,seat.index.count)
  detail({x:2,z:2},true)
  assert.equal(g.drawRange.count,Infinity)
  assert.ok(bolts.visible && alloy.visible)
  assert.deepEqual(g.index.array.slice(seat.index.count),indices.slice(0,trim.index.count))
  detail({x:-2.65,z:8.95},false)
  assert.ok(bolts.visible && alloy.visible)
  assert.equal(g.drawRange.count,Infinity)
})

test('B1 picking tests the nearest moving panel with its current transform and preserves draw ranges',()=>{
  const vehicle = new T.Group(), hinge = new T.Group()
  hinge.userData.panel = 'frontLeft'
  const grid = new T.PlaneGeometry(1.6,1.6,80,80)
  grid.setDrawRange(0,90)
  hinge.add(new T.Mesh(grid))
  const post = new T.Mesh(new T.BoxGeometry(.2,.2,.2))
  post.position.z = .4
  vehicle.add(post,hinge)
  const assembly = {targets:{},set(k,v){this.targets[k]=v}}
  const picker = panelPicker(vehicle,assembly,[],()=>{})
  picker.refresh()
  const ray = new T.Raycaster(new T.Vector3(0,0,3),new T.Vector3(0,0,-1))
  assert.equal(picker.hit(ray),null)
  ray.ray.origin.x = .451
  const action = picker.hit(ray)
  assert.equal(action.label,'Open driver door')
  action.activate()
  assert.equal(picker.hit(ray).label,'Close driver door')
  assert.deepEqual(grid.drawRange,{start:0,count:90})
  assert.equal(ray.far,Infinity)
  hinge.rotation.y = Math.PI*.45
  picker.refresh()
  assert.equal(picker.hit(ray),null)
})

test('Tier 0 keeps exact panel picking, restores near finishes and releases its coarse trim on switch',()=>{
  const vehicle = new T.Group(), wheels = new T.Group(), hinge = new T.Group()
  wheels.name = '18-inch SE wheels'
  hinge.userData.panel = 'rearRight'
  vehicle.add(wheels,hinge)
  const trim = []
  for (const x of [-.3,.3]) {
    const g = new T.BoxGeometry(.5,.5,.05,28,28,1).translate(x,0,0)
    g.userData.pieces = [{end:g.index.count,assembly:'doorCard'}]
    const mesh = new T.Mesh(g,new T.MeshStandardMaterial())
    hinge.add(mesh)
    trim.push(mesh)
  }
  const detail = parkingDetail(vehicle)
  const far = {x:0,z:7}
  detail(far,true,0)
  const proxy = hinge.children.find(o=>o.userData.distantTrim)
  assert.ok(proxy.visible && proxy.geometry.index.count<2*trim[0].geometry.index.count)
  assert.equal(trim[0].layers.mask,0)
  const picker = panelPicker(vehicle,{targets:{}},[],()=>{})
  picker.refresh()
  const ray = new T.Raycaster(new T.Vector3(.3,0,7),new T.Vector3(0,0,-1))
  assert.equal(picker.hit(ray).label,'Open right rear door')
  detail({x:1,z:1},true,0)
  assert.equal(proxy.visible,false)
  assert.equal(trim[0].layers.mask,1)
  detail(far,true,0)
  assert.equal(proxy.visible,true)
  assert.equal(hinge.children.length,3)
  let freed=0
  for (const resource of [proxy.geometry,proxy.material]) resource.addEventListener('dispose',()=>freed++)
  detail(far,true,1)
  assert.equal(freed,2)
  assert.equal(hinge.children.length,2)
  assert.equal(trim[0].layers.mask,1)
})

test('Medium suppresses only far fittings with hysteresis, and High restores them',()=>{
  const vehicle = new T.Group(), wheels = new T.Group()
  wheels.name = '18-inch SE wheels'
  const g = new T.BoxGeometry(.04,.04,.04)
  g.userData.pieces = [{end:g.index.count,assembly:'dash'}]
  const fitting = new T.Mesh(g)
  vehicle.add(wheels,fitting)
  const detail = parkingDetail(vehicle)
  for (const [z,tier,visible] of [[7.5,2,true],[7.7,2,false],[7,2,false],[6.8,2,true],[8,2,false],[8,3,true]]) {
    detail({x:0,z},false,tier)
    assert.equal(fitting.visible,visible)
  }
})

test('opaque finishes share a hinge draw while retaining exact material data and full-resolution picks',()=>{
  const vehicle = new T.Group(), hinge = new T.Group(), wheels = new T.Group()
  wheels.name = '18-inch SE wheels'
  vehicle.add(hinge,wheels)
  hinge.userData.panel = 'frontLeft'
  const colors=[0x2d4367,0xac7766]
  const roughness = [.38,.73], metalness = [.15,.84]
  for (let i=0;i<2;i++) {
    const g = new T.BoxGeometry(.4,.4,.08,3,3,2).translate(i-.5,0,0).deleteAttribute('uv')
    g.userData.pieces = [{end:g.index.count,assembly:'doorCard'}]
    hinge.add(new T.Mesh(g,new T.MeshStandardMaterial({color:colors[i],roughness:roughness[i],
      metalness:metalness[i],side:T.DoubleSide})))
  }
  const paint = hinge.children[0].clone()
  paint.geometry = paint.geometry.clone()
  paint.material = paint.material.clone()
  paint.material.name = 'pearl-paint'
  paint.position.y = 1
  hinge.add(paint)
  const detail = parkingDetail(vehicle)
  assert.equal(hinge.children.length,2)
  assert.ok(hinge.children.includes(paint))
  const mesh=hinge.children.find(o=>o!==paint)
  const {index,attributes,userData} = mesh.geometry
  const shader = {...T.ShaderLib.standard,uniforms:{}}
  mesh.material.onBeforeCompile(shader)
  for (let i=0;i<2;i++) {
    const id = attributes.finish.getX(index.getX(userData.pieces[i].end-1))
    assert.equal(shader.uniforms.trimColor.value[id].getHex(),colors[i])
    assert.deepEqual(shader.uniforms.trimSurface.value[id].toArray(),[roughness[i],metalness[i]])
  }
  const picker = panelPicker(vehicle,{targets:{}},[],()=>{})
  const ray = new T.Raycaster(new T.Vector3(.5,0,6),new T.Vector3(0,0,-1))
  for (const tier of [0,3,1,2,0]) {
    detail({x:0,z:8},tier<2,tier)
    const variant = {...T.ShaderLib.standard,uniforms:{}}
    mesh.material.onBeforeCompile(variant)
    assert.equal(variant.fragmentShader.includes('float glossY'),tier<=1)
    assert.equal(variant.fragmentShader.includes('#include <lights_fragment_maps>'),tier>1)
    assert.equal(paint.material.defines.B1_TRIM,undefined)
    picker.refresh()
    assert.equal(picker.hit(ray).label,'Open driver door')
    if (tier===0) {
      const proxy=hinge.children.find(o=>o.userData.distantTrim)
      const c=proxy.geometry.attributes.color
      assert.ok(c.getX(0)<c.getX(c.count-1))
    }
  }
  detail.dispose()
})

test('pressured Low trims distant fittings earlier but restores close inspection and recovered detail',()=>{
  const vehicle = new T.Group(), wheels = new T.Group()
  wheels.name = '18-inch SE wheels'
  const g = new T.BoxGeometry(.04,.04,.04)
  g.userData.pieces = [{end:g.index.count,assembly:'dash'}]
  const fitting = new T.Mesh(g)
  vehicle.add(wheels,fitting)
  const detail = parkingDetail(vehicle)
  for (const [z,pressure,visible] of [[5.1,false,true],[5.1,true,false],[4.6,true,false],[4.3,true,true],[5.1,true,false],[4.7,false,true],[3,true,true]]) {
    detail({x:0,z},true,1,pressure)
    assert.equal(fitting.visible,visible)
  }
})

test('picker broad phase keeps nearer panels when starting inside a box and follows changed transforms',()=>{
  const vehicle=new T.Group(), rear=new T.Group(), front=new T.Group()
  rear.userData.panel='rearLeft'; front.userData.panel='frontLeft'
  rear.add(new T.Mesh(new T.PlaneGeometry(2,2).translate(0,0,-1.5)))
  // The ray starts inside the bounds of the nearer panel. Its box exit
  // lies behind the first hit, but a nearer triangle is still present.
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([
    -1,-1,-.5, 1,-1,-.5, 0,1,-.5,
    .7,.7,-3, 1,.7,-3, 1,1,-3,
    .7,.7,1, 1,.7,1, 1,1,1
  ],3))
  front.add(new T.Mesh(g)); vehicle.add(rear,front)
  const picker=panelPicker(vehicle,{targets:{}},[],()=>{})
  picker.refresh()
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,0,-1))
  assert.equal(picker.hit(ray)?.label,'Open driver door')
  // Move and rotate the nearer panel without a list refresh. The next ray
  // must still use its current matrix, not a prior cached inverse or box.
  front.position.x=4; front.rotation.y=.6; front.scale.set(.5,2,1.2)
  vehicle.updateMatrixWorld(true); ray.ray.origin.x=.01
  assert.equal(picker.hit(ray)?.label,'Open left rear door')
  front.position.x=0; front.rotation.y=0; front.scale.set(1,1,1)
  picker.refresh()
  assert.equal(picker.hit(ray)?.label,'Open driver door')
})

test('batched trim retains identical positions with different packed normals or finish IDs',()=>{
  const vehicle=new T.Group(), hinge=new T.Group(), wheels=new T.Group()
  wheels.name='18-inch SE wheels'
  hinge.userData.panel='frontLeft'
  vehicle.add(wheels,hinge)
  const m0=new T.MeshStandardMaterial({color:0x444444,side:T.DoubleSide})
  const m1=new T.MeshStandardMaterial({color:0x555555,side:T.DoubleSide})
  for(const [material,normal] of [[m0,[0,32767,0]],[m0,[0,0,32767]],[m0,[0,32767,0]],[m1,[0,32767,0]]]){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3))
    g.setAttribute('normal',new T.BufferAttribute(new Int16Array([...normal,...normal,...normal]),3,true))
    g.setIndex([0,1,2])
    g.userData.pieces=[{end:3,assembly:'nose'}]
    hinge.add(new T.Mesh(g,material))
  }
  const detail=parkingDetail(vehicle)
  assert.equal(hinge.children.length,1)
  const g=hinge.children[0].geometry
  assert.equal(g.attributes.position.count,9)
  assert.deepEqual(Array.from(g.index.array),[0,1,2,3,4,5,0,1,2,6,7,8])
  assert.deepEqual(Array.from(g.attributes.finish.array),[0,0,0,0,0,0,1,1,1])
  assert.deepEqual(Array.from(g.attributes.normal.array.slice(9,18)),[0,0,32767,0,0,32767,0,0,32767])
  detail.dispose()
})

test('Safe distant trim preserves cell order and exact output when a larger mesh uses the Map fallback',()=>{
  function exercise(count) {
    const vehicle=new T.Group(),wheels=new T.Group(),hinge=new T.Group()
    wheels.name='18-inch SE wheels'
    vehicle.add(wheels,hinge)
    const xyz=new Float32Array(count*3),normal=new Float32Array(count*3)
    // Distinct nearby vertices in the same 2 cm cell, negative cells,
    // and indexed triangles whose first encounter order is nonsequential.
    xyz.set([-.1,0,0, -.09,.001,0, .4,0,0, .4,.4,0, -.1,.4,0])
    for(let i=2;i<normal.length;i+=3)normal[i]=1
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(xyz,3))
    g.setAttribute('normal',new T.BufferAttribute(normal,3))
    g.setIndex([1,2,3,0,3,4,0,1,2])
    g.userData.pieces=[{end:9,assembly:'doorCard'}]
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color:0x89735d}))
    hinge.add(mesh)
    const detail=parkingDetail(vehicle)
    detail({x:0,z:7},true,0)
    const proxy=hinge.children.find(o=>o.userData.distantTrim)
    assert.ok(proxy)
    const {position,color,normal:n}=proxy.geometry.attributes
    const result={xyz:[...position.array],rgb:[...color.array],normal:[...n.array],index:[...proxy.geometry.index.array]}
    detail.dispose()
    assert.equal(mesh.layers.mask,1)
    return result
  }
  const small=exercise(5),large=exercise(65537)
  assert.deepEqual(small,large)
  assert.equal(small.xyz.length,12)
  assert.equal(small.index.length,6)
  assert.equal(small.xyz[0],Math.fround(-.09))
})
