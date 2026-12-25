// Change the WebGL drawing buffer only. The camera, HUD and the desktop
// browser on the monitor always use the full CSS viewport.
export function bufferSize(width, height, dpr, touch, quality) {
  const budget = touch ? 850_000 : 1_670_000
  const scale = quality * Math.min(dpr, Math.sqrt(budget / (width * height)), touch ? 1.45 : 1)
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}

// The reader leaves the desktop margins visible. When it covers the entire
// apartment on phones, only weather, clocks and ambience need a tick.
export function createFrameClock() {
  let last, previousInterval
  function reset() {
    last = undefined
  }
  function step(now, zoomed, covered = false) {
    const interval = covered ? 1000 : zoomed ? 1000 / 15 : 0
    // The first frame after a resize, resume or mode change is immediate.
    // Never charge time spent reading to the next walking frame.
    if (last === undefined || previousInterval !== interval) {
      previousInterval = interval
      last = now
      return 0
    }
    const elapsed = Math.max(0, now - last)
    // Allow for browser timestamp rounding at 60/120 Hz. Use the actual
    // draw time as the next anchor so long stalls never queue extra frames.
    if (elapsed < interval - 0.5) return null
    last = now
    return elapsed * 0.001
  }
  return { step, reset }
}

// Use sustained frame times, not a single expensive frame (e.g. first
// mirror visit). Ignore the period immediately following a resize or resume.
export function createResolution(touch) {
  let percent = 100
  let warmup, frames, elapsed, fast
  function reset() {
    warmup = 0.45
    frames = elapsed = fast = 0
  }
  reset()
  function sample(dt) {
    if (dt <= 0) return false
    if (warmup > 0) {
      warmup -= dt
      return false
    }
    frames++
    elapsed += Math.min(dt, 0.12)
    if (elapsed < 1.5 || frames < 16) return false
    const fps = frames / elapsed
    frames = elapsed = 0
    // Require more headroom to raise the resolution than to maintain it.
    // Leave 30 Hz devices at full resolution when they're keeping pace.
    fast = fps > 51 ? fast + 1 : 0
    let next = percent
    if (fps < (touch ? 28 : 25)) {
      next = Math.max(touch ? 68 : 82, percent - (touch ? 16 : 9))
    } else if (fast >= 2) {
      next = Math.min(100, percent + (touch ? 8 : 9))
    }
    if (next === percent) return false
    percent = next
    reset()
    return true
  }
  return { reset, sample, get quality() { return percent / 100 } }
}
