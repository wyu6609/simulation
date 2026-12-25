import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, Uint8BufferAttribute } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { trimBox, joinFinish } from '../src/garage/pearlBatch.js'

test('parked trim has the same vertices as two-segment Pearl fillets, including the radius clamp', () => {
  for (const dims of [[.2,1,.04],[.002,.02,.11],[.71,.08,.033]]) {
    const trim = trimBox(dims,.003)
    const reference = new RoundedBoxGeometry(...dims,2,.003)
    assert.deepEqual(trim.attributes.position.array,reference.attributes.position.array)
    assert.equal(trim.attributes.uv,undefined)
  }
})

test('parking batches preserve triangle order, smooth and flat normals, and normalized paint', () => {
  const parts = [new BoxGeometry(1,2,3), trimBox([.1,.4,.6],.012),new BoxGeometry(1,1,1)]
  for (const [i,part] of parts.entries()) {
    part.deleteAttribute('uv')
    part.translate(i,0,0)
    part.computeVertexNormals()
    const n = part.attributes.position.count
    part.setAttribute('color',new Uint8BufferAttribute(new Uint8Array(n*3).fill(98+i),3,true))
  }
  const batch = joinFinish(parts)
  const flat = batch.toNonIndexed()
  assert.ok(batch.attributes.position.count<flat.attributes.position.count)
  assert.ok(flat.attributes.color.normalized)
  for (const key of ['position','normal','color']) {
    let offset = 0
    for (const part of parts) {
      const expected = (part.index ? part.toNonIndexed() : part).attributes[key].array
      assert.deepEqual(flat.attributes[key].array.subarray(offset,offset+expected.length),expected)
      offset+=expected.length
    }
    assert.equal(offset,flat.attributes[key].array.length)
  }
})

test('Low cuts small trim triangles without changing the vehicle envelope or large bevels', () => {
  const dims = [.042,.18,.024]
  const lite = trimBox(dims,.003,true)
  const full = trimBox(dims,.003)
  for (const g of [lite,full]) g.computeBoundingBox()
  assert.ok(lite.boundingBox.equals(full.boundingBox))
  assert.equal(lite.attributes.position.count,324)
  assert.deepEqual(trimBox(dims,.013,true).attributes.position.array,trimBox(dims,.013).attributes.position.array)
})

test('parked Pearl builds the visible under-hood surfaces on first opening only',async()=>{
  const canvas = () => new Proxy({},{get:(o,k)=>o[k] || canvas})
  globalThis.document = {createElement:canvas}
  globalThis.window = {matchMedia:()=>({matches:false})}
  globalThis.Path2D = class {}
  try {
    const {makePearl,rig} = await import('../src/garage/pearl.js')
    const {body} = makePearl(true)
    const pose = rig(body)
    const bay = body.getObjectByName('engine-bay')
    pose({})
    assert.equal(bay.children.length,0)
    pose({hood:.3})
    assert.ok(bay.visible)
    const top = bay.children[0]
    let triangles = 0
    top.traverse(o=>{ if (o.isMesh) triangles+=(o.geometry.index?.count ?? o.geometry.attributes.position.count)/3 })
    assert.ok(triangles>0 && triangles<8000)
    pose({hood:0})
    assert.ok(!bay.visible)
    pose({hood:1})
    assert.equal(bay.children.length,1)
    assert.equal(bay.children[0],top)
  } finally {
    delete globalThis.document
    delete globalThis.window
    delete globalThis.Path2D
  }
})
