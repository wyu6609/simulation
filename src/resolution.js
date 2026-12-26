import { mobilePixels, desktopPixels } from './renderTiers.js'

export function bufferSize(width, height, dpr, touch, quality, preset = touch ? 'medium' : 'high') {
  const { budget, cap } = (touch ? mobilePixels : desktopPixels)[preset]
  const scale = Math.min(2, quality * Math.min(dpr, Math.sqrt(budget / (width * height)), cap))
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}

// The reader leaves the desktop margins visible. When it covers the entire
// apartment on phones, only weather, clocks and ambience need a tick.
export function createFrameClock(touch = false) {
  let last, readerInterval, activeUntil, next, idle, priorInterval
  let callback, rapid, ordinary, highRefresh
  function reset() {
    last = callback = undefined
    priorInterval = rapid = ordinary = 0
    highRefresh = idle = false
  }
  function wake(now) {
    activeUntil = now + 6000
  }
  function step(now, zoomed, covered = false, interacting = false, idleHz = touch ? 30 : 60, capActive = false) {
    // Observe raw display callbacks, not completed render intervals. Do not
    // impose a deadline on ordinary 30/60 Hz phones or slower callbacks.
    if (capActive) {
      const cadence = now - callback
      callback = now
      if (cadence > 0 && cadence < 14.5) {
        ordinary = 0
        if (rapid < 8 && ++rapid === 8) highRefresh = true
      } else {
        rapid = 0
        if (ordinary < 8 && ++ordinary === 8) highRefresh = false
      }
    } else {
      highRefresh = false
      rapid = ordinary = 0
      callback = undefined
    }
    const reading = covered ? 1000 : zoomed ? 1000 / 15 : 0
    // Reader transitions and tab resumes never contribute catch-up time.
    if (last === undefined || readerInterval !== reading) {
      wake(now)
      readerInterval = reading
      idle = false
      priorInterval = reading
      next = now + reading
      last = now
      return 0
    }
    if (interacting) wake(now)
    idle = !reading && now >= activeUntil
    const interval = reading || (idle ? 1000 / idleHz : capActive && highRefresh ? 1000 / 60 : 0)
    const changed = priorInterval !== interval
    if (interval && !changed && now < next - 0.5) return null
    priorInterval = interval
    const elapsed = Math.max(0, now - last)
    // Keep fractional deadlines for refresh rates like 90 and 144 Hz.
    // A long stall starts a new cycle instead of queuing missed frames.
    next = !interval || changed || now - next >= interval ? now + interval : next + interval
    last = now
    return elapsed * 0.001
  }
  reset()
  return { step, reset, wake, get idle() { return idle } }
}

// Use sustained frame times, not a single expensive frame (e.g. first
// mirror visit). Ignore the period immediately following a resize or resume.
export function createResolution(touch, initialRoom = 0) {
  let percent = 100, samples, busy, cool
  let room = touch ? initialRoom : 0
  const roomScales = [undefined, undefined, undefined]
  let warmup, frames, elapsed, fast, slow, critical, headroom, quiet
  function reset() {
    samples = busy = cool = 0
    warmup = 0.45
    frames = elapsed = fast = slow = critical = headroom = quiet = 0
  }
  reset()
  function sample(dt, preset = 'medium', interacting = false, gpuMs) {
    if (dt <= 0) return false
    if (warmup > 0) {
      warmup -= dt
      return false
    }
    // Count fresh asynchronous results only. Evenly fast frames with
    // infrequent CPU hiccups do not justify softening the whole image.
    if (touch && Number.isFinite(gpuMs) && gpuMs > 0) {
      samples++
      if (gpuMs > 16.7) busy++
      if (gpuMs < 9) cool++
    }
    frames++
    if (dt < .021) headroom++
    const interval = Math.min(dt, 0.12)
    elapsed += interval
    quiet = interacting ? 0 : quiet + interval
    // Protect struggling devices before the normal sampling window fills.
    // One shader compile, tab switch or isolated dropped frame cannot trip it.
    slow = dt > 0.045 ? slow + 1 : 0
    critical = dt > .075 ? critical + 1 : 0
    if (slow < 8 && (elapsed < 1.5 || frames < 16)) return false
    const fps = frames / elapsed
    // An iPhone in Low Power Mode may only deliver 30 Hz. Look for
    // evidence of faster frames before spending resolution on a 60 Hz
    // target. Idle and portfolio-reader frames never enter this sampler.
    const active60 = headroom >= 4 || fps > 34
    const gpuBound = samples >= 3 && busy*3 >= samples*2
    const cpuBound = samples >= 3 && cool*4 >= samples*3
    frames = elapsed = headroom = samples = busy = cool = 0
    fast = !gpuBound && fps > (touch ? 57 : 51) ? fast + 1 : 0
    let next = percent
    if (slow >= 8 || fps < (touch ? 28 : 25)) {
      const severe = touch && critical>=8 && !cpuBound &&
        (preset==='ultra-low' || (room===1 && preset==='low'))
      const floor = touch ? (severe ? 50 : preset === 'low' || preset === 'ultra-low' ? 58 : 68) : 82
      if (percent > floor) next = Math.max(floor, percent - (touch ? 16 : 9))
    } else if (touch && active60 && !cpuBound && fps < (gpuBound ? 57 : preset==='high' ? 46 : 53)) {
      const floor = preset==='high' ? 88 : preset==='medium' ? 82 : 76
      if (percent > floor) next = Math.max(floor,percent-9)
    } else if (fast >= 2 && quiet >= .35) {
      // Recover detail in a pause so resizing all targets never interrupts a drag.
      next = Math.min(100, percent + (touch ? 8 : 9))
    }
    if (next === percent) { slow = critical = 0; return false }
    percent = next
    reset()
    return true
  }
  // Retain separate walking, B1 and seated desk pixel budgets. A first
  // visit starts at the already proven scale; repeats restore local scale.
  function enterRoom(index,preset) {
    if (!touch || room===index) return false
    roomScales[room] = percent
    room = index
    // B1 is a much denser scene. Start its first visit below the upstairs
    // pixel ceiling on mobile-friendly presets rather than spending the
    // first several input frames learning an obviously expensive budget.
    const priorRoom = roomScales[0] ?? percent
    const entry = index===1 && (preset==='low' || preset==='ultra-low') ? Math.min(82,percent) :
      index===2 ? priorRoom : percent
    const next = roomScales[index] ?? entry
    const changed = next!==percent
    percent = next
    reset()
    return changed
  }
  return { reset, enterRoom, restart() {
    percent = 100
    roomScales.fill(undefined)
    reset()
  }, emergency() {
    // After repeated graphics loss preserve or lower the current buffer,
    // rather than immediately reallocating the largest Safe Mode target.
    percent = Math.min(percent,68)
    roomScales.fill(undefined)
    reset()
  }, sample, get quality() { return percent / 100 } }
}
