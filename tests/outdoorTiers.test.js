import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createPrecipitation } from '../src/precipitation.js'
import { createBoatTraffic } from '../src/boats.js'
import { createManhattan } from '../src/sky/manhattan.js'
import { riverCapture } from '../src/sky/river.js'
import { weatherNoise } from '../src/sky/sky.js'

const weather = { day:1, night:0, dusk:0, fog:0, clouds:.5, wind:2, rain:1, snow:0 }

test('all tiers preserve the precipitation curve and switch budgets without seed uploads',()=>{
  const world = new T.Group()
  const update = createPrecipitation(world,true)
  const { geometry, material } = world.children[0]
  update(0,weather)
  const { particle } = geometry.attributes
  const version = particle.version
  const counts = [220,440,704,880]
  for (const tier of [0,1,2,3,0]) {
    world.userData.tier = tier
    update(1,weather)
    const budget = counts[tier]
    assert.equal(geometry.instanceCount,budget)
    assert.equal(material.uniforms.rankScale.value,880/budget)
    update(2,{ ...weather,rain:.16 })
    assert.equal(geometry.instanceCount,Math.ceil(budget*.4/.86))
    assert.equal(particle.version,version)
  }
  update(3,{ ...weather,snow:1 })
  assert.equal(geometry.instanceCount,440)
  world.visible = false
  const wind = material.uniforms.drift.value
  update(4,weather)
  assert.ok(material.uniforms.drift.value>wind)
  assert.equal(material.uniforms.time.value,3)
  world.visible = true
  update(5,weather)
  assert.equal(material.uniforms.time.value,5)
  assert.equal(geometry.instanceCount,220)
})

test('wake length and vessel detail respond to the budget without moving hulls or hiding dock passengers',()=>{
  const world = new T.Group()
  const update = createBoatTraffic(world,-120,{value:weatherNoise()},true,true)
  const ferry = world.getObjectByName('Commuter ferry')
  const shuttle = world.getObjectByName('Exchange Place ferry')
  const start = new T.Vector3()
  let previous = 0
  const levels = [0,1,2,2]
  for (let tier=0;tier<=3;tier++) {
    world.userData.tier = tier
    update(0,weather)
    if (!tier) start.copy(ferry.position)
    assert.ok(ferry.position.equals(start))
    assert.equal(ferry.geometry.drawRange.count,ferry.geometry.userData.lod[levels[tier]])
    const u = ferry.material.uniforms
    assert.equal(u.tier.value,tier)
    assert.ok(u.wakeSpan.value>previous)
    previous = u.wakeSpan.value
    assert.equal(shuttle.geometry.drawRange.count,shuttle.geometry.index.count)
    assert.equal(shuttle.material.uniforms.occupied.value,6)
    update(130,weather)
    assert.equal(shuttle.geometry.drawRange.count,shuttle.geometry.userData.lod[0])
  }
})

test('landmark indices retain every front-facing facet for the apartment and reflection',()=>{
  const river = -120.4
  const city = createManhattan({},river,true)
  const mesh = city.getObjectByName('Manhattan landmarks')
  const { index, attributes:{position,normal} } = mesh.geometry
  const drawn = new Set(index.array)
  const point = new T.Vector3(), n = new T.Vector3()
  assert.ok(index.count<position.count*.7)
  for (const eye of [
    new T.Vector3(-3.5,1.62-river,.2),
    new T.Vector3(9,1.62-river,6),
    new T.Vector3(0,river-1.62,0)
  ]) {
    for (let i=0; i<position.count; i+=3) {
      if (point.fromBufferAttribute(position,i).sub(eye).dot(n.fromBufferAttribute(normal,i)) < -.001) {
        for (let j=i; j<i+3; j++) assert.ok(drawn.has(j))
      }
    }
  }
  city.updateMatrixWorld()
  const camera = new T.PerspectiveCamera(65,390/844,6,16000)
  camera.updateMatrixWorld()
  mesh.onBeforeRender(null,null,camera)
  assert.ok(mesh.geometry.drawRange.count>0 && mesh.geometry.drawRange.count<index.count)
})

test('the same reflection sampler resizes and refreshes on entry and exit from Safe Mode',()=>{
  const sky = {
    phase:{value:new T.Vector3(1,0,0)}, tier:{value:2}, resolution:{value:new T.Vector2()},
    fog:{value:0}, gloom:{value:0},
  }
  const capture = riverCapture(new T.Group(),sky,-120,true)
  const sampler = capture.texture
  const passes = []
  const renderer = {
    shadowMap:{needsUpdate:true}, getRenderTarget(){return null}, getClearAlpha(){return 1},
    getClearColor(){}, setClearColor(){}, setRenderTarget(){}, getDrawingBufferSize(v){v.set(390,844)},
    render(){passes.push(sky.resolution.value.toArray())},
  }
  for(const tier of [2,0,0,2]) {
    sky.tier.value=tier
    capture.refresh(renderer)
    assert.equal(capture.texture,sampler)
    assert.deepEqual(sky.resolution.value.toArray(),[390,844])
    assert.ok(renderer.shadowMap.needsUpdate)
  }
  assert.deepEqual(passes,[[1024,171],[512,85],[1024,171]])
  capture.dispose()
})
