import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { releaseGeometryBuffers, registerVariants } from '../src/disposeRooms.js'

test('hidden room releases shared geometry once, including inactive variants, and retains CPU data',()=>{
  const scene=new T.Scene(), geometry=new T.BoxGeometry(), alternate=geometry.clone()
  const material=new T.MeshBasicMaterial(), a=new T.Mesh(geometry,material), b=new T.Mesh(geometry,material)
  scene.add(a,b)
  registerVariants(a,geometry,alternate)
  let released=0
  geometry.addEventListener('dispose',()=>released++)
  alternate.addEventListener('dispose',()=>released++)
  material.addEventListener('dispose',()=>assert.fail('material must stay warm'))
  const position=geometry.attributes.position.array
  releaseGeometryBuffers(scene)
  assert.equal(released,2)
  assert.equal(a.geometry,geometry)
  assert.equal(b.geometry,geometry)
  assert.equal(geometry.attributes.position.array,position)
})

test('hidden instances release their separate GPU buffers without discarding CPU instance data',()=>{
  const scene=new T.Scene(), geometry=new T.BoxGeometry(), material=new T.MeshBasicMaterial()
  const instances=new T.InstancedMesh(geometry,material,2)
  instances.setColorAt(0,new T.Color(0x123456))
  instances.setMatrixAt(0,new T.Matrix4().makeTranslation(1,2,3))
  const morphing=new T.InstancedMesh(geometry,material,1)
  morphing.morphTexture=new T.DataTexture(new Float32Array([1,0,0,0]),1,1)
  scene.add(instances,morphing)
  let released=0
  instances.addEventListener('dispose',()=>released++)
  morphing.addEventListener('dispose',()=>assert.fail('morph texture state must stay intact'))
  morphing.morphTexture.addEventListener('dispose',()=>assert.fail('morph texture must stay intact'))
  const matrix=instances.instanceMatrix.array, color=instances.instanceColor.array
  const matrixValues=Array.from(matrix),colorValues=Array.from(color),morph=morphing.morphTexture
  releaseGeometryBuffers(scene)
  assert.equal(released,1)
  assert.equal(instances.instanceMatrix.array,matrix)
  assert.equal(instances.instanceColor.array,color)
  assert.deepEqual(Array.from(matrix),matrixValues)
  assert.deepEqual(Array.from(color),colorValues)
  assert.equal(morphing.morphTexture,morph)
})
