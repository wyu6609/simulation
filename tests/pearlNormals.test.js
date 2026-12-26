import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferGeometry,BufferAttribute,PlaneGeometry,BoxGeometry,TorusGeometry} from 'three'
import {parkedNormals} from '../src/garage/pearlBatch.js'
function compare(g) {
  const ref=g.clone()
  const previous=g.attributes.normal, version=previous?.version ?? 0
  ref.computeVertexNormals()
  parkedNormals(g)
  assert.deepEqual(g.attributes.normal.array,ref.attributes.normal.array)
  assert.deepEqual(new Uint8Array(g.attributes.normal.array.buffer),new Uint8Array(ref.attributes.normal.array.buffer))
  assert.equal(g.attributes.normal.version,version+1)
  if(previous)assert.equal(g.attributes.normal,previous)
}
test('parked normals retain Three float32 rounding, shared corners, degenerate triangles and unused vertices',()=>{
  for(const g of [new PlaneGeometry(.3,.4,37,21),new BoxGeometry(.5,.7,.3,8,7,9),new TorusGeometry(.7,.13,12,39)]){
    g.rotateX(.137)
    compare(g)
    g.deleteAttribute('normal')
    compare(g)
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(new Float32Array([
    0,-0,0, .01,1.7,-.4, .8,.013,.17, -.3,.5,-.7, 10,10,10, .01,1.7,-.4
  ]),3))
  g.setIndex(new BufferAttribute(new Uint32Array([0,1,2,0,2,3,1,1,2,2,3,2,2,1,5,0,0,0]),1))
  compare(g)
  compare(g)
})
test('parked normals retain the generic path for nonindexed and alternative attribute formats',()=>{
  compare(new PlaneGeometry(.7,.8,4,5).toNonIndexed())
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,1,0]),3))
  g.setIndex(new BufferAttribute(new Uint8Array([0,1,2]),1))
  compare(g)
})
