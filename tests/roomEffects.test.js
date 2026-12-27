import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, RGFormat, RGBAFormat, UnsignedByteType } from 'three'
import { roomEffects } from '../src/roomEffects.js'
import { presets } from '../src/quality.js'

function fixture(touch = false) {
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
  const effects = roomEffects(renderer,touch)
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
  const edges = draws[2][1], weights = draws[3][1]
  assert.equal(edges.texture.type,UnsignedByteType)
  assert.equal(edges.texture.format,RGFormat)
  assert.equal(weights.texture.format,RGBAFormat)
  assert.equal(draws[3][0].uniforms.tDiffuse.value,edges.texture)
  assert.equal(effects.bytes(),320*180*(12+4+2+4)+160*90*4)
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

test('phone Medium filters the glow at quarter scale while retaining full-size depth, HDR and High AO',()=>{
  const {effects,draw,draws} = fixture(true)
  const frame = draw(), glow = draws[0][1], uniforms = draws[1][0].uniforms
  assert.equal(frame.width,320)
  assert.equal(frame.height,180)
  assert.equal(uniforms.depth.value,frame.depthTexture)
  assert.deepEqual([glow.width,glow.height],[80,45])
  assert.equal(effects.bytes(),320*180*12+80*45*4)
  assert.equal(uniforms.compactBloom.value,true)
  effects.configure({...presets.high,smaa:false})
  assert.equal(draw(),frame)
  assert.deepEqual([glow.width,glow.height],[160,90])
  assert.equal(uniforms.compactBloom.value,false)
  effects.configure(presets.medium)
  assert.equal(draw(),frame)
  assert.deepEqual([glow.width,glow.height],[80,45])
  effects.dispose()
})

test('High AO uses the same full-resolution depth texel for position and depth',()=>{
  const {effects,draw,draws} = fixture(true)
  effects.configure({...presets.high,smaa:false})
  draw()
  const [gather,target] = draws[0]
  assert.equal(gather.defines.OCCLUSION,1)
  assert.deepEqual([target.width,target.height],[160,90])
  const shader = gather.fragmentShader
  assert.match(shader,/textureSize\(depth,0\)/)
  assert.match(shader,/texelFetch\(depth,texel,0\)/)
  assert.match(shader,/center = \(vec2\(texel\)\+\.5\)\/grid/)
  assert.match(shader,/return vec3\(\(2\.\*center-1\.\)\*d\/focal,-d\)/)
  assert.match(shader,/vec3 p = viewPoint\(coord\)/)
  assert.match(shader,/vec3 delta = viewPoint\(q\)-p/)
  effects.dispose()
})
