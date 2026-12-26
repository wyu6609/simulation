import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { buildGarage } from '../src/garage/architecture.js'
import { bays, dividers, lightsX, lightsZ } from '../src/garage/architecturalSurfaces.js'

test('garage structure bounds the level without obstructing elevator spawn, car bays or door swing', () => {
  const scene = new T.Scene()
  const { obstacles } = buildGarage(scene)
  const blocked = (x,z,r=.2) => obstacles.some(b=>Math.abs(b.x-x)<b.w/2+r && Math.abs(b.z-z)<b.d/2+r)
  assert.ok(!blocked(-2.65,6.6))
  assert.ok(blocked(-2.65,7.46))
  // Beside the lift, the aisle runs all the way to the continuous rear wall.
  const ray = new T.Raycaster(new T.Vector3(),new T.Vector3(0,0,1))
  for (const x of [-.7,.32,1.45]) {
    assert.ok(!blocked(x,7.58) && blocked(x,7.96))
    for (const y of [.5,1.63,2.49]) {
      ray.ray.origin.set(x,y,5)
      assert.ok(Math.abs(ray.intersectObjects(scene.children)[0].distance-3)<.001)
    }
  }
  for (const side of [-1,1]) {
    assert.ok(blocked(side*10,0))
    assert.ok(blocked(0,side*8))
    for (let z=-3.56;z<-.5;z+=.2) assert.ok(!blocked(side*1.86,z))
  }
  for (const x of bays) {
    assert.ok(blocked(x,-4.97))
    for (let z=-4.77;z<=0;z+=.2) {
      assert.ok(!blocked(x-.98,z,.05) && !blocked(x+.98,z,.05))
    }
  }
  assert.equal(dividers[3]-dividers[2],4.5)
  for (const x of dividers.slice(1,-1)) {
    assert.ok(blocked(x,.19) && blocked(x,1.02))
  }
})

test('B1 batches the garage into seven draws with continuous epoxy and nine luminous panels', () => {
  const scene = new T.Scene()
  const { floor } = buildGarage(scene)
  scene.updateMatrixWorld()
  let triangles=0, bytes=0
  for (const mesh of scene.children) {
    const {index,attributes} = mesh.geometry
    triangles+=index.count/3*mesh.count
    bytes+=index.array.byteLength
    for(const attribute of [...Object.values(attributes),mesh.instanceMatrix,mesh.instanceColor]) {
      if (!attribute) continue
      bytes+=attribute.array.byteLength
      assert.equal(attribute.count,attribute.isInstancedBufferAttribute ? mesh.count : attributes.position.count)
      assert.ok(attribute.array.every(Number.isFinite))
    }
  }
  assert.ok(triangles<=10500 && scene.children.length<=7)
  assert.ok(bytes<80000, 'include geometry, instance colours and matrices in the shell budget')
  const size = new T.Box3().setFromObject(floor).getSize(new T.Vector3())
  assert.ok(Math.abs(size.x-20)<1e-5 && Math.abs(size.z-16)<1e-5)
  const ray = new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0))
  const lamp = scene.getObjectByName('B1 lamp')
  assert.ok(lamp.isInstancedMesh && lamp.count===lightsX.length*lightsZ.length)
  for (const x of lightsX) for (const z of lightsZ) {
    ray.ray.origin.set(x,0,z)
    assert.ok(Math.abs(ray.intersectObject(lamp)[0].distance-2.901)<.001)
  }
  const shader={...T.ShaderLib.standard,uniforms:{}}
  floor.material.onBeforeCompile(shader)
  assert.equal(shader.uniforms.aggregateMap.value,scene.getObjectByName('B1 stone').material.map)
  assert.match(shader.fragmentShader,/polish\(outgoingLight\)/)
})


