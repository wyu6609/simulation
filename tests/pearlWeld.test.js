import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, Float32BufferAttribute, Uint8BufferAttribute } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { weldFenderSheets } from '../src/garage/pearlBatch.js'
function compare(geometry) {
  const expected=mergeVertices(geometry,1e-5),actual=weldFenderSheets(geometry)
  assert.deepEqual(actual.index.array,expected.index.array)
  assert.deepEqual(Object.keys(actual.attributes),Object.keys(expected.attributes))
  for(const name of Object.keys(expected.attributes)){
    const a=actual.attributes[name],b=expected.attributes[name]
    assert.equal(a.normalized,b.normalized)
    assert.deepEqual(a.array,b.array)
  }
  assert.deepEqual(actual.groups,expected.groups)
  assert.deepEqual(actual.userData,expected.userData)
  return actual
}
test('fender welding preserves Three bins, first-corner order, color boundaries and repeated indices',()=>{
  const geometry=new BufferGeometry()
  const xyz=[],rgb=[]
  for(let i=0;i<256;i++){
    xyz.push(-.0000049,.0000051,0)
    rgb.push(i,255-i,i)
  }
  xyz.push(-.0000048,.0000052,0, -.000006,.000017,0, -.0000049,.0000051,0)
  rgb.push(9,246,9, 9,246,9, 9,246,9)
  geometry.setAttribute('position', new Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new Uint8BufferAttribute(rgb,3,true))
  const ids=[258,257,256,9,0,255,...Array.from({length:256},(_,i)=>255-i),9,256]
  geometry.setIndex(ids)
  const welded=compare(geometry)
  assert.equal(welded.attributes.position.count,257)
  // Additional attributes and geometry metadata keep the generic path.
  geometry.setAttribute('uv',new Float32BufferAttribute(new Float32Array(xyz.length/3*2),2))
  geometry.addGroup(0,3,0)
  geometry.userData.note='future sheet'
  compare(geometry)
})
