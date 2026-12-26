import test from 'node:test'
import assert from 'node:assert/strict'
import { initialTier, frameBudget } from '../src/frameBudget.js'
import { disposeRooms } from '../src/disposeRooms.js'
import { Scene, Mesh, BoxGeometry, MeshBasicMaterial, WebGLRenderTarget } from 'three'

test('tier hints tolerate missing memory, masked renderers and a range of WebGL limits',()=>{
  assert.equal(initialTier({touch:true,cores:8,memory:4,dpr:2,maxTexture:8192,userAgent:'Android'}),0)
  assert.equal(initialTier({touch:true,cores:8,renderer:'Adreno (TM) 506'}),0)
  assert.equal(initialTier({touch:true,cores:6,userAgent:'iPhone OS 16_7'}),1)
  assert.equal(initialTier({touch:true}),2)
  assert.equal(initialTier({touch:false,maxTexture:16384}),3)
  assert.equal(initialTier({touch:true,maxTexture:8192,dpr:3}),1)
  assert.equal(initialTier({touch:false,maxTexture:4096}),0)
})

function trace(initial) {
  const sample = frameBudget()
  const steps = []
  let tier = initial
  function run(count, ms, auto = true, scale = 1) {
    for (let i=0;i<count;i++) {
      const step = sample.sample((typeof ms==='function'?ms(i):ms)/1000,tier,3,auto,scale)
      if (step) steps.push(tier+=step)
    }
  }
  return {sample,steps,run}
}

test('one shader spike is harmless, sustained pressure walks down and recovery waits',()=>{
  const {sample,run,steps} = trace(3)
  run(90,16.67)
  run(1,700)
  run(100,16.67)
  assert.deepEqual(steps,[])
  run(45,55)
  assert.deepEqual(steps,[])
  run(32,55)
  assert.deepEqual(steps,[2])
  run(240,55)
  assert.deepEqual(steps,[2,1,0])
  run(940,16.67)
  assert.equal(steps.length,3)
  run(1580,16.67)
  assert.deepEqual(steps,[2,1,0,1])
  assert.ok(Math.abs(sample.average-16.67)<.01)
  sample.reset()
  assert.equal(sample.p95,0)
})

test('rolling p95 sees stutters, manual override holds and capped 30 Hz is stable',()=>{
  const {steps,run,sample} = trace(2)
  run(400,1000/30)
  run(500,55,false)
  assert.deepEqual(steps,[])
  sample.reset()
  run(340,i=>i%10===0 ? 37 : 16)
  assert.equal(sample.p95,37)
  assert.ok(sample.average<21)
  assert.deepEqual(steps,[1])
  run(3000,16.66,true,.8)
  assert.equal(steps.length,1)
})

test('scene disposal releases shared resources and reflection framebuffers exactly once',()=>{
  const scene = new Scene(), target = new WebGLRenderTarget(32,32)
  const material = new MeshBasicMaterial({map:target.texture}), geometry=new BoxGeometry()
  scene.add(new Mesh(geometry,material),new Mesh(geometry,material))
  let count = 0
  for (const obj of [material,geometry,target]) obj.addEventListener('dispose',()=>count++)
  disposeRooms(scene)
  assert.equal(count,3)
})

test('Auto waits for quiet frames and prepared effects to promote, without delaying pressure relief',()=>{
  const budget = frameBudget()
  let ticks = 0
  const effects = { prepareHigh(){ return ++ticks > 5 } }
  function run(frames, active, dt=1/60, ceiling=3, auto=true) {
    for (let i=0; i<frames; i++) {
      const step = budget.sample(dt,2,ceiling,auto,1,active,effects)
      if (step) return step
    }
    return 0
  }
  assert.equal(run(1000,true),0)
  assert.equal(run(20,false),0)
  assert.equal(ticks,0)
  assert.equal(run(210,false),1)
  assert.equal(ticks,6)
  assert.equal(run(160,true,.055),-1)
  budget.reset()
  assert.equal(run(1000,false,1/60,2),0)
  assert.equal(run(1000,false,1/60,3,false),0)
  assert.equal(ticks,6)
})

test('automatic relief precedes a tier drop, holds through short dips and clears on reset',()=>{
  const {sample,run,steps} = trace(2)
  run(44,40)
  assert.equal(sample.constrained,true)
  assert.deepEqual(steps,[])
  run(30,16)
  assert.equal(sample.constrained,true)
  sample.reset()
  assert.equal(sample.constrained,false)
  run(220,50,false)
  assert.equal(sample.constrained,false)
  run(300,1000/30)
  assert.equal(sample.constrained,false)
})
test('the lowest tier can shed transient work and releases it after sustained recovery',()=>{
  const {sample,run} = trace(0)
  run(90,42)
  assert.ok(sample.constrained)
  run(400,16)
  assert.ok(!sample.constrained)
})

test('pinned Safe Mode can pace background work without ever switching tiers',()=>{
  const {sample,run,steps} = trace(0)
  run(210,1000/30,false)
  assert.equal(sample.constrained,false)
  run(140,50,false)
  assert.ok(sample.constrained)
  run(80,16,false)
  assert.ok(sample.constrained)
  run(1500,16,false)
  assert.equal(sample.constrained,false)
  assert.deepEqual(steps,[])
})

test('manual Low relieves consecutive severe stalls promptly, without changing preset',()=>{
  const {sample,run,steps} = trace(1)
  run(60,16,false)
  run(7,55,false)
  assert.equal(sample.constrained,false)
  run(1,55,false)
  assert.equal(sample.constrained,true)
  run(1500,16,false)
  assert.equal(sample.constrained,false)
  assert.deepEqual(steps,[])
})
