import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { roomEffects } from '../src/roomEffects.js'
import { presets } from '../src/quality.js'

function fixture() {
  let target = null
  const compiles = [], draws = []
  const renderer = {
    getDrawingBufferSize(size){size.set(320,180)},
    getRenderTarget(){return target},
    setRenderTarget(next){target = next},
    compile(mesh){compiles.push([mesh.material, target])},
    render(mesh){draws.push([mesh.material, target])},
    clear(){},
  }
  const effects = roomEffects(renderer)
  const camera = new PerspectiveCamera()
  function draw() {
    let frame
    draws.length = 0
    effects.draw(camera, () => {frame = target})
    return frame
  }
  effects.configure(presets.medium)
  return {renderer,effects,compiles,draws,draw}
}

test('preparing High compiles once per tick with no extra draws or replacement of shared targets',async t=>{
  // SMAAPass loads two lookup images. This test uses the real pass with a mock renderer.
  globalThis.Image = class {}
  t.after(()=>{delete globalThis.Image})
  const {renderer,effects,compiles,draws,draw} = fixture()
  const frame = draw(), half = draws[0][1], memory = effects.bytes()
  for (let i=0; i<5; i++) {
    assert.equal(effects.prepareHigh(),false)
    await effects.ready()
    assert.equal(compiles.length,i+1)
    assert.equal(renderer.getRenderTarget(),null)
    assert.equal(draws.length,2)
    assert.equal(draw(),frame)
    assert.equal(effects.bytes(),memory)
  }
  assert.equal(effects.prepareHigh(),true)
  assert.deepEqual(compiles.map(([,target])=>!!target),[true,true,true,true,false])
  effects.configure(presets.high)
  assert.equal(draw(),frame)
  assert.equal(draws[0][1],half)
  assert.equal(draws.length,5)
  for(let i=0; i<5; i++) assert.equal(compiles[i][0],draws[i][0])
  assert.ok(effects.bytes()>memory)
  effects.configure(presets.medium)
  assert.equal(draw(),frame)
  assert.equal(draws.length,2)
  assert.equal(effects.bytes(),memory)
  effects.dispose()
  assert.equal(effects.bytes(),0)
})

test('leaving for B1 cancels a pending pass and resumes with the current setting',async()=>{
  const {effects,draws,draw} = fixture()
  effects.prepareHigh()
  const pending = effects.ready()
  effects.dispose()
  effects.configure(presets.high)
  await pending
  assert.equal(effects.ready(),undefined)
  assert.equal(effects.bytes(),0)
  effects.configure(presets.low)
  assert.equal(draw(),null)
  assert.equal(draws.length,0)
})
