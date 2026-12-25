import { hybridAudio } from './hybridAudio.js'
import { createVapor, parkedPhases, runningLights } from './pearl.js'

// Use Pearl's parked power cycle. Advance only on visible B1 frames, with
// no timers, storage writes or gesture listeners living on upstairs.
export function parkedHybrid(scene,body,dashboard,floor,sound,reduced,random=Math.random) {
  const audio = hybridAudio(sound)
  const lamps = runningLights(body)
  const spill = floor.material.userData.pearlLamps
  const projector = body.children.find(o=>o.material?.name==='pearl-projector').material
  const vapor = createVapor(scene,body)
  let phase = parkedPhases.off, elapsed = 0, duration = 0, awake = 0, stopping = false

  function change(next) {
    stopping = phase.mode==='gas'
    phase = parkedPhases[next]
    elapsed = 0
    const [min,max] = phase.seconds
    duration = min+random()*(max-min)
  }

  function start() {
    stop()
    change('ready')
    awake = reduced.matches ? 1.9 : 0
    update(0,0,0)
  }

  // Pearl's hybrid start and stop kick moves only the sprung body.
  function idle(shake) {
    const t = elapsed
    body.rotation.x = shake*(.0027*Math.sin(t*4.5)+.00041*Math.sin(t*37))
    body.rotation.z = shake*(.00036*Math.sin(t*56)+.00145*Math.sin(t*8))
    body.position.y = shake*(.00062*Math.sin(t*53)+.00047*Math.cos(t*31))
    body.updateMatrix()
  }

  function update(dt,angle,height,visible=true,exhaust=true) {
    if (!phase.next) return
    elapsed += dt
    if (elapsed>=duration) change(phase.next)
    awake = reduced.matches ? 1.9 : Math.min(1.9,awake+dt)
    audio.update(phase,elapsed)
    const gas = phase.mode==='gas'
    const load = gas && !reduced.matches ? Math.min(elapsed*2.5,1) : 0
    if (visible && (gas || stopping)) {
      const kick = reduced.matches ? 0 : Math.exp(-4*elapsed)
      idle(.42*load+1.9*kick)
      if (!gas && kick<.0001) {
        stopping = false
        idle(0)
      }
    }
    // Powered, low beams, Park, no brake/turn or reverse signal. The
    // original daytime guides sweep first, then the projectors come on.
    // Keep the floor beam and audio synchronized while looking away.
    if (visible || awake < 1.9 || spill.x < 1) lamps(true,false,angle,height,'exterior',awake/1.9)
    spill.set(projector.uniforms.beam.value,1)
    if (visible) dashboard(phase.mode,awake,false,null)
    if (exhaust && !reduced.matches) vapor.update(dt,load)
    else vapor.clear()
  }

  function stop() {
    phase = parkedPhases.off
    elapsed = awake = 0
    idle(0)
    audio.stop()
    vapor.clear()
    dashboard('off',0,false,null)
    lamps(false,false,0,0,'exterior',1)
    spill.set(0,0)
  }

  return {start,update,stop,get starting(){return !!phase.next && awake<1.9}}
}
