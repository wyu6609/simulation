// Device hints only seed Auto. Never request adapter identity, unmask driver
// strings or create a second graphics context for detection.
export function initialTier({ touch, dpr=1, cores, memory, maxTexture, renderer='', userAgent='' }) {
  let score = touch ? 2 : 3
  if (memory <= 4) score--
  if (cores <= 4) score--
  if (maxTexture <= 4096 || cores <= 2 || memory <= 2) score = 0
  else if (maxTexture <= 8192 && dpr >= 2.5) score--
  if (/Adreno(?: \(TM\))? [345]\d\d|Mali-(?:T\d+|G[35][12])\b|PowerVR GE8/i.test(renderer)) score = 0
  if (touch && /iPhone OS 1[56]_/.test(userAgent)) score = Math.min(score,1)
  if (/Android/i.test(userAgent) && memory <= 4 && maxTexture <= 8192) score = 0
  return Math.max(0,score)
}

// One fixed rolling window per session. Copy into preallocated scratch
// twice a second for nearest-rank p95. The hot path does no sorting or
// object creation. Idle, hidden, loading and reader time are excluded.
export function frameBudget() {
  const history = new Float32Array(90), sorted = new Float32Array(history.length)
  let cursor, count, sum, next, pressure, headroom, cooldown, recovery, warmup, quiet, severe
  let average = 0, p95 = 0, relief = 0
  function reset(delay = 0) {
    cursor = count = sum = next = pressure = headroom = quiet = severe = 0
    average = p95 = relief = 0
    warmup = .55
    cooldown = delay
    recovery = 0
  }
  reset()
  function sample(seconds, tier, ceiling, auto, scale, interacting = false, effects = null) {
    if (seconds <= 0 || !Number.isFinite(seconds)) return 0
    const dt = Math.min(.15,seconds)
    if (warmup > 0) {
      warmup -= dt
      return 0
    }
    quiet = interacting ? 0 : quiet + dt
    cooldown = Math.max(0,cooldown-dt)
    recovery = Math.max(0,recovery-dt)
    // React to consecutive dropped frames without waiting for a complete
    // p95 interval. A single compile or ordinary 30 Hz never trips this.
    severe = dt>.045 ? severe+1 : 0
    if ((auto || tier<=1) && severe>=8) relief = 4
    if (count === history.length) sum -= history[cursor]
    else count++
    history[cursor] = dt*1000
    sum += history[cursor]
    cursor = (cursor+1)%history.length
    next += dt
    if (next < .5 || count < 12) return 0
    const interval = next
    next = 0
    sorted.set(history)
    // Unfilled slots may still contain measurements from before reset.
    sorted.fill(Infinity,count)
    sorted.sort()
    average = sum/count
    p95 = sorted[Math.ceil(.95*count)-1]
    // Pinned mobile-friendly presets can reduce background work, never change tier.
    if ((!auto && tier > 1) || cooldown > 0) return 0
    // A steady OS-imposed 30 Hz cadence is not evidence of GPU overload.
    const capped = sorted[0] >= 30 && p95 <= 35.5
    const over = !capped && (average > 21 || p95 > 32)
    pressure = over ? pressure+interval : 0
    // First trim discretionary work, including at the lowest tier. Hold
    // through short recoveries so a borderline device won't flicker.
    if (pressure >= 1) relief = 4
    else if (!over) relief = Math.max(0,relief-interval)
    if (!auto) return 0
    const spare = average < 17.4 && p95 < 19 && scale >= .99
    headroom = spare && !recovery ? headroom+interval : 0
    if (pressure >= 2.5 && tier > 0) {
      reset(2)
      recovery = 22
      return -1
    }
    // Never rebuild the drawing buffer or link post shaders on an input
    // frame to spend spare capacity. Keep accumulating evidence during
    // movement, then prepare one program per quiet governor tick.
    if (quiet < .35 || tier >= ceiling) return 0
    if (tier === 2 && headroom >= 7 && effects && !effects.prepareHigh()) return 0
    if (headroom >= 12) {
      reset(4)
      return 1
    }
    return 0
  }
  return { sample, reset, get constrained(){ return relief > 0 }, get average(){ return average }, get p95(){ return p95 } }
}
