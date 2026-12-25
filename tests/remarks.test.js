import assert from 'node:assert/strict'
import test from 'node:test'
import { statSync } from 'node:fs'
import { restSpots } from '../src/navigation.js'
import { createPicker, createRemarks, remarks } from '../src/remarks.js'

test('each spot has a separate set of spoken lines with timed captions', () => {
  assert.deepEqual(Object.keys(remarks).sort(), ['desk', ...Object.keys(restSpots)].sort())
  const names = new Set()
  for (const lines of Object.values(remarks)) {
    assert.ok(lines.length >= 3)
    for (const [file, duration, ...cues] of lines) {
      assert.ok(!names.has(file))
      names.add(file)
      const bytes = statSync(new URL('../public/audio/remarks/' + file + '.mp3', import.meta.url)).size
      assert.ok(Math.abs(bytes / 8000 - duration) < 0.2, file + ' 64 kbps clip length')
      assert.equal(cues[0][0], 0)
      for (const [i, [at, words]] of cues.entries()) {
        assert.ok(words.trim() && at < duration && (!i || cues[i - 1][0] < at))
      }
    }
  }
})

test('visiting other spots preserves the shuffle and never repeats across cycles', () => {
  for (const draw of [0, 0.52, 0.999]) {
    const pick = createPicker(() => draw)
    for (const [spot, lines] of Object.entries(remarks)) {
      const other = spot === 'desk' ? 'bed' : 'desk'
      let last
      for (let i = 0; i < 4; i++) {
        const seen = new Set()
        for (let j = 0; j < lines.length; j++) {
          const line = pick(spot)
          assert.ok(lines.includes(line) && last !== line && !seen.has(line))
          seen.add(line)
          last = line
          pick(other)
        }
      }
    }
  }
})

test('a second seat waits for actual playback to finish even after the caption clock runs out', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const caption = { hidden: true }, voices = []
  const say = (file, started) => new Promise(end => voices.push({ file, started, end }))
  const speak = createRemarks(caption, { say })
  const first = speak('couch')
  const next = speak('desk')
  await Promise.resolve()
  assert.equal(voices.length, 1)
  assert.ok(!caption.hidden)
  const tick = async () => {
    for (let i = 0; i < 4; i++) {
      t.mock.timers.tick(10000)
      await Promise.resolve()
    }
  }
  await tick()
  voices[0].started()
  await tick()
  assert.equal(voices.length, 1)
  voices[0].end()
  await first
  assert.equal(voices.length, 2)
  assert.ok(remarks.desk.some(([file]) => file === voices[1].file))
  voices[1].started()
  voices[1].end()
  await tick()
  await next
  assert.ok(caption.hidden)
})

test('leaving the desk clears muted cues immediately and drops queued remarks', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const caption = { hidden: true }
  let starts = 0
  const speak = createRemarks(caption, { say() { starts++ }, stopRemark() {} })
  const first = speak('desk'), queued = speak('desk')
  await Promise.resolve()
  await Promise.resolve()
  assert.ok(caption.textContent)
  speak.cancel()
  assert.ok(caption.hidden)
  assert.equal(caption.textContent, '')
  await Promise.all([first, queued])
  t.mock.timers.tick(12000)
  assert.equal(starts, 1)
  assert.equal(caption.textContent, '')
})

test('a delayed desk voice cannot restart captions or clear a later visit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const caption = { hidden: true }, voices = []
  let stops = 0
  const speak = createRemarks(caption, {
    say(file, start) { return new Promise(end => voices.push({ start, end })) },
    stopRemark() { stops++ },
  })
  const old = speak('desk')
  await Promise.resolve()
  speak.cancel()
  assert.equal(stops, 1)
  const current = speak('desk')
  await Promise.resolve()
  const visible = caption.textContent
  assert.ok(visible)
  voices[0].start()
  voices[0].end()
  await old
  t.mock.timers.tick(15000)
  await Promise.resolve()
  assert.equal(caption.textContent, visible)
  assert.equal(caption.hidden, false)
  voices[1].start()
  speak.cancel()
  voices[1].end()
  await current
  t.mock.timers.tick(15000)
  assert.ok(caption.hidden)
  assert.equal(caption.textContent, '')
})
