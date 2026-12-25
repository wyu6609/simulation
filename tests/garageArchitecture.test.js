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
  let triangles=0
  for (const mesh of scene.children) {
    const {index,attributes} = mesh.geometry
    triangles+=index.count/3
    for(const attribute of Object.values(attributes)) {
      assert.equal(attribute.count,attributes.position.count)
      assert.ok(attribute.array.every(Number.isFinite))
    }
  }
  assert.ok(triangles<=10500 && scene.children.length<=7)
  const size = new T.Box3().setFromObject(floor).getSize(new T.Vector3())
  assert.ok(Math.abs(size.x-20)<1e-5 && Math.abs(size.z-16)<1e-5)
  const ray = new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0))
  const lamp = scene.getObjectByName('B1 lamp')
  for (const x of lightsX) for (const z of lightsZ) {
    ray.ray.origin.set(x,0,z)
    assert.ok(Math.abs(ray.intersectObject(lamp)[0].distance-2.901)<.001)
  }
  const shader={...T.ShaderLib.standard,uniforms:{}}
  floor.material.onBeforeCompile(shader)
  assert.equal(shader.uniforms.aggregateMap.value,scene.getObjectByName('B1 stone').material.map)
  assert.match(shader.fragmentShader,/polish\(outgoingLight\)/)
})
