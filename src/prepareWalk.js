import { WebGLRenderTarget } from 'three'

// Queue program links only. Drawing the apartment a second time would
// advance render hooks, disturb culling and upload every hidden buffer.
// The desk starts with the real light count, probe and quality selected.
export function prepareWalk(renderer, camera, room, river, fridge, quality, available) {
  const idle = globalThis.requestIdleCallback
  let done = false, pending = null, linear

  function* jobs() {
    // Never build shelf geometry on a door-animation frame if we had
    // idle time at the desk. It stays hidden until the doors separate.
    yield fridge.prepare
    const offscreen = quality.tier >= 2
    for (const name of ['Refrigerator','Apartment','Companion','Player','Loki',
      'Medicine cabinet','Tub slider','Vanity mirror','Laundry closet','PC chassis']) {
      const root = room.getObjectByName(name)
      if (root) yield () => compile(root, room, offscreen)
    }
    // A sliver of glass is rendered directly. Larger views use the
    // window cache, whose shaders have the same output mode as a mirror.
    for (const root of river.getObjectByName('Hudson').children) {
      yield () => compile(root, river, true)
      if (!offscreen) yield () => compile(root, river, false)
    }
    if (offscreen) return
    // The vanity has the same mapped glass shader the cabinet will
    // need once it has a live image. Keep the cabinet target lazy.
    for (const name of ['Player','Apartment','Companion','Refrigerator','Snowball',
      'Vanity mirror','Medicine cabinet','Tub slider','Walnut floor','Bathroom door','Light fixtures',
      'Contact shadows','Framed print glazing','Laptop screen','Gathered window blinds']) {
      const root = room.getObjectByName(name)
      if (root) yield () => compile(root, room, true)
    }
  }

  function compile(root, scene, texture) {
    const previous = renderer.getRenderTarget()
    try {
      // Three keys programs by output color space and tone mapping.
      // One scratch pixel selects its linear path without allocating a
      // full-size mirror or touching any live reflection textures.
      if (texture) renderer.setRenderTarget(linear ??= new WebGLRenderTarget(1,1,{depthBuffer:false}))
      renderer.compile(root, camera, scene)
    } finally {
      if (texture) renderer.setRenderTarget(previous)
    }
  }

  const queue = jobs()
  function run(deadline) {
    pending = null
    if (done || !available()) return
    const start = performance.now()
    do {
      const job = queue.next()
      if (job.done) return dispose()
      job.value()
    } while (performance.now()-start < 3 && (!deadline || deadline.timeRemaining() > 3))
    schedule()
  }
  function schedule() {
    if (done || pending !== null || !available()) return
    pending = idle ? globalThis.requestIdleCallback(run) : setTimeout(run, 32)
  }
  function dispose() {
    done = true
    if (pending !== null) {
      if (idle) globalThis.cancelIdleCallback(pending)
      else clearTimeout(pending)
    }
    linear?.dispose()
    linear = null
  }
  return { schedule, dispose }
}
