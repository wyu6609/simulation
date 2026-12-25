import { departureSignal, ferryHorn } from './ferryHorn.js'
import { footfall, windowAcoustics } from './audioAcoustics.js'

const ambience = ['city', 'wind', 'rain']
const steps = ['step0', 'step1', 'step2', 'step3']
const url = (name) => './audio/' + name + (steps.includes(name) ? '.wav' : '.mp3')
const remarkVolume = 0.48
const stepVolume = 0.22
const meowVolume = 0.27

// The windows face the river at z = 0. Weather fades toward the back rooms.
export function outdoorLevels({ windSpeed, rain, snow, fog, night }, z) {
  const proximity = 1 - 0.58 * Math.min(1, Math.max(0, (z - 1) / 5))
  return {
    city: 0.055 * proximity * (1 - 0.45 * night) * (1 - 0.68 * snow - 0.3 * fog),
    wind: 0.075 * proximity * Math.min(1, windSpeed / 12),
    rain: 0.115 * proximity * Math.sqrt(rain),
  }
}

async function readClip(name, signal) {
  try {
    const response = await fetch(url(name), { signal })
    if (response.ok) return await response.arrayBuffer()
  } catch {
    // Offline assets and cancelled remarks leave the other clips available.
  }
}

function webAudio(context, preloaded) {
  const buffers = {}
  const layers = {}
  // All three outdoor loops are mono. Share one filter and panner while
  // leaving UI, voices and footfalls independent of window acoustics.
  const pan = context.createStereoPanner?.()
  pan?.connect(context.destination)
  function filter(type, frequency, gain, output = context.destination) {
    const node = context.createBiquadFilter?.()
    if (!node) return output
    node.type = type
    node.frequency.value = frequency
    node.gain.value = gain
    if (type === 'lowpass') node.Q.value = -3
    node.connect(output)
    return node
  }
  const windows = filter('lowpass', 9600, 0, pan)
  const floors = {
    concrete: context.destination,
    wood: filter('peaking', 220, 1.6),
    tile: filter('highshelf', 650, 4.5),
    rug: filter('lowpass', 450, 0),
  }
  let levels, lastField, stopHorn
  function play(name, gain, output = context.destination, rate = 1) {
    if (!buffers[name]) return
    const voice = context.createBufferSource()
    voice.buffer = buffers[name]
    voice.loop = ambience.includes(name)
    voice.playbackRate.value = rate
    const volume = context.createGain()
    volume.gain.value = gain
    voice.connect(volume).connect(output)
    voice.start()
    return { voice, gain: volume.gain }
  }
  async function load(name, signal) {
    try {
      const data = (await preloaded?.[name]) ?? (await readClip(name, signal))
      if (!data) return
      buffers[name] = await context.decodeAudioData(data)
      if (ambience.includes(name)) {
        const gain = layers[name] = play(name, 0, windows).gain
        if (levels) gain.setTargetAtTime(levels[name], context.currentTime, 0.12)
      }
    } catch {
      // Keep the other sounds available if a file is offline or unsupported.
    }
  }
  const clickReady = load('click')
  for (const name of [...steps, ...ambience]) load(name)
  return {
    context,
    horn(volume) {
      stopHorn?.()
      stopHorn = ferryHorn(context, windows, volume)
    },
    hush() {
      stopHorn?.()
      stopHorn = null
    },
    async say(name, signal, started, volume = remarkVolume) {
      if (!buffers[name]) await load(name, signal)
      // A mute or tab change may have happened during the decode.
      if (signal.aborted || context.state !== 'running') return
      const clip = play(name, volume)
      if (!clip) return
      started()
      await new Promise(resolve => {
        clip.voice.onended = resolve
        signal.addEventListener('abort', () => clip.voice.stop(), { once: true })
      })
    },
    async click() {
      await clickReady
      if (context.state === 'running') play('click', 0.31)
    },
    step(name, { surface, level, rate }) {
      // If a foot lands during loading, use another ready step on that
      // same contact. Never queue late taps after the player has stopped.
      if (context.state !== 'running') return
      const clip = buffers[name] ? name : steps.find(key => buffers[key])
      if (clip) play(clip, stepVolume * level, floors[surface], rate)
    },
    mix(next, field) {
      const now = context.currentTime
      if (pan && lastField?.pan !== field.pan) pan.pan.setTargetAtTime(field.pan, now, 0.075)
      if (lastField?.cutoff !== field.cutoff) windows.frequency?.setTargetAtTime(field.cutoff, now, 0.14)
      lastField = field
      for (const name of ambience) {
        // Restore the original centre level after equal-power mono panning.
        if (pan) next[name] *= Math.SQRT2
        if (layers[name] && levels?.[name] !== next[name]) layers[name].setTargetAtTime(next[name], now, 0.22)
      }
      levels = next
    },
    resume(initial = false) {
      // A just-issued suspend can still report "running". Queue the
      // first resume in the input handler, even in that short interval.
      if (initial || context.state !== 'running') context.resume().catch(() => {})
    },
    pause: () => context.suspend().catch(() => {}),
  }
}

