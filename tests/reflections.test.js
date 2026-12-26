import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { apartmentProbe } from '../src/reflections.js'

test('apartment gloss bakes one instanced panel batch, updates its lights, and releases it on exit', t => {
  const scene = new THREE.Scene()
  const renderer = {shadowMap:{needsUpdate:true},compile(){}}
  const fixtures = {revision:0,isOn:()=>true}
  const captures = []
  t.mock.method(THREE.PMREMGenerator.prototype, 'fromScene', (room,sigma,near,far,options) => {
    assert.equal(room.children.length,1)
    assert.equal(options.size,64)
    assert.equal(renderer.shadowMap.needsUpdate,false)
    const target = new THREE.WebGLRenderTarget(1,1)
    captures.push({mesh:room.children[0],target})
    return target
  })
  const probe = apartmentProbe(scene, renderer, fixtures)
  const weather = {day:1,clouds:0,dusk:0}
  probe(weather,'low')
  assert.equal(captures.length,0)
  probe(weather,'high')
  probe(weather,'high')
  assert.equal(captures.length,1)
  assert.equal(renderer.shadowMap.needsUpdate,true)
  const {mesh,target} = captures[0]
  assert.ok(mesh.isInstancedMesh)
  assert.equal(mesh.count,19)
  assert.equal(scene.environment,target.texture)
  const transform = new THREE.Matrix4(), tint = new THREE.Color()
  mesh.getMatrixAt(5,transform)
  assert.equal(transform.elements[0],7)
  assert.equal(transform.elements[13],1.5)
  mesh.getColorAt(5,tint)
  assert.ok(Math.abs(tint.b-4.08)<.0001)
  mesh.getColorAt(18,tint)
  assert.equal(tint.r,6)
  const releases = [mesh,mesh.geometry,mesh.material,target].map(x=>t.mock.method(x,'dispose').mock)
  fixtures.revision++
  fixtures.isOn = ()=>false
  probe(weather,'high')
  assert.equal(captures[1].mesh,mesh)
  mesh.getColorAt(18,tint)
  assert.ok(Math.abs(tint.r-.36)<.0001)
  assert.deepEqual(releases.map(r=>r.callCount()),[0,0,0,1])
  probe(weather,'medium')
  assert.equal(captures.length,2)
  assert.equal(scene.environment,captures[1].target.texture)
  assert.deepEqual(releases.map(r=>r.callCount()),[1,1,1,1])
  probe.release()
  assert.equal(scene.environment,null)
  assert.deepEqual(releases.map(r=>r.callCount()),[1,1,1,1])
  probe(weather,'medium')
  assert.notEqual(captures[2].mesh,mesh)
  probe.dispose()
  assert.equal(scene.environment,null)
})
