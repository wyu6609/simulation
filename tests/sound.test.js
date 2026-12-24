import assert from 'node:assert/strict'
import test from 'node:test'
import { outdoorLevels } from '../src/sound.js'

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
