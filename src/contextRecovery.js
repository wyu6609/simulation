import { disposeRooms } from './disposeRooms.js'

// Register after WebGLRenderer. Three rebuilds its GL state on the restored
// event, but the contents of rendered textures (probes, mirrors and the
// Hudson) are lost. Keep the CPU scene, input, simulation clock and HUD.
export function watchContext(renderer, { garage, loading, scene, outdoorScene, pause, resume, timeoutMs = 12_000 }) {
  const canvas = renderer.domElement
  let lost = false, recoveryTimer, lastLoss = -Infinity, repeated = false

  function onLoss(event) {
    event?.preventDefault()
    if (lost) return
    lost = true
    const now = Date.now()
    repeated = now-lastLoss<60_000
    lastLoss = now
    pause()
    loading.step('Restoring graphics', 0)
    recoveryTimer = setTimeout(()=>{
      if (lost) loading.error?.('Graphics could not recover. Reload or open the portfolio above.')
    },timeoutMs)
    // Retire old GL listeners while they are still attached to the old
    // renderer state. No mesh is removed and no source array is cleared.
    garage.releaseTargets()
    disposeRooms(scene, outdoorScene, garage.scene)
  }

  function onRestore() {
    if (!lost) return
    lost = false
    clearTimeout(recoveryTimer)
    renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled
    resume(repeated)
    if (!garage.busy) loading.finish()
  }

  canvas.addEventListener('webglcontextlost', onLoss)
  canvas.addEventListener('webglcontextrestored', onRestore)
  // A device can lose its context during asynchronous asset loading.
  if (renderer.getContext().isContextLost()) onLoss()
  return {
    get lost() { return lost },
    dispose() {
      clearTimeout(recoveryTimer)
      canvas.removeEventListener('webglcontextlost', onLoss)
      canvas.removeEventListener('webglcontextrestored', onRestore)
    },
  }
}
