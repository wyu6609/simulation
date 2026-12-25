import { parkedPhases } from './pearl.js'

// Same source levels and 220 ms starter-to-idle overlap as Pearl Garage.
// Decode only on the first audible visit to B1. Never start from a promise
// callback, which could fire after the user has already returned upstairs.
export function hybridAudio(sound) {
  const clips = {}
  const sources = new Map()
  let context, current, loading = false, loaded = false

  async function load(name) {
    try {
      const response = await fetch('./audio/pearl/'+name+'.mp3')
      if (response.ok) clips[name] = await context.decodeAudioData(await response.arrayBuffer())
    } catch {
      // A missing or unsupported clip leaves the other cues available.
    }
  }

  function play(name, at, fade=0, release=0) {
    const buffer = clips[name]
    if (!buffer) return
    const source = context.createBufferSource()
    const level = context.createGain()
    const volume = name==='ready' ? .14*.44 : .14
    source.buffer = buffer
    source.loop = name==='idle'
    level.gain.setValueAtTime(fade ? 0 : volume,at)
    if (fade) level.gain.linearRampToValueAtTime(volume,at+fade)
    if (release) {
      level.gain.setValueAtTime(volume,at+buffer.duration-release)
      level.gain.linearRampToValueAtTime(0,at+buffer.duration)
    }
    source.connect(level).connect(context.destination)
    sources.set(source,{gain:level.gain,at})
    source.onended = () => {
      sources.delete(source)
      source.disconnect()
      level.disconnect()
    }
    source.start(at)
  }

  function stop(fade=0) {
    current = null
    for (const [source,{gain,at}] of sources) {
      const now = context.currentTime
      if (fade && at<=now) {
        const value = gain.value
        gain.cancelScheduledValues(now)
        gain.setValueAtTime(value,now)
        gain.linearRampToValueAtTime(0,now+fade)
        source.stop(now+fade)
      } else {
        source.disconnect()
        source.stop()
        sources.delete(source)
      }
    }
  }

  function update(phase,time) {
    if (!sound.audioContext) {
      if (current) stop()
      return
    }
    if (!loading) {
      context = sound.audioContext
      loading = true
      Promise.all(['ready','start','idle','stop'].map(load)).then(()=>{loaded=true})
    }
    if (!loaded || phase===current) return
    const previous = current
    stop(phase.mode==='gas' ? .06 : .16)
    current = phase
    const now = context.currentTime
    if (phase === parkedPhases.ready && time<1.65) play('ready',now)
    if (phase.mode==='gas') {
      if (previous && clips.start) {
        const begin = now+.015
        play('start',begin,.075,.22)
        play('idle',begin+clips.start.duration-.22,.22)
      } else play('idle',now,.18)
    } else if (previous?.mode==='gas') play('stop',now,.08)
  }
  return { update, stop }
}
