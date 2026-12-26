import test from 'node:test'
import assert from 'node:assert/strict'
import { measure } from '../scripts/stress.mjs'
import { cpuSplit } from '../scripts/cpuSplit.mjs'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

test('adaptive stress feeds real wall intervals and preserves pan activity for the governor',async t=>{
  let now=0
  const steps=[], speeds=[39,81,67,43]
  const player={yaw:0}
  const renderer={domElement:{width:390,height:844},info:{render:{calls:3,triangles:900}}}
  const measureState={
    renderer,game:{state:{player}},panning:false,
    scale:.84,tier:1,constrained:true,
    step(ms){
      steps.push({ms,panning:measureState.panning,yaw:player.yaw})
      now+=7
    },
  }
  // Browser-free fixture: step consumes 7ms, callback returns at the
  // repeating wall interval; measure's adaptive branch must feed that
  // exact preceding interval, including warm-up frames.
  t.mock.method(performance,'now',()=>now)
  const previousWindow=globalThis.window, previousDocument=globalThis.document, previousRaf=globalThis.requestAnimationFrame
  globalThis.window={measure:measureState}
  globalThis.document={getElementById:()=>({style:{}})}
  globalThis.requestAnimationFrame=resolve=>{
    now+=speeds[(steps.length-1)%speeds.length]-7
    resolve(now)
  }
  t.after(()=>{
    if(previousWindow===undefined) delete globalThis.window
    else globalThis.window=previousWindow
    if(previousDocument===undefined) delete globalThis.document
    else globalThis.document=previousDocument
    if(previousRaf===undefined) delete globalThis.requestAnimationFrame
    else globalThis.requestAnimationFrame=previousRaf
  })
  const noSplit=await measure({count:12,pan:.85,pose:null,hide:false,cycles:3,adaptive:true})
  const result=noSplit
  assert.equal(result.split,undefined)
  assert.equal(steps.length,24)
  assert.ok(steps.every(s=>s.panning))
  assert.equal(steps[0].ms,1000/30)
  for(let i=1;i<steps.length;i++) assert.equal(steps[i].ms,speeds[(i-1)%4])
  assert.ok(steps.some(s=>Math.abs(s.yaw)>.7))
  assert.equal(player.yaw,0)
  assert.equal(measureState.panning,false)
  assert.equal(result.meanPixels,390*844)
  assert.equal(result.meanScale,.84)
  assert.equal(result.ms,3*speeds.reduce((a,b)=>a+b,0))
  assert.deepEqual(result.tierFrames,[0,12,0,0])
  assert.equal(result.reliefFrames,12)
  steps.length=0
  window.cpuSplit={data:{old:999}}
  const previousStep=measureState.step
  measureState.step=ms=>{
    previousStep(ms)
    window.cpuSplit.data.roomRender=(window.cpuSplit.data.roomRender||0)+5
  }
  const profile=await measure({count:12,pan:.85,pose:null,hide:false,cycles:3})
  assert.ok(steps.every(s=>s.ms===1000/30 && !s.panning))
  assert.deepEqual(profile.split,{roomRender:5})
})

// The instrumentation is opt-in and only used by the dev profiler. If a
// future refactor changes a marker, fail rather than report zero silently.
test('CPU split validates source markers and produces valid module syntax',()=>{
  for (const path of ['main.js','apartmentFrame.js']) {
    const source=readFileSync(new URL('../src/'+path,import.meta.url),'utf8')
    const instrumented=cpuSplit(source,'/src/'+path)
    const lf=source.replaceAll('\r\n','\n')
    assert.equal(cpuSplit(lf.replaceAll('\n','\r\n'),'/src/'+path),cpuSplit(lf,'/src/'+path))
    assert.notEqual(instrumented,source)
    const checked=spawnSync(process.execPath,['--check','--input-type=module'],{input:instrumented,encoding:'utf8'})
    assert.equal(checked.status,0,checked.stderr)
    assert.throws(()=>cpuSplit('', '/src/'+path), /Missing CPU split marker/)
  }
})
