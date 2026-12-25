import assert from 'node:assert/strict'
import test from 'node:test'
import { advanceGait, walkSpeed } from '../src/navigation.js'
import { createFootsteps, createSound, outdoorLevels } from '../src/sound.js'
import { footfall, windowAcoustics } from '../src/audioAcoustics.js'
import { bed, bedroom } from '../src/bedroomLayout.js'
import { createBedroomPocket, createPocket } from '../src/pocket.js'

test('weather ambience follows precipitation, wind and distance from the windows', () => {
  const clear = { windSpeed: 0, rain: 0, snow: 0, fog: 0, night: 0 }
  const day = outdoorLevels(clear, 1)
  assert.equal(day.rain, 0)
  assert.equal(day.wind, 0)
  for (const effect of ['snow', 'fog', 'night']) {
    const quiet = outdoorLevels({ ...clear, [effect]: 1 }, 1)
    assert.ok(quiet.city < day.city)
    assert.equal(quiet.rain, 0)
  }
  const storm = { ...clear, rain: 1, windSpeed: 20 }
  const window = outdoorLevels(storm, 1)
  const bathroom = outdoorLevels(storm, 6.2)
  assert.ok(window.rain > outdoorLevels({ ...storm, rain: 0.1 }, 1).rain)
  for (const layer of ['city', 'rain', 'wind']) {
    assert.ok(window[layer] > bathroom[layer] && bathroom[layer] > 0)
  }
})

test('footfalls match the bath, bedroom rug and surrounding boards', () => {
  const rug = { x: bed.x, z: bed.z - 1.4 }
  const floor = { x: bed.x, z: bed.z - 1.8 }
  assert.equal(footfall({ x: 5.3, z: 5.9 }).surface, 'tile')
  assert.equal(footfall({ x: 4.7, z: 5.9 }).surface, 'wood')
  assert.equal(footfall({ x: 6, z: 3.7 }).surface, 'wood')
  assert.equal(footfall(rug).surface, 'rug')
  assert.equal(footfall(rug, 1, 0, true).surface, 'concrete')
  assert.equal(footfall({ x:5.3, z:5.9 }, 1, 0, true).surface, 'concrete')
  assert.equal(footfall(floor).surface, 'wood')
  assert.ok(footfall(rug).level < footfall(floor).level)
  assert.ok(footfall(floor, 0.2).level < footfall(floor, 1).level)
  const low = footfall(floor, 1, 0), high = footfall(floor, 1, 1)
  assert.ok(low.rate < 1 && high.rate > 1 && high.rate - low.rate < 0.05)
  assert.ok(low.level < high.level && high.level <= 1)
})

test('turning moves the window sound across the listener without changing its level', () => {
  for (const x of [0, (bedroom.left + bedroom.right) / 2]) {
    const ear = { x, z: 1 }
    assert.equal(windowAcoustics(ear, 0).pan, 0)
    const right = windowAcoustics(ear, Math.PI / 2)
    const left = windowAcoustics(ear, -Math.PI / 2)
    assert.ok(right.pan > 0 && right.pan < 0.5)
    assert.equal(left.pan, -right.pan)
    assert.equal(left.level, right.level)
  }
})

test('the bath door progressively muffles the windows without muting the hall', () => {
  const door = createPocket()
  const hall = () => windowAcoustics({ x: 4, z: 6 }, 0, door)
  const bath = () => windowAcoustics({ x: 6, z: 6 }, 0, door)
  const outside = hall(), open = bath()
  assert.ok(open.level < outside.level && open.cutoff < outside.cutoff)
  door.toggle()
  door.update(0.34)
  const sliding = bath()
  door.update(0.34)
  const closed = bath()
  for (const key of ['level', 'cutoff']) {
    assert.ok(open[key] > sliding[key] && sliding[key] > closed[key] && closed[key] > 0)
  }
  assert.deepEqual(hall(), outside)
})

test('the bedroom door muffles nearby spill while preserving the bedroom windows', () => {
  const door = createBedroomPocket()
  const listen = (x, z) => windowAcoustics({ x, z }, 0, undefined, door)
  const open = listen(3.9, 2.9), byGlass = listen(6, 0.8)
  door.toggle()
  door.update(1)
  const closed = listen(3.9, 2.9)
  assert.ok(closed.level < open.level && closed.cutoff < open.cutoff)
  assert.deepEqual(listen(6, 0.8), byGlass)
})

test('full speed accents a stride while a slow joystick sounds each separate contact', () => {
  for (const hz of [12, 30, 60, 144]) for (const speed of [1, 0.5, 0.2]) {
    const gait = { steps: 0, pace: 0, stride: 0 }
    const footsteps = createFootsteps()
    const clips = [], times = []
    for (let frame = 1; frame <= hz * 10; frame++) {
      const before = Math.floor(gait.steps)
      advanceGait(gait, walkSpeed * speed / hz, 1 / hz)
      const clip = footsteps(gait.steps, frame / hz, true)
      if (!clip) continue
      assert.ok(Math.floor(gait.steps) > before)
      const gap = frame / hz - times.at(-1)
      if (times.length) assert.ok(gap >= 0.39 && gap < 0.75, String(gap))
      times.push(frame / hz)
      clips.push(clip)
    }
    assert.deepEqual(clips.slice(0, 4), ['step0', 'step1', 'step2', 'step3'])
    if (speed === 1) assert.equal(times.length, 21)
    if (speed === 0.2) assert.equal(times.length, Math.floor(gait.steps))
  }
})

