import test from 'node:test'
import assert from 'node:assert/strict'
import { CanvasTexture, RedFormat } from 'three'
import { halfCanvas } from '../src/textureBudget.js'

function canvasMap(width,height) {
  const copies = []
  const ownerDocument = {
    createElement(tag) {
      assert.equal(tag,'canvas')
      return {getContext:()=>({drawImage(...args) { copies.push(args) }})}
    },
  }
  const source = {ownerDocument,width,height}
  const texture = new CanvasTexture(source)
  texture.anisotropy = 4
  return {copies,source,texture}
}

test('B1 floor and signs halve each dimension only in safe mode and reuse their pixels across toggles', () => {
  for (const h of [1024,512]) {
    const {texture,source,copies} = canvasMap(1024,h)
    let disposals = 0
    texture.addEventListener('dispose',()=>disposals++)
    const version = texture.version
    const setSafe = halfCanvas(texture)
    setSafe(false)
    assert.equal(copies.length,0)
    setSafe(true)
    const half = texture.image
    assert.deepEqual([half.width,half.height],[512,h/2])
    assert.equal(texture.anisotropy,1)
    assert.equal(texture.generateMipmaps,true)
    setSafe(true)
    assert.equal(texture.version,version+1)
    setSafe(false)
    assert.equal(texture.image,source)
    assert.equal(texture.anisotropy,4)
    setSafe(true)
    assert.equal(texture.image,half)
    assert.deepEqual(copies,[[source,0,0,512,h/2]])
    assert.equal(disposals,3)
    texture.dispose()
    setSafe.dispose()
    assert.equal(half.width,0)
    assert.equal(disposals,4)
  }
})

test('single-channel canvas masks keep their format and recover when no smaller canvas is available', () => {
  const {texture,source} = canvasMap(1600,560)
  texture.format = RedFormat
  const setSafe = halfCanvas(texture)
  const make = source.ownerDocument.createElement
  source.ownerDocument.createElement = ()=>({getContext:()=>null})
  setSafe(true)
  assert.equal(texture.image,source)
  source.ownerDocument.createElement = make
  setSafe(true)
  assert.deepEqual([texture.image.width,texture.image.height],[800,280])
  assert.equal(texture.format,RedFormat)
  setSafe(false)
  assert.equal(texture.image,source)
  texture.dispose()
  setSafe.dispose()
})
