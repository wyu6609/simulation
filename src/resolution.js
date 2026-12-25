// Change the WebGL drawing buffer only. The camera, HUD and the desktop
// browser on the monitor always use the full CSS viewport.
export function bufferSize(width, height, dpr, touch, quality) {
  const budget = touch ? 850_000 : 1_670_000
  const scale = quality * Math.min(dpr, Math.sqrt(budget / (width * height)), touch ? 1.45 : 1)
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}

// The reader leaves the desktop margins visible. When it covers the entire
// apartment on phones, only weather, clocks and ambience need a tick.
export function createFrameClock(touch = false) {
  const idleInterval = 1000 / (touch ? 30 : 60)
  let last, readerInterval, activeUntil, next, idle
  function reset() {
    last = undefined
    idle = false
  }
  function wake(now) {
    activeUntil = now + 6000
  }
  function step(now, zoomed, covered = false, interacting = false) {
    const reading = covered ? 1000 : zoomed ? 1000 / 15 : 0
    // Reader transitions and tab resumes never contribute catch-up time.
    if (last === undefined || readerInterval !== reading) {
      wake(now)
      readerInterval = reading
      idle = false
      next = now + reading
      last = now
      return 0
    }
    if (interacting) wake(now)
    const wasIdle = idle
    idle = !reading && now >= activeUntil
    const interval = reading || (idle ? idleInterval : 0)
    if (interval && now < next - 0.5) return null
    const elapsed = Math.max(0, now - last)
    // Keep fractional deadlines for refresh rates like 90 and 144 Hz.
    // A long stall starts a new cycle instead of queuing missed frames.
    next = !interval || idle !== wasIdle || now - next >= interval ? now + interval : next + interval
    last = now
    return elapsed * 0.001
  }
  reset()
  return { step, reset, wake, get idle() { return idle } }
}

// Use sustained frame times, not a single expensive frame (e.g. first
// mirror visit). Ignore the period immediately following a resize or resume.
export function createResolution(touch) {
  let percent = 100
  let warmup, frames, elapsed, fast, slow
  function reset() {
    warmup = 0.45
    frames = elapsed = fast = slow = 0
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
    // Protect struggling devices before the normal sampling window fills.
    // One shader compile, tab switch or isolated dropped frame cannot trip it.
    slow = dt > 0.045 ? slow + 1 : 0
    if (slow < 8 && (elapsed < 1.5 || frames < 16)) return false
    const fps = frames / elapsed
    frames = elapsed = 0
    // Require more headroom to raise the resolution than to maintain it.
    // Leave 30 Hz devices at full resolution when they're keeping pace.
    fast = fps > 51 ? fast + 1 : 0
    let next = percent
    if (slow >= 8 || fps < (touch ? 28 : 25)) {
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