test('stopping, pushing on walls and resuming audio never replay a suppressed step', () => {
  const footsteps = createFootsteps()
  assert.equal(footsteps(1, 0.25, true), 'step0')
  assert.equal(footsteps(2, 0.49, true), undefined)
  assert.equal(footsteps(2, 2, true), undefined)
  assert.equal(footsteps(3, 2.2, false), undefined)
  assert.equal(footsteps(3, 3, true), undefined)
  assert.equal(footsteps(4, 3.25, true), 'step1')
})

test('one timed horn before each departure, quieter in NYC and silent for missed departures', async () => {
  const { departureSignal } = await import('../src/ferryHorn.js')
  const signal = departureSignal()
  const cues = []
  for(let tick=0;tick<=5450;tick++) {
    const t = tick/10
    const cue = signal(t, t<270 || t>400)
    if (cue) cues.push([Math.round(t),cue])
  }
  assert.deepEqual(cues,[[20,1],[150,.21],[410,.21],[540,1]])
  assert.equal(signal(540.3,true),0)
  assert.equal(signal(900,true),0)
})

function audioPage(t, { muted, onlyGesture, noIdle } = {}) {
  const window = new EventTarget(), document = new EventTarget()
  const toggle = new EventTarget()
  const calls = [], requests = []
  let idle
  const schedule = callback => { idle = callback }
  window.matchMedia = () => ({matches: false})
  if (!noIdle) window.requestIdleCallback = schedule
  window.setTimeout = schedule
  window.AudioContext = class {
    state = 'running'
    constructor() {
      calls.push('open')
      if (onlyGesture && calls.length === 1) throw new Error('gesture required')
    }
    async suspend() {
      calls.push('suspend')
      this.state = 'suspended'
    }
    async resume() {
      calls.push('resume')
      this.state = 'running'
    }
    async close() { calls.push('close') }
  }
  document.getElementById = id => id === 'sound' ? toggle : new EventTarget()
  const localStorage = {getItem: () => muted ? 'off' : 'on', setItem() {}}
  for (const [key,value] of Object.entries({document,window,localStorage})) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(() => {
      if (original) Object.defineProperty(globalThis,key,original)
      else delete globalThis[key]
    })
  }
  t.mock.method(globalThis, 'fetch', async path => {
    requests.push(path)
    return {ok:false}
  })
  const sound = createSound()
  return { window, document, toggle, calls, requests, sound, prepare: () => idle?.() }
}

test('idle audio preparation keeps the mixer silent until synchronous input unlocks it', async t => {
  const { sound, prepare, calls, requests, document, window } = audioPage(t)
  prepare()
  assert.deepEqual(calls,['open','suspend'])
  assert.equal(sound.audioContext,null)
  assert.equal(requests.length,4)
  assert.ok(requests.every(path => path.includes('/step')))
  document.dispatchEvent(new Event('keydown'))
  const context = sound.audioContext
  assert.equal(context.state,'running')
  document.dispatchEvent(new Event('pointerup'))
  assert.deepEqual(calls,['open','suspend','resume'])
  await Promise.resolve()
  assert.equal(requests.filter(path => path.endsWith('city.mp3')).length,1)
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(sound.audioContext,null)
  window.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:true}))
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(sound.audioContext,context)
  window.dispatchEvent(new Event('pagehide'))
  assert.deepEqual(calls,['open','suspend','resume','suspend','resume','close'])
})

test('a touch before idle preparation opens only one device', t => {
  const { sound, calls, prepare, document } = audioPage(t,{noIdle:true})
  document.dispatchEvent(new Event('touchend'))
  prepare()
  assert.deepEqual(calls,['open','resume'])
  assert.ok(sound.audioContext)
})

test('a browser requiring a gesture can retry device creation on the first tap', t => {
  const { sound, calls, prepare, document } = audioPage(t,{onlyGesture:true, noIdle:true})
  prepare()
  assert.equal(sound.audioContext,null)
  document.dispatchEvent(new Event('touchend'))
  assert.deepEqual(calls,['open','open','resume'])
  assert.ok(sound.audioContext)
})

test('muted pages fetch no steps and never prepare a context until explicitly enabled', t => {
  const { sound, calls, requests, prepare, document, toggle } = audioPage(t,{muted:true})
  prepare()
  document.dispatchEvent(new Event('keydown'))
  assert.deepEqual(calls,[])
  assert.deepEqual(requests,[])
  toggle.checked = true
  toggle.dispatchEvent(new Event('change'))
  assert.ok(sound.audioContext)
  toggle.checked = false
  toggle.dispatchEvent(new Event('change'))
  assert.equal(sound.audioContext,null)
  assert.deepEqual(calls,['open','resume','suspend'])
})

test('a page hidden or closed during loading never opens the device in the background', t => {
  const { calls, prepare, document, window } = audioPage(t)
  document.hidden = true
  prepare()
  document.hidden = false
  window.dispatchEvent(new Event('pagehide'))
  prepare()
  assert.deepEqual(calls,[])
})
