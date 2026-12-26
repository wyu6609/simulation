import { useDisplayMirrors } from './mirrorOutput.js'
import { Mesh, MeshBasicMaterial, Scene, WebGLRenderTarget } from 'three'

const scratchTarget = () => new WebGLRenderTarget(1,1,{depthBuffer:false})

// The cached window and the HDR room use the same linear shader variants.
// Let the driver link them while the CPU is still building the apartment.
// A direct B1 launch or a synchronous driver uses the idle queue instead.
export function primeWaterfront(renderer, camera, river) {
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) return false
  const prior = renderer.getRenderTarget()
  const scratch = scratchTarget()
  try {
    renderer.setRenderTarget(scratch)
    renderer.compile(river,camera)
    return true
  } finally {
    renderer.setRenderTarget(prior)
    scratch.dispose()
  }
}

export function prepareWalk(renderer, camera, room, river, fridge, quality, available, options = {}) {
  const idle = globalThis.requestIdleCallback
  let done = false, pending = null, linear, staging, hidden
  const seen = new Set(), proxies = []
  // WebGLRenderer.compile links the shaders, but Three defers uniform and
  // attribute discovery to the first use. Do that work between idle jobs
  // only for finished links. Synchronous drivers keep their normal path.
  const parallel = renderer.extensions?.has('KHR_parallel_shader_compile')
  const linked = new Set(), queued = new WeakSet()
  function prepareBindings() {
    for (const p of linked) {
      if (!p.program) linked.delete(p)
      else if (p.isReady()) {
        linked.delete(p)
        p.getUniforms()
        break
      }
    }
  }

  function* kitchen(offscreen) {
    // A first sighting can finish an actor between slices. Its iterator
    // then exits without submitting the same geometry a second time.
    for (const build of [options.prepareFace,options.prepareCompanion]) {
      if (build?.idle) yield* build.idle()
      else if (build) yield build
    }
    // Submit the kitchen programs before the reflection-only head. Upload
    // the first walk's geometry while those programs finish linking.
    const companion = room.getObjectByName('Companion')
    if (companion) yield () => compile(companion, room, offscreen)
  }

  function* jobs() {
    // A short glance right from a portrait screen exposes the PC and
    // hammock cats for the first time. Submit their programs first,
    // then transfer the geometry in the usual bounded idle slices.
    const desk = options.touch && quality.tier <= 1
    if (desk) {
      const nearby = ['PC chassis','Ninja','Shadow','Gathered window blinds']
        .map(name => room.getObjectByName(name)).filter(Boolean)
      for (const root of nearby) yield () => compile(root, room, false)
      for (const root of nearby) yield* buffers(root)
    }
    if (options.deskOnly) return
    yield fridge.prepare
    // First walk takes priority over the hidden faces. Otherwise a fast
    // turn into the kitchen can still force shader linking on an input frame.
    const offscreen = quality.tier >= 2
    for (const name of ['Apartment','Refrigerator']) {
      const root = room.getObjectByName(name)
      if (root) yield () => compile(root, room, offscreen)
    }
    // Use already-transferred surfaces to cover the first kitchen turn.
    // Never start a local sculpt early if the worker is still running.
    const early = options.touch && quality.tier === 0 && options.companionReady?.()
    if (early) yield* kitchen(offscreen)
    for (const name of ['Player','Loki','Snowball',
      'Vanity mirror','Medicine cabinet','Tub slider','Laundry closet','PC chassis']) {
      const root = room.getObjectByName(name)
      if (root && !(desk && name === 'PC chassis')) yield () => compile(root, room, offscreen)
    }
    if (!early) yield* kitchen(offscreen)
    if (!offscreen) {
      for (const name of ['Companion','Refrigerator','Apartment']) {
        const root = room.getObjectByName(name)
        if (root) yield* buffers(root)
      }
    }
    if (options.prepareHead?.idle) yield* options.prepareHead.idle()
    else if (options.prepareHead) yield options.prepareHead
    const head = room.getObjectByName('Player head')
    if (head) yield () => compile(head, room, offscreen)
    const actors = ['Companion','Player','Snowball']
    if (!options.primed) {
      for (const root of river.getObjectByName('Hudson').children) yield () => compile(root, river, true)
    }
    if (!offscreen && !useDisplayMirrors(options.touch,quality.tier,renderer)) {
      // The vanity has the same mapped glass shader the cabinet will
      // need once it has a live image. Keep the cabinet target lazy.
      for (const name of [...actors,'Apartment','Refrigerator','Vanity mirror','Medicine cabinet',
        'Tub slider','Walnut floor','Bathroom door','Light fixtures','Contact shadows',
        'Framed print glazing','Laptop screen','Gathered window blinds']) {
        const root = room.getObjectByName(name)
        if (root) yield () => compile(root, room, true)
      }
    }
    for (const name of actors) {
      if (!offscreen && name === 'Companion') continue
      const root = room.getObjectByName(name)
      if (root) yield* buffers(root)
    }
  }

  function compile(root, scene, texture) {
    const previous = renderer.getRenderTarget()
    try {
      if (texture) renderer.setRenderTarget(linear ??= scratchTarget())
      const materials = renderer.compile(root, camera, scene)
      if (parallel && materials) for (const material of materials) {
        const p = renderer.properties.get(material).currentProgram
        if (p?.isReady && p.getUniforms && !queued.has(p)) {
          queued.add(p)
          linked.add(p)
        }
      }
    } finally {
      if (texture) renderer.setRenderTarget(previous)
    }
  }

  function* buffers(root) {
    const batch = []
    root.traverse(object => {
      const g = object.geometry
      if (!object.isMesh || !g || seen.has(g)) return
      seen.add(g)
      batch.push(g)
    })
    let bytes = 0
    for (const geometry of batch) {
      // Three updates geometry before testing material visibility. Borrow
      // the original attributes without cloning, shading, or invoking any
      // actor, room or shadow hooks. The live meshes retain ownership.
      staging ??= new Scene()
      hidden ??= new MeshBasicMaterial({visible:false})
      const proxy = proxies[staging.children.length] ??= new Mesh(geometry,hidden)
      proxy.geometry = geometry
      proxy.frustumCulled = false
      staging.add(proxy)
      for (const a of Object.values(geometry.attributes)) bytes += a.array.byteLength
      if (bytes >= 256*1024 || staging.children.length >= 8) {
        yield upload
        bytes = 0
      }
    }
    if (staging?.children.length) yield upload
  }

  function upload() {
    const previous = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.needsUpdate
    const reset = renderer.info.autoReset
    try {
      renderer.info.autoReset = renderer.shadowMap.needsUpdate = false
      renderer.setRenderTarget(linear ??= scratchTarget())
      renderer.render(staging,camera)
    } finally {
      staging.clear()
      renderer.setRenderTarget(previous)
      renderer.info.autoReset = reset
      renderer.shadowMap.needsUpdate = shadows
    }
  }

  const queue = jobs()
  function run(deadline) {
    pending = null
    if (done || !available()) return
    const start = performance.now()
    do {
      if (linked.size) {
        prepareBindings()
        if (performance.now()-start >= 3) break
      }
      const job = queue.next()
      if (job.done) return dispose()
      job.value()
    } while (performance.now()-start < 3 && (!deadline || deadline.timeRemaining() > 3))
    schedule()
  }
  function schedule() {
    if (done || pending !== null || !available()) return
    pending = idle ? globalThis.requestIdleCallback(run,{timeout:120}) : setTimeout(run, 32)
  }
  function dispose() {
    done = true
    if (pending !== null) {
      if (idle) globalThis.cancelIdleCallback(pending)
      else clearTimeout(pending)
    }
    queue.return()
    proxies.length = 0
    linked.clear()
    seen.clear()
    hidden?.dispose()
    staging?.clear()
    linear?.dispose()
    staging = hidden = linear = null
  }
  return { schedule, dispose }
}