test('B1 shares fixture buffers and preserves the pillar, bumper, sprinkler and stop placements', () => {
  const scene = new T.Scene()
  buildGarage(scene)
  const matrix = new T.Matrix4(), color = new T.Color()
  function includes(batch,x,y,z,tint) {
    const mesh = scene.getObjectByName('B1 '+batch)
    assert.ok(mesh.isInstancedMesh)
    for (let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix)
      const p = matrix.elements
      if (Math.abs(p[12]-x)>1e-5 || Math.abs(p[13]-y)>1e-5 || Math.abs(p[14]-z)>1e-5) continue
      mesh.getColorAt(i,color)
      assert.equal(color.getHex(),tint)
      return
    }
    assert.fail('Missing '+batch+' at '+[x,y,z])
  }
  for (const x of dividers.slice(1,-1)) {
    includes('pipes',x,.565,1.02,0xf7bb27)
    for (const z of [.19,-6.62]) includes('stone',x,2.105,z,0xe3e1d9)
  }
  for (const x of bays) includes('metal',x,.073,-4.97,0x171a1f)
  for (const z of [-4.38,-.514,4.39]) {
    includes('pipes',0,2.937,z,0xad392e)
    for (const x of [-8,-4,0,4,8]) includes('pipes',x,2.737,z,0xc99e69)
  }
  const pipes = scene.getObjectByName('B1 pipes')
  assert.equal(pipes.material,scene.getObjectByName('B1 metal').material)
  const index = pipes.geometry.index, {position,normal} = pipes.geometry.attributes
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3()
  for (let i=0;i<index.count;i+=3) {
    a.fromBufferAttribute(position,index.getX(i))
    b.fromBufferAttribute(position,index.getX(i+1))
    c.fromBufferAttribute(position,index.getX(i+2))
    const face = b.sub(a).cross(c.sub(a))
    assert.ok(face.dot(a.fromBufferAttribute(normal,index.getX(i)))>0,'outward winding on collar and caps')
  }
})

test('Safe Mode delays expensive shell shading without changing glass or leaving stale draw order', () => {
  const scene = new T.Scene()
  const { floor, reduceOverdraw } = buildGarage(scene)
  const original = scene.children.map(mesh => mesh.renderOrder)
  const get = name => scene.getObjectByName('B1 '+name)
  for (const enabled of [true,false,true,false]) {
    reduceOverdraw(enabled)
    if (!enabled) {
      assert.deepEqual(scene.children.map(mesh => mesh.renderOrder),original)
      continue
    }
    for (const part of [get('metal'),get('pipes')]) {
      assert.ok(part.renderOrder > 0)
      assert.ok(part.renderOrder < floor.renderOrder)
      assert.ok(part.renderOrder < get('stone').renderOrder)
      assert.ok(part.material.depthWrite && part.material.depthTest)
    }
    for (const part of [get('sign'),get('lamp'),get('glass')]) assert.equal(part.renderOrder,0)
    assert.ok(get('glass').material.transparent)
  }
})

test('only rough concrete uses the approximate studio environment on Low and Safe',()=>{
  const scene=new T.Scene()
  const {floor,reduceOverdraw}=buildGarage(scene)
  const stone=scene.getObjectByName('B1 stone').material
  for(const enabled of [true,false,true,false]){
    reduceOverdraw(enabled)
    const shader={...T.ShaderLib.standard,uniforms:{}}
    stone.onBeforeCompile(shader)
    assert.equal(shader.fragmentShader.includes('float glossY'),enabled)
    assert.equal(shader.fragmentShader.includes('#include <lights_fragment_maps>'),!enabled)
    assert.equal(floor.material.defines.B1_STONE,undefined)
    assert.equal(scene.getObjectByName('B1 glass').material.defines.B1_STONE,undefined)
  }
})

test('Low epoxy keeps car slices and lamp reflections but uses the simpler studio environment',()=>{
  const scene=new T.Scene()
  const {floor,reduceOverdraw}=buildGarage(scene)
  for(const enabled of [true,false,true,false]){
    reduceOverdraw(enabled)
    const shader={...T.ShaderLib.standard,uniforms:{}}
    floor.material.onBeforeCompile(shader)
    assert.equal(shader.fragmentShader.includes('float glossY'),enabled)
    assert.equal(shader.fragmentShader.includes('#include <lights_fragment_maps>'),!enabled)
    assert.match(shader.fragmentShader,/carSlice/)
    assert.match(shader.fragmentShader,/pearlLamps/)
    assert.equal(!!floor.material.defines.B1_FLOOR,enabled)
  }
})
