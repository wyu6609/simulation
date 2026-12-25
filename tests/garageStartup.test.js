import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { parkedHybrid } from '../src/garage/startup.js'

function setup(reduce) {
  const scene = new THREE.Scene(), body = new THREE.Group()
  scene.add(body)
  function attach(name,userData={}) {
    const m = new THREE.MeshStandardMaterial({name,userData})
    body.add(new THREE.Mesh(new THREE.BufferGeometry(),m))
    return m
  }
  const guide = attach('pearl-drl',{paths:[]})
  const projector = attach('pearl-projector',{pupils:[]})
  projector.uniforms = {beam:{value:0}}
  const tail = attach('tail',{runningIntensity:1.4,brakeIntensity:3.9})
  const reverse = attach('reverse-lamp')
  const spill = new THREE.Vector2()
  const dash = []
  const ignition = parkedHybrid(scene,body,(...args)=>dash.push(args),
    {material:{userData:{pearlLamps:spill}}},{},{matches:reduce},()=>0)
  const tick = dt=>ignition.update(dt,0,900)
  return {ignition, tick, spill, guide, tail, reverse, dash, body, vapor:scene.getObjectByName('Tailpipe vapor')}
}

test('entering B1 sweeps the front guides, powers the cluster and keeps the rear running lights on in Park',()=>{
  const {ignition, tick, spill, guide, tail, reverse, dash} = setup(false)
  for(let visit=0;visit<2;visit++) {
    ignition.start()
    assert.equal(guide.emissiveIntensity,3.8)
    assert.equal(tail.emissiveIntensity,1.4)
    assert.deepEqual(spill.toArray(),[0,1])
    tick(1)
    assert.ok(spill.x>0 && spill.x<1)
    tick(1)
    assert.equal(ignition.starting,false)
    assert.deepEqual(spill.toArray(),[1,1])
    assert.equal(reverse.emissiveIntensity,0)
    assert.deepEqual(dash.at(-1),['ev',1.9,false,null])
    ignition.stop()
    assert.deepEqual(spill.toArray(),[0,0])
    assert.equal(tail.emissiveIntensity,0)
    assert.equal(guide.emissiveIntensity,0)
    assert.equal(dash.at(-1)[0],'off')
  }
})

test('gas warmup, EV standby and recharge retain running lights and respect reduced motion',()=>{
  for(const reduce of [true,false]){
    const {ignition,tick,dash,tail,vapor,body} = setup(reduce)
    ignition.start()
    assert.equal(ignition.starting,!reduce)
    tick(8)
    tick(.05)
    assert.equal(dash.at(-1)[0],'gas')
    assert.equal(vapor.visible,!reduce)
    assert.equal(body.position.y!==0,!reduce)
    tick(45)
    tick(1.5)
    assert.equal(dash.at(-1)[0],'ev')
    assert.equal(vapor.visible,false)
    assert.equal(tail.emissiveIntensity,1.4)
    tick(90)
    assert.equal(dash.at(-1)[0],'gas')
    ignition.stop()
    assert.equal(vapor.visible,false)
    assert.equal(body.position.y,0)
  }
})

test('B1 shares the mute switch and never plays a late cue after returning upstairs',async t=>{
  const { hybridAudio } = await import('../src/garage/hybridAudio.js')
  const { parkedPhases } = await import('../src/garage/pearl.js')
  const loads=[], starts=[], stopped=[]
  t.mock.method(globalThis,'fetch',async path=>{
    loads.push(path)
    return {ok:true,arrayBuffer:async ()=>path.split('/').at(-1)}
  })
  const context = {
    currentTime:2,
    async decodeAudioData(file){return {file,duration:2}},
    createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){}},disconnect(){}}},
    createBufferSource(){
      return {
        start(time) { starts.push([this.buffer.file,time,this.loop]) },
        stop(){stopped.push(this.buffer.file)},
        connect(){return this}, disconnect(){},
      }
    },
  }
  const sound = {audioContext:null}
  const audio = hybridAudio(sound)
  audio.update(parkedPhases.ready,0)
  assert.equal(loads.length,0)
  sound.audioContext=context
  audio.update(parkedPhases.ready,0)
  audio.stop()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(loads.length,4)
  assert.equal(starts.length,0)
  audio.update(parkedPhases.ready,0)
  audio.update(parkedPhases.ready,1)
  context.currentTime=12
  audio.update(parkedPhases.warmup,0)
  assert.deepEqual(starts.map(s=>s[0]),['ready.mp3','start.mp3','idle.mp3'])
  assert.equal(starts[2][2],true)
  assert.ok(Math.abs(starts[2][1]-starts[1][1]-1.78)<1e-6)
  sound.audioContext=null
  audio.update(parkedPhases.warmup,.5)
  assert.ok(stopped.includes('idle.mp3'))
  sound.audioContext=context
  audio.update(parkedPhases.warmup,1)
  assert.equal(starts.at(-1)[0],'idle.mp3')
  audio.update(parkedPhases.standby,0)
  assert.equal(starts.at(-1)[0],'stop.mp3')
  audio.stop()
  assert.ok(stopped.includes('stop.mp3'))
})

test('looking away skips the instrument display and hidden vapor until the tailpipe returns',()=>{
  const {ignition,dash,vapor} = setup(false)
  ignition.start()
  ignition.update(8,0,900,true,true)
  ignition.update(.1,0,900,true,true)
  assert.ok(vapor.visible)
  const count = dash.length
  ignition.update(.15,0,900,false,false)
  assert.equal(dash.length,count)
  assert.equal(vapor.visible,false)
  ignition.update(.1,0,900,true,true)
  assert.ok(vapor.frustumCulled && vapor.visible)
  assert.ok(vapor.geometry.boundingSphere.radius > 1)
  assert.equal(dash.length,count+1)
})

test('parked gauges and lamps refresh only when their visible inputs change', t => {
  let now = 59999
  t.mock.method(Date, 'now', () => now)
  const {ignition, tick, reverse, dash} = setup(true)
  const writes = t.mock.method(reverse.emissive, 'setHex')
  ignition.start()
  tick(.1)
  const frames = dash.length, lights = writes.mock.callCount()
  for (let i=0; i<60; i++) tick(1/60)
  assert.equal(dash.length,frames)
  assert.equal(writes.mock.callCount(),lights)
  now++
  tick(.1)
  assert.equal(dash.length,frames+1)
  assert.equal(writes.mock.callCount(),lights)
  ignition.update(.1,.5,900)
  ignition.update(.1,.5,750)
  assert.equal(writes.mock.callCount(),lights+2)
  assert.equal(dash.length,frames+1)
  ignition.update(.1,.7,700,false,false)
  assert.equal(writes.mock.callCount(),lights+2)
  ignition.update(.1,.7,700,true,true)
  assert.equal(writes.mock.callCount(),lights+3)
  assert.equal(dash.length,frames+2)
  ignition.stop()
})
