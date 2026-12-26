import test from 'node:test'
import assert from 'node:assert/strict'
import { bufferSize, createFrameClock, createResolution } from '../src/resolution.js'

test('the enlarged desktop page slows the visible background to about 15 frames a second', () => {
  for (const hz of [30, 60, 90, 120, 144]) {
    const clock = createFrameClock()
    for (const [start, reading] of [[0, false], [1000, true], [2000, false]]) {
      let count = 0, seconds = 0
      for (let i = 0; i < hz; i++) {
        const elapsed = clock.step(start + (1000 * i) / hz, reading)
        if (elapsed === null) continue
        if (i === 0) assert.equal(elapsed, 0)
        count++
        seconds += elapsed
      }
      assert.equal(count, reading ? 15 : hz)
      assert.ok(seconds > 0.9 && seconds < 1, 'skipped frames still advance the scene clock')
    }
  }
})

test('the opaque reader ticks clocks once per second and resumes rendering without catch-up', () => {
  for (const hz of [30, 60, 90, 120, 144]) {
    const clock = createFrameClock()
    assert.equal(clock.step(0, false), 0)
    const ticks = []
    for (let i = 0; i < 3 * hz; i++) {
      const elapsed = clock.step(100 + (1000 * i) / hz, true, true)
      if (elapsed !== null) ticks.push(elapsed)
    }
    assert.deepEqual(ticks, [0, 1, 1])
    assert.equal(clock.step(3100, true, false), 0, 'rotated to a visible desktop margin')
    assert.equal(clock.step(3116, true, true), 0)
    assert.equal(clock.step(4050, false), 0, 'closed the reader')
    assert.equal(clock.step(4066, false), 0.016)
  }
})

test('zoom exit, rotation and tab resume draw immediately with no catch-up frames', () => {
  const clock = createFrameClock()
  assert.equal(clock.step(0, true), 0)
  assert.equal(clock.step(16, true), null)
  assert.equal(clock.step(32, false), 0)
  assert.equal(clock.step(48, false), 0.016)
  assert.equal(clock.step(64, true), 0)
  clock.reset()
  assert.equal(clock.step(80, true), 0)
  clock.reset()
  assert.equal(clock.step(60_080, true), 0)
  assert.equal(clock.step(60_096, true), null)
  assert.equal(clock.step(61_080, true), 1)
  assert.equal(clock.step(61_096, true), null)
})

function play(state, fps, seconds) {
  let changes = 0
  for (let i = 0; i < fps * seconds; i++) if (state.sample(1 / fps)) changes++
  return changes
}

test('high-DPI phones and desktop keep the same aspect at every quality step', () => {
  for (const [w, h, touch] of [[390, 844, true], [932, 430, true], [768, 1024, true], [3440, 1440, false]]) {
    for (const quality of [0.68, 0.84, 1]) {
      const [width, height] = bufferSize(w, h, 3, touch, quality)
      assert.ok(Math.abs(width / height - w / h) < 0.004)
      assert.ok(width * height < (touch ? 852_000 : 1_673_000))
      assert.deepEqual(bufferSize(h, w, 3, touch, quality), [height, width])
    }
  }
})

test('30 Hz phones hold resolution through first render, tab return and rotation', () => {
  const state = createResolution(true)
  for (let i = 0; i < 5; i++) {
    state.reset()
    state.sample(60)
    assert.equal(play(state, 30, 3), 0)
    assert.equal(state.quality, 1)
  }
})

test('sustained load lowers resolution and brief headroom cannot cause oscillation', () => {
  for (const touch of [true, false]) {
    const state = createResolution(touch)
    assert.equal(play(state, 18, 10), 2)
    const min = state.quality
    assert.equal(min, touch ? 0.68 : 0.82)
    assert.equal(play(state, 60, 1.6), 0)
    assert.equal(play(state, 34, 5), 0)
    assert.equal(state.quality, min)
    play(state, 60, 19)
    assert.equal(state.quality, 1)
  }
})

test('inactive scenes pace their draws without slowing continuous input or wake-up', () => {
  for (const hz of [30, 60, 90, 120, 144, 240]) {
    for (const touch of [true, false]) {
      const clock = createFrameClock(touch)
      for (let i = 0; i < 8 * hz; i++) {
        assert.notEqual(clock.step(i * 1000 / hz, false, false, true), null)
        assert.equal(clock.idle, false)
      }
      let draws = 0
      for (let i = 0; i < hz; i++) {
        if (clock.step(14000 + 1000 * i / hz, false) !== null) draws++
      }
      assert.equal(draws, Math.min(hz, touch ? 30 : 60))
      assert.equal(clock.idle, true)
      clock.wake(14999)
      assert.ok(clock.step(15000, false) > 0)
      assert.equal(clock.idle, false)
      assert.ok(clock.step(15004, false) > 0)
      assert.equal(clock.step(15010, true, true), 0)
      assert.equal(clock.step(36000, false), 0)
      assert.equal(clock.step(36004, false), 0.004)
    }
  }
})

