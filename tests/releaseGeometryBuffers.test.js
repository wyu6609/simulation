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
