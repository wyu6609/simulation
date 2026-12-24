import test from 'node:test'
import assert from 'node:assert/strict'
import { createWeather } from '../src/weather.js'

const minute = 60_000
const flush = () => new Promise((resolve) => setImmediate(resolve))
const time = (s) => Date.parse('2026-06-' + s + ':00Z')
const seconds = (s) => time(s) / 1000

function setup(t) {
  const env = {
    now: time('21T17:00'),
    requests: [],
    current: {
      weather_code: 61,
      cloud_cover: 87,
      wind_speed_10m: 4.5,
      wind_direction_10m: 180,
      temperature_2m: 74.6,
      precipitation: 0.1,
    },
    daily: {
      sunrise: [seconds('21T09:30'), seconds('22T09:31')],
      sunset: [seconds('22T00:30'), seconds('23T00:31')],
    },
  }
  t.mock.method(Date, 'now', () => env.now)
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    env.requests.push({ url: new URL(url), ...options })
    if (env.error) throw env.error
    return { ok: true, json: async () => ({ current: { ...env.current }, daily: env.daily }) }
  })
  const storage = new Map()
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) }
  for (const [key, value] of Object.entries({ localStorage, document: { hidden: false } })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    })
  }
  return env
}

test('Newport weather loads without blocking, uses the cache and refreshes only while visible', async (t) => {
  const env = setup(t)
  const get = createWeather()
  assert.equal(get().source, 'offline')
  assert.equal(get().temperature, null)
  await flush()
  const live = get()
  assert.equal(live.source, 'live')
  assert.equal(live.label, 'Light rain')
  assert.equal(live.temperature, 75)
  assert.equal(live.wind, -4.5)
  assert.equal(live.windSpeed, 4.5)
  assert.equal(live.clouds, 0.87)
  assert.ok(live.rain > 0 && !live.snow)
  assert.equal(live.day, 1)
  assert.equal(get(), live)
  const { url, signal } = env.requests[0]
  assert.equal(url.searchParams.get('latitude'), '40.728')
  assert.equal(url.searchParams.get('timezone'), 'America/New_York')
  assert.equal(url.searchParams.get('timeformat'), 'unixtime')
  assert.ok(signal instanceof AbortSignal)
  assert.equal(createWeather()().source, 'cached')
  document.hidden = true
  env.now += 15 * minute
  get()
  assert.equal(env.requests.length, 1)
  document.hidden = false
  env.error = new Error('offline')
  get()
  await flush()
  assert.equal(env.requests.length, 2)
  assert.equal(get().source, 'cached')
  env.now += 180 * minute
  assert.equal(get().source, 'offline')
  await flush()
})

test('WMO fog, snow and thunderstorms have distinct bounded effects', async (t) => {
  const env = setup(t)
  const get = createWeather()
  env.current.wind_direction_10m = 0
  for (const [code, effect] of [
    [45, 'fog'],
    [71, 'snow'],
    [86, 'snow'],
    [95, 'rain'],
    [97, 'rain'],
    [99, 'rain'],
  ]) {
    env.now += 15 * minute
    Object.assign(env.current, { weather_code: code, precipitation: code === 99 ? 25 : 0 })
    get()
    await flush()
    const data = get()
    assert.equal(data.wind, 4.5)
    assert.equal(data.source, 'live')
    for (const key of ['rain', 'snow', 'fog']) {
      assert.ok(key === effect ? data[key] > 0 && data[key] <= 1 : data[key] === 0)
    }
  }
})

test('solar weights follow forecast events across UTC midnight and the next morning', async (t) => {
  const env = setup(t)
  const get = createWeather()
  env.now = time('21T09:30')
  get()
  await flush()
  assert.equal(get().dusk, 1)
  for (const [stamp, peak] of [
    ['21T17:00', 'day'],
    ['22T00:30', 'dusk'],
    ['22T03:00', 'night'],
    ['22T09:31', 'dusk'],
  ]) {
    env.now = time(stamp)
    get()
    await flush()
    assert.equal(get()[peak], 1)
  }
  env.now += 30 * minute
  const { day, dusk, night } = get()
  assert.ok(day > 0 && day < 1)
  assert.equal(day + dusk + night, 1)
  await flush()
})

test('invalid forecasts still yield seasonal Jersey City daylight with no temperature', async (t) => {
  const env = setup(t)
  const get = createWeather()
  env.current.temperature_2m = null
  env.now = time('21T11:00')
  get()
  await flush()
  assert.equal(get().day, 1)
  assert.equal(get().temperature, null)
  env.now = Date.parse('2026-12-21T11:00:00Z')
  assert.equal(get().night, 1)
  await flush()
  assert.equal(get().source, 'offline')
})
