import test from 'node:test'
import assert from 'node:assert/strict'
import { bufferSize, createResolution } from '../src/resolution.js'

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
