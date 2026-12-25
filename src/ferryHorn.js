import { ferrySchedule } from './sky/ferrySchedule.js'

// Tie the horn to simulation time even when the window is outside the
// frustum. Consume missed events silently after a mute or a trip to B1.
export function departureSignal() {
  const half = ferrySchedule.period / 2
  let previous = -1
  return (time, enabled) => {
    const elapsed = time - (ferrySchedule.dwell - 1.8)
    const departure = Math.floor(elapsed / half)
    const due = departure > previous && elapsed - departure * half < .45
    previous = departure
    return due && enabled ? (departure % 2 ? .21 : 1) : 0
  }
}

// One short marine air blast with a pressure transient, two slightly
// detuned reeds and a soft decay. The existing window filter and stereo
// field carry it indoors. No audio file or continuous audio node.
export function ferryHorn(context, windows, volume) {
  if (!context.createPeriodicWave || context.state !== 'running') return
  const t = context.currentTime
  const voice = context.createGain(), gain = voice.gain
  voice.connect(windows)
  gain.setValueAtTime(0,t)
  gain.linearRampToValueAtTime(volume,t+.085)
  gain.linearRampToValueAtTime(volume*.83,t+1.24)
  gain.exponentialRampToValueAtTime(.00001,t+1.95)
  const wave = context.createPeriodicWave(new Float32Array(9),
    Float32Array.of(0,.73,1,.57,.22,.14,.18,.055,.03))
  for (const hz of [152,153.6]) {
    const reed = context.createOscillator()
    reed.setPeriodicWave(wave)
    reed.frequency.setValueAtTime(hz*.948,t)
    reed.frequency.exponentialRampToValueAtTime(hz,t+.13)
    reed.frequency.linearRampToValueAtTime(hz*.992,t+1.24)
    reed.frequency.linearRampToValueAtTime(hz*.97,t+1.62)
    reed.connect(voice)
    reed.start(t)
    reed.stop(t+2)
  }
  return () => voice.disconnect()
}
