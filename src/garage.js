// Keep the entire second level (including the Pearl model and environment)
// outside the apartment's startup graph. Reuse the same GL context and HUD.
export function createGarage(renderer, sound, loading) {
  let level, active = false, busy = false, notice
  const spawn = { x:-2.65, y:1.62, z:6.6, yaw:-.299, pitch:-.103 }
  async function enter() {
    if (busy || active) return
    busy = true
    clearTimeout(notice)
    loading.lastChild.textContent = 'Taking the elevator to B1'
    loading.hidden = false
    try {
      if (!level) {
        const { buildLevel } = await import('./garage/level.js')
        level = buildLevel(renderer,sound)
      }
      level.arrive()
      active = true
      loading.hidden = true
    } catch (error) {
      console.error(error)
      loading.lastChild.textContent = 'B1 could not load. Try the door again.'
      notice = setTimeout(()=>{ loading.hidden = true },3500)
      throw error
    } finally {
      busy = false
    }
  }
  return {
    enter, spawn,
    leave() {
      active = false
      level?.leave()
      renderer.shadowMap.needsUpdate = true
    },
    hit: ray => active ? level.hit(ray) : null,
    update: (camera,player,dt) => level.update(camera,player,dt),
    draw: (camera,avatar) => level.draw(camera,avatar),
    get active() { return active },
    get busy() { return busy },
    get moving() { return active && level.moving },
    get obstacles() { return level.obstacles },
    get scene() { return level?.scene },
  }
}