// Some embedded browsers support media playback without Web Audio.
function mediaAudio() {
  const clips = {}
  for (const name of ['click', ...steps, ...ambience]) {
    const clip = new Audio(url(name))
    clip.loop = ambience.includes(name)
    clip.volume = clip.loop ? 0 : name === 'click' ? 0.31 : stepVolume
    clips[name] = clip
  }
  function play(name) {
    const clip = clips[name]
    if (!clip.loop) clip.currentTime = 0
    clip.play().catch(() => {})
  }
  return {
    async say(name, signal, started, volume = remarkVolume) {
      const clip = new Audio(url(name))
      clip.volume = volume
      const done = new Promise(resolve => {
        clip.onended = clip.onerror = resolve
        signal.addEventListener('abort', () => {
          clip.pause()
          resolve()
        }, { once: true })
      })
      await clip.play()
      started()
      await done
    },
    click: () => play('click'),
    step(name, { level }) {
      clips[name].volume = stepVolume * level
      play(name)
    },
    mix(levels) {
      for (const name of ambience) clips[name].volume += (levels[name] - clips[name].volume) * 0.4
    },
    resume() {
      for (const name of ambience) if (clips[name].paused) play(name)
    },
    pause: () => Object.values(clips).forEach((clip) => clip.pause()),
  }
}

// At full speed the short planted steps are 242 ms apart, about the
// length of each recording. Accent the stride (~484 ms) instead. Slow
// thumbstick contacts can still sound individually. Time only suppresses
// closely spaced impacts, never schedules one or advances the walker.
export function createFootsteps() {
  let lastContact = 0, nextImpact = 0, clip = 0
  return (stepsTaken, time, enabled) => {
    const contact = Math.floor(stepsTaken)
    const landed = contact > lastContact
    lastContact = contact
    if (!enabled || !landed || time < nextImpact) return
    nextImpact = time + 0.39
    return steps[clip++ % steps.length]
  }
}

