// View from Newport, Jersey City. The visitor's location and time zone are irrelevant.
const latitude = 40.728
const longitude = -74.033
const url =
  `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
  '&current=weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,temperature_2m,precipitation' +
  '&daily=sunrise,sunset&timezone=America%2FNew_York&timeformat=unixtime' +
  '&temperature_unit=fahrenheit&wind_speed_unit=ms&forecast_days=2'
const minute = 60_000
const dayMs = 1440 * minute
const refresh = 15 * minute
const cacheKey = 'simulation:newport-weather:v1'
const rad = Math.PI / 180
const clamp = (n) => Math.max(0, Math.min(1, n))

// NOAA solar equations evaluated at noon, only needed without a matching forecast.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
function solarTimes(date) {
  const year = new Date(date).getUTCFullYear()
  const jan = Date.UTC(year, 0, 1)
  const g = (2 * Math.PI * (date - jan)) / (Date.UTC(year + 1, 0, 1) - jan)
  const { cos, sin, acos } = Math
  const equation =
    229.18 * (0.000075 + 0.001868 * cos(g) - 0.032077 * sin(g) - 0.014615 * cos(2 * g) - 0.040849 * sin(2 * g))
  const declination =
    0.006918 -
    0.399912 * cos(g) +
    0.070257 * sin(g) -
    0.006758 * cos(2 * g) +
    0.000907 * sin(2 * g) -
    0.002697 * cos(3 * g) +
    0.00148 * sin(3 * g)
  const lat = latitude * rad
  const angle = acos((cos(90.833 * rad) - sin(lat) * sin(declination)) / (cos(lat) * cos(declination)))
  const noon = date + (720 - 4 * longitude - equation) * minute
  const half = (4 * angle * minute) / rad
  return [noon - half, noon + half]
}

function sunlight(now, daily) {
  // Use the date at local solar noon. A summer sunset can fall after 00:00 UTC.
  const date = Math.floor((now + longitude * 4 * minute) / dayMs) * dayMs
  const index = daily?.sunrise?.findIndex?.((s) => s * 1000 >= date && s * 1000 < date + dayMs)
  const sunrise = daily?.sunrise?.[index] * 1000
  const sunset = daily?.sunset?.[index] * 1000
  const [rise, set] = sunrise < sunset && sunset - sunrise < dayMs ? [sunrise, sunset] : solarTimes(date)
  const distance = Math.min(now - rise, set - now)
  const t = clamp(Math.abs(distance) / ((distance < 0 ? 45 : 75) * minute))
  const weight = t * t * (3 - 2 * t)
  return { day: distance > 0 ? weight : 0, dusk: 1 - weight, night: distance < 0 ? weight : 0 }
}

// Open-Meteo WMO codes. The intensity floor keeps showers visible even when
// the previous 15 minutes of accumulated precipitation round down to zero.
const codes = {
  0: ['Clear'],
  1: ['Mainly clear'],
  2: ['Partly cloudy'],
  3: ['Overcast'],
  45: ['Fog'],
  48: ['Freezing fog'],
  51: ['Light drizzle', 0.12],
  53: ['Drizzle', 0.22],
  55: ['Heavy drizzle', 0.33],
  56: ['Freezing drizzle', 0.2],
  57: ['Freezing drizzle', 0.35],
  61: ['Light rain', 0.32],
  63: ['Rain', 0.6],
  65: ['Heavy rain', 1],
  66: ['Freezing rain', 0.4],
  67: ['Heavy freezing rain', 0.9],
  71: ['Light snow', 0.3],
  73: ['Snow', 0.6],
  75: ['Heavy snow', 1],
  77: ['Snow grains', 0.25],
  80: ['Light showers', 0.3],
  81: ['Showers', 0.6],
  82: ['Heavy showers', 1],
  85: ['Snow showers', 0.4],
  86: ['Heavy snow showers', 1],
  95: ['Thunderstorm', 0.8],
  96: ['Storm with hail', 0.9],
  97: ['Heavy thunderstorm', 1],
  99: ['Storm with hail', 1],
}

function conditions(current) {
  const code = current?.weather_code
  if (!Number.isInteger(code) || !codes[code] || !Number.isFinite(current.temperature_2m)) return null
  const [label, floor = 0] = codes[code]
  const snowy = (code >= 71 && code <= 77) || code === 85 || code === 86
  const amount = Number.isFinite(current.precipitation) ? current.precipitation : 0
  const intensity = floor && clamp(Math.max(floor, amount / 2))
  // Facing east, wind from the north moves to the right.
  const wind = current.wind_speed_10m * Math.cos(current.wind_direction_10m * rad)
  return {
    label,
    temperature: Math.round(current.temperature_2m),
    wind: Number.isFinite(wind) ? wind : 0,
    windSpeed: Number.isFinite(current.wind_speed_10m) ? Math.max(0, current.wind_speed_10m) : 0,
    clouds: Number.isFinite(current.cloud_cover) ? clamp(current.cloud_cover / 100) : Number(code > 2),
    fog: code === 45 || code === 48 ? 1 : 0,
    rain: snowy ? 0 : intensity,
    snow: snowy ? intensity : 0,
  }
}

const offline = { label: 'Offline', temperature: null, clouds: 0.2, fog: 0, rain: 0, snow: 0, wind: 0, windSpeed: 0 }

export function createWeather() {
  let report,
    weather,
    reading,
    second,
    live = false
  try {
    report = JSON.parse(localStorage.getItem(cacheKey))
    weather = conditions(report?.current)
  } catch {
    // Storage may be unavailable in private browsing.
  }
  let due = weather && Number.isFinite(report.at) && report.at <= Date.now() ? report.at + refresh : 0

  async function update() {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 6000)
    try {
      const response = await fetch(url, { signal: controller.signal })
      if (!response.ok) return
      const { current, daily } = await response.json()
      const next = conditions(current)
      if (!next) return
      report = { current, daily, at: Date.now() }
      weather = next
      live = true
      second = undefined
      localStorage.setItem(cacheKey, JSON.stringify(report))
    } catch {
      // Retain the last good reading on a timeout, offline request or failed cache write.
    } finally {
      clearTimeout(timeout)
    }
  }

  // The animation loop pauses in background tabs. No repeating timer is needed.
  return function getWeather() {
    const now = Date.now()
    if (now >= due && !globalThis.document?.hidden) {
      due = now + refresh
      live = false
      second = undefined
      update()
    }
    const tick = Math.floor(now / 1000)
    if (tick !== second) {
      second = tick
      const age = now - report?.at
      const valid = weather && age >= 0 && age < 180 * minute
      reading = {
        ...sunlight(now, report?.daily),
        ...(valid ? weather : offline),
        source: valid ? (live ? 'live' : 'cached') : 'offline',
      }
    }
    return reading
  }
}
