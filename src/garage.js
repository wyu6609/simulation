// Keep the entire second level (including the Pearl model and environment)
// outside the apartment's startup graph. Reuse the same GL context and HUD.
export function createGarage(renderer, sound, loading, quality, releaseUpstairs) {
  // Keep the downloaded module cached. The scene, GPU buffers and mirror
  // targets belong to one visit only, including a visit via ?view=garage.
  let level, active = false, busy = false, firstFrame = false
  const spawn = { x:-2.65, y:1.62, z:6.6, yaw:-.299, pitch:-.103 }
  async function enter() {
    if (busy || active) return
    busy = true
    try {
      if (!level) {
        loading.step('Taking the elevator to B1', 10)
        const { buildLevel } = await import('./garage/level.js')
        releaseUpstairs()
        level = await buildLevel(renderer,sound,loading.stage,quality?.tier <= 1,quality?.tier)
        loading.step('Entering the garage', 95)
        firstFrame = true
      }
      level.arrive()
      active = true
    } catch (error) {
      release()
      console.error(error)
      firstFrame = false
      loading.error('B1 could not load. Try the door again.', 3500)
      throw error
    } finally {
      busy = false
    }
  }
  function release() {
    active = false
    if (!level) return
    level.dispose()
    level = undefined
    renderer.renderLists.dispose()
    renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled
  }
  function finishEntry() {
    if (!firstFrame) return
    firstFrame = false
    loading.finish()
  }
  return {
    enter, spawn,
    dispose:release,
    leave() {
      finishEntry()
      release()
    },
    hit: ray => active ? level.hit(ray) : null,
    update: (camera,player,dt,low) => level.update(camera,player,dt,low,quality?.tier),
    draw(camera,avatar) {
      level.draw(camera,avatar)
      finishEntry()
    },
    get active() { return active },
    get busy() { return busy },
    get moving() { return active && level.moving },
    get obstacles() { return level.obstacles },
    get scene() { return level?.scene },
  }
}