export function createSound() {
  const toggle = document.getElementById('sound')
  const key = 'simulation:sound'
  try {
    toggle.checked = localStorage.getItem(key) !== 'off'
  } catch {
    // In private browsing the switch still works for this visit.
  }

  const Context = window.AudioContext || window.webkitAudioContext
  // Only the four small footfalls are fetched before the first input.
  const preloaded = Context && toggle.checked
    ? Object.fromEntries(steps.map(name => [name, readClip(name)]))
    : null
  const footsteps = createFootsteps()
  const departure = departureSignal()
  const quiet = { city:0, rain:0, wind:0 }, enclosed = { pan:0, cutoff:9600 }
  let context, mixer, remark, catVoice, nextMix = 0
  let listener = {}
  function setListener(camera, pocket, bedroomPocket) {
    listener = { camera, pocket, bedroomPocket }
  }
  let disposed = false
  const audible = () => toggle.checked && !document.hidden && !disposed

  // Opening the device can synchronously block the first movement key.
  // Reserve a silent context while the apartment's assets are in flight.
  // No mixer, decoding or audio output until input. Browsers that require
  // a gesture for construction can still open it directly in start().
  function prepare() {
    if (context || !audible()) return
    try {
      context = new Context()
      if (context.state === 'running') context.suspend().catch(() => {})
    } catch {
      // Retry inside the next gesture.
    }
  }
  if (Context && audible()) {
    if (window.requestIdleCallback) window.requestIdleCallback(prepare, { timeout: 250 })
    else window.setTimeout(prepare, 0)
  }
  window.addEventListener('pagehide', event => {
    if (event.persisted) return
    disposed = true
    context?.close().catch(() => {})
  })
  function start() {
    if (!audible()) return
    if (mixer) return mixer.resume()
    try {
      if (Context) {
        context ??= new Context()
        mixer = webAudio(context, preloaded)
      } else {
        mixer = mediaAudio()
      }
    } catch {
      return
    }
    mixer.resume(true)
  }
  function sync() {
    if (audible()) start()
    else {
      remark?.abort()
      catVoice?.abort()
      mixer?.hush?.()
      mixer?.pause()
    }
  }
  // A held cat can answer independently of a seated remark. Cancel a
  // pending fetch on release so a slow network can't meow from the floor.
  function meow(cat) {
    if (!cat) return catVoice?.abort()
    if (!audible() || catVoice) return
    start()
    if (!mixer) return
    catVoice = new AbortController()
    mixer.say('meow', catVoice.signal, () => cat.meow(), meowVolume)
      .catch(() => {}).finally(() => { catVoice = null })
  }
  async function say(file, started) {
    if (!audible()) return
    start()
    const voice = new AbortController()
    remark = voice
    try {
      await mixer?.say('remarks/' + file, voice.signal, started)
    } catch {
      // Captions still run when the browser blocks audio.
    } finally {
      if (remark === voice) remark = null
    }
  }
  function click() {
    if (!audible()) return
    start()
    mixer?.click()
  }
  // Touch-only browsers can synthesize mouse movement during layout. Wait
  // for a gesture there, but keep hover on hybrids with a mouse or trackpad.
  const frame = document.getElementById('desktopSite')
  if (window.matchMedia('(any-hover: hover)').matches) {
    const once = { capture: true, passive: true, once: true }
    // Ignore the stationary cursor at the origin when the canvas mounts.
    // Real mouse entry elsewhere can also have zero movement deltas.
    function onMove(event) {
      if (event.clientX === 0 && event.clientY === 0 && !event.movementX && !event.movementY) return
      document.removeEventListener('pointermove', onMove, true)
      start()
    }
    document.addEventListener('pointermove', onMove, { capture: true, passive: true })
    document.addEventListener('wheel', start, once)
    frame.addEventListener('pointerover', start, once)
  }
  // Input inside the cross-origin monitor doesn't bubble. A click or tap
  // moves focus into it even when no hover event reached its frame element.
  window.addEventListener('blur', () => {
    if (document.activeElement === frame && document.hasFocus()) start()
  })
  for (const event of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
    document.addEventListener(event, start, true)
  }
  document.addEventListener('click', (event) => {
    if (event.target !== toggle && event.target.closest('button:enabled, a[href], input[type=checkbox]')) click()
    else if (event.target !== toggle) start()
  }, true)
  toggle.addEventListener('change', () => {
    sync()
    if (toggle.checked) click()
    try {
      localStorage.setItem(key, toggle.checked ? 'on' : 'off')
    } catch {
      // No persistent storage.
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (mixer) sync()
  })

  function update({ walking, gait, transition, player, garage }, outside, time, sceneTime) {
    const enabled = mixer && audible()
    const step = footsteps(gait.steps, time, enabled && walking && !transition)
    if (!enabled) return
    if (step) mixer.step(step, footfall(player, gait.pace, Math.random(), garage))
    if (time < nextMix) return
    nextMix = time + 0.1
    // B1 has no windows. Fade the outdoor layers without evaluating
    // apartment doors and weather acoustics at basement coordinates.
    const horn = departure(sceneTime,!garage)
    if (garage) {
      mixer.hush?.()
      return mixer.mix(quiet,enclosed)
    }
    const { camera, pocket, bedroomPocket } = listener
    const ear = camera?.position ?? player
    const field = windowAcoustics(ear, camera?.rotation.y ?? player.yaw, pocket, bedroomPocket)
    const levels = outdoorLevels(outside, ear.z)
    if (horn) mixer.horn?.(.055 * horn * field.level / (1 + .19 * Math.max(0,ear.z-1)))
    for (const name of ambience) levels[name] *= field.level
    mixer.mix(levels, field)
  }
  return {
    click, say, meow, update, setListener,
    stopRemark() { remark?.abort() },
    // B1 shares the input-unlocked context and follows the same mute and
    // document visibility settings as footsteps and apartment ambience.
    get audioContext() {
      return audible() && mixer?.context?.state === 'running' ? mixer.context : null
    },
  }
}
