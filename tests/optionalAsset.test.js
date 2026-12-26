import test from 'node:test'
import assert from 'node:assert/strict'
import { optionalAsset } from '../src/optionalAsset.js'
import { timer } from '../src/gpuTimer.js'

test('optional graphics assets complete normally or release a late result after a deadline', async()=>{
  let signal, discarded
  assert.equal(await optionalAsset(async s=>{ signal=s; return 42 },1000),42)
  assert.ok(signal.aborted)
  let complete
  const stalled = optionalAsset(s=>{ signal=s; return new Promise(resolve=>{ complete=resolve }) },10,value=>{ discarded=value })
  await assert.rejects(stalled,/timed out|cancelled/)
  assert.ok(signal.aborted)
  complete('late texture')
  await new Promise(resolve=>setTimeout(resolve,0))
  assert.equal(discarded,'late texture')
  await assert.rejects(optionalAsset(()=>{ throw Error('decoder unavailable') },1000),/decoder unavailable/)
})

test('driver timer failures disable only optional telemetry and release its query',()=>{
  assert.doesNotThrow(()=>timer({getExtension(){throw Error('driver')}}).start())
  let deleted=0, started=0, ended=0
  const gl = {
    getExtension:()=>({TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2}),
    isContextLost:()=>false,
    createQuery:()=>({}),
    beginQuery(){started++},
    endQuery(){ended++},
    getParameter:()=>false,
    getQueryParameter(){throw Error('broken GPU query')},
    deleteQuery(){deleted++},
  }
  const timing=timer(gl)
  timing.start()
  timing.stop()
  assert.equal(timing.start(),undefined)
  assert.equal(timing.start(),undefined)
  timing.dispose()
  assert.deepEqual([started,ended,deleted],[1,1,1])
})
