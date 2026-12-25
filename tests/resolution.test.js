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
