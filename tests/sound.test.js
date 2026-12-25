import assert from 'node:assert/strict'
import test from 'node:test'
import { outdoorLevels } from '../src/sound.js'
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
