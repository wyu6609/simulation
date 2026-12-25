import { disposeRooms } from './disposeRooms.js'

// Register after WebGLRenderer. Three rebuilds its GL state on the restored
// event, but the contents of rendered textures (probes, mirrors and the
// Hudson) are lost. Keep the CPU scene, input, simulation clock and HUD.
export function watchContext(renderer, { garage, loading, scene, outdoorScene, pause, resume }) {
  const canvas = renderer.domElement
  let lost = false

  function onLoss(event) {
    event?.preventDefault()
    if (lost) return
    lost = true
    pause()
    loading.step('Restoring graphics', 0)
    // Retire old GL listeners while they are still attached to the old
    // renderer state. No mesh is removed and no source array is cleared.
    garage.releaseTargets()
    disposeRooms(scene, outdoorScene, garage.scene)
  }

  function onRestore() {
    if (!lost) return
    lost = false
    renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled
    resume()
    if (!garage.busy) loading.finish()
  }

  canvas.addEventListener('webglcontextlost', onLoss)
  canvas.addEventListener('webglcontextrestored', onRestore)
  // A device can lose its context during asynchronous asset loading.
  if (renderer.getContext().isContextLost()) onLoss()
  return {
    get lost() { return lost },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLoss)
      canvas.removeEventListener('webglcontextrestored', onRestore)
    },
  }
}