test('an overloaded phone responds to eight consecutive slow frames after warm-up', () => {
  const state = createResolution(true)
  play(state, 60, 1)
  for (let i = 0; i < 7; i++) assert.equal(state.sample(0.06), false)
  state.sample(1 / 60)
  for (let i = 0; i < 7; i++) assert.equal(state.sample(0.06), false)
  assert.equal(state.quality, 1)
  assert.equal(state.sample(0.06), true)
  assert.equal(state.quality, 0.84)
})

test('phone presets spend more pixels on detail while keeping HUD and camera aspect fixed', () => {
  const counts = []
  for (const preset of ['low','medium','high']) {
    const [w,h] = bufferSize(390,844,3,true,1,preset)
    counts.push(w*h)
    assert.ok(w<=Math.round(390*1.25) && h<=Math.round(844*1.25))
    assert.ok(Math.abs(w/h-390/844)<.001)
    assert.deepEqual(bufferSize(844,390,3,true,1,preset),[h,w])
  }
  assert.ok(counts[0]<counts[1] && counts[1]<.86*counts[2])
  assert.equal(counts[0],390*844)
})

test('mobile adapts under sustained dropped frames, favors detail on High and resets on preset change', () => {
  const state = createResolution(true)
  for (let i=0;i<200;i++) state.sample(i%4 ? 1/60 : 1/30,'high')
  assert.equal(state.quality,1)
  for (let i=0;i<200;i++) state.sample(i%4 ? 1/60 : 1/30,'medium')
  assert.equal(state.quality,.82)
  play(state,60,14)
  assert.equal(state.quality,1)
  play(state,40,3)
  assert.ok(state.quality<1)
  state.restart()
  assert.equal(state.quality,1)
})

test('Low and Ultra-low phones can use the emergency pixel budget during prolonged overload', () => {
  const state = createResolution(true)
  for (let i=0;i<105;i++) state.sample(1/18,'low')
  assert.equal(state.quality,.58)
  for (let i=0;i<90;i++) state.sample(1/18,'ultra-low')
  assert.equal(state.quality,.58)
  assert.deepEqual(bufferSize(375,667,2,true,state.quality,'low'),[217,387])
  play(state,60,24)
  assert.equal(state.quality,1)
})

test('pixel budget can fall while moving but only regains detail after input settles',()=>{
  const state = createResolution(true)
  play(state,60,1)
  for (let i=0; i<8; i++) state.sample(.06,'medium',true)
  assert.equal(state.quality,.84)
  for (let i=0; i<420; i++) state.sample(1/60,'medium',true)
  assert.equal(state.quality,.84)
  play(state,60,2)
  assert.equal(state.quality,.92)
})

test('GPU pressure can lower resolution earlier without penalizing a CPU-bound phone',()=>{
  function run(hz,ms) {
    const s = createResolution(true)
    for(let i=0;i<Math.ceil(hz*2.2);i++) s.sample(1/hz,'medium',true,i%8===0 ? ms : undefined)
    return s.quality
  }
  assert.equal(run(55,18),.91)
  assert.equal(run(55,undefined),1)
  assert.equal(run(42,4),1)
  assert.equal(run(42,undefined),.91)
  assert.equal(run(30,24),1)
  assert.ok(run(18,4)<1)
})

test('mobile remembers each room resolution and clears both budgets on preset change',()=>{
  const s = createResolution(true)
  for (let i=0;i<45;i++) s.sample(1/18,'low')
  const apartment = s.quality
  assert.ok(apartment<1 && apartment>.58)
  assert.equal(s.enterRoom(1),false)
  for (let i=0;i<90;i++) s.sample(1/18,'low')
  assert.equal(s.quality,.58)
  assert.equal(s.enterRoom(0),true)
  assert.equal(s.quality,apartment)
  assert.equal(s.enterRoom(1),true)
  assert.equal(s.quality,.58)
  s.restart()
  assert.equal(s.quality,1)
  assert.equal(s.enterRoom(0),false)
  assert.equal(s.quality,1)
})

test('repeated graphics recovery immediately limits the mobile buffer and forgets old room scales',()=>{
  const s=createResolution(true)
  s.enterRoom(1)
  s.emergency()
  assert.equal(s.quality,.68)
  assert.equal(s.enterRoom(0),false)
  for (let i=0;i<100;i++) s.sample(1/18,'ultra-low')
  assert.equal(s.quality,.58)
  s.emergency()
  assert.equal(s.quality,.58)
  s.restart()
  assert.equal(s.quality,1)
})

test('mobile-friendly B1 begins with a lower first-visit pixel budget and restores the apartment',()=>{
  for(const preset of ['low','ultra-low']) {
    const state=createResolution(true)
    assert.equal(state.enterRoom(1,preset),true)
    assert.equal(state.quality,.82)
    assert.equal(state.enterRoom(0,preset),true)
    assert.equal(state.quality,1)
    state.enterRoom(1,preset)
    assert.equal(state.quality,.82)
  }
  for(const preset of ['medium','high']) {
    const state=createResolution(true)
    assert.equal(state.enterRoom(1,preset),false)
    assert.equal(state.quality,1)
  }
})
test('severe sustained overload can spend fewer pixels only in Safe or mobile Low B1',()=>{
  for(const [preset,room,expected] of [['ultra-low',0,.5],['low',1,.5],['low',0,.58],['medium',1,.68]]) {
    const state=createResolution(true)
    state.enterRoom(room,preset)
    for(let i=0;i<100;i++) state.sample(.09,preset,true)
    assert.equal(state.quality,expected)
  }
  const state=createResolution(true)
  state.enterRoom(1,'low')
  for(let i=0;i<100;i++) state.sample(.09,'low',true,3)
  assert.equal(state.quality,.58)
})

test('mobile Safe idles at 20 Hz but responds to a new gesture immediately',()=>{
  const state=createFrameClock(true)
  let idle=0
  state.step(0,false,false,false,20)
  for(let t=1000/60;t<8000;t+=1000/60) {
    const step=state.step(t,false,false,false,20)
    if(t>=6000 && step!==null) idle++
  }
  assert.ok(idle>=38 && idle<=41)
  state.wake(8000)
  assert.notEqual(state.step(8000,false,false,true,20),null)
  assert.notEqual(state.step(8016.67,false,false,true,20),null)
})


test('mobile Low/Safe cap confirmed high-refresh active callbacks without dropping ordinary phone frames',()=>{
  for(const hz of [30,60,75,90,120,144,240]){
    const s=createFrameClock(true)
    let count=0
    for(let i=0;i<3*hz;i++){
      const frame=s.step(i*1000/hz,false,false,true,20,true)
      if(i>=2*hz && frame!==null) count++
    }
    assert.equal(count,Math.min(hz,60), 'display '+hz)
  }
  const s=createFrameClock(true)
  let now=0
  for(let i=0;i<240;i++){
    assert.notEqual(s.step(now,false,false,true,20,true),null)
    now+=i%2?17.8:15.5
  }
})

test('a capped phone wakes from idle immediately and restores the uncapped High path',()=>{
  const s=createFrameClock(true)
  for(let i=0;i<8*120;i++)s.step(i*1000/120,false,false,i===0,20,true)
  assert.equal(s.idle,true)
  s.wake(8001)
  assert.notEqual(s.step(8002,false,false,true,20,true),null)
  assert.equal(s.step(8010,false,false,true,20,true),null)
  assert.notEqual(s.step(8011,false,false,true,20,false),null)
  assert.notEqual(s.step(8019,false,false,true,20,false),null)
  s.reset()
  assert.equal(s.step(9000,false,false,true,20,true),0)
  assert.notEqual(s.step(9008,false,false,true,20,true),null)
})

test('a display switching to ordinary refresh clears the high-refresh ceiling',()=>{
  const s=createFrameClock(true)
  for(let i=0;i<120;i++)s.step(i*1000/120,false,false,true,20,true)
  let t=1000
  for(let i=0;i<16;i++,t+=16.6667)s.step(t,false,false,true,20,true)
  for(let i=0;i<20;i++){
    assert.notEqual(s.step(t,false,false,true,20,true),null)
    t+=i%2?17.8:15.5
  }
})

test('seated desk and walking keep independent learned pixel scales without changing the first visit',()=>{
  const s=createResolution(true,2)
  assert.equal(s.enterRoom(2,'low'),false)
  assert.equal(s.quality,1)
  play(s,18,10)
  const desk=s.quality
  assert.ok(desk<1)
  assert.equal(s.enterRoom(0,'low'),false)
  assert.equal(s.quality,desk)
  play(s,60,6)
  const walking=s.quality
  assert.ok(walking>desk)
  assert.equal(s.enterRoom(2,'low'),true)
  assert.equal(s.quality,desk)
  assert.equal(s.enterRoom(0,'low'),true)
  assert.equal(s.quality,walking)
  s.enterRoom(2,'low')
  s.enterRoom(1,'low')
  play(s,18,10)
  const garage=s.quality
  s.enterRoom(2,'low')
  assert.equal(s.quality,desk)
  s.enterRoom(1,'low')
  assert.equal(s.quality,garage)
  s.restart()
  s.enterRoom(2,'low')
  assert.equal(s.quality,1)
})

test('a direct B1 launch uses the full original apartment ceiling on first return',()=>{
  const s=createResolution(true)
  s.enterRoom(1,'low')
  assert.equal(s.quality,.82)
  s.enterRoom(2,'low')
  assert.equal(s.quality,1)
  s.enterRoom(0,'low')
  assert.equal(s.quality,1)
})
