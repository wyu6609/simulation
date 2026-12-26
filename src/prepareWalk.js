import { useDisplayMirrors } from './mirrorOutput.js'
import { retainedTextures } from './disposeRooms.js'
import { Group, Mesh, MeshBasicMaterial, Scene, WebGLRenderTarget } from 'three'

const scratchTarget = () => new WebGLRenderTarget(1,1,{depthBuffer:false})
const reflected = ['Apartment','Refrigerator','Player','Snowball','Vanity mirror',
  'Medicine cabinet','Tub slider','Walnut floor','Contact shadows','Light fixtures',
  'Framed print glazing','Laptop screen','Gathered window blinds','Bathroom door',
  'Hallway runner and landscape','Shoe closet']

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
  const textures = new Set()
  const displayReady = new Set(), linearReady = new Set()
  let stocked = false, primedRoom = false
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
    if (!stocked) yield fridge.prepare
    // First walk takes priority over the hidden faces. Otherwise a fast
    // turn into the kitchen can still force shader linking on an input frame.
    const offscreen = quality.tier >= 2
    for (const name of ['Apartment','Refrigerator']) {
      const root = room.getObjectByName(name)
      if (root) yield () => compile(root, room, offscreen)
    }
    // Use already-transferred surfaces to cover the first kitchen turn.
    // Never start a local sculpt early if the worker is still running.
    const early = options.touch && quality.tier <= 1 && options.companionReady?.()
    if (early) yield* kitchen(offscreen)
    for (const name of ['Player','Loki','Snowball',
      'Vanity mirror','Medicine cabinet','Tub slider','Laundry closet','PC chassis']) {
      const root = room.getObjectByName(name)
      if (root && !(desk && name === 'PC chassis')) yield () => compile(root, room, offscreen)
    }
    if (!early) yield* kitchen(offscreen)
    // The HDR path uses the same vertex buffers. Stage the first turn
    // before the reflection-only head, also on Medium and High.
    for (const name of ['Companion','Refrigerator','Apartment','Loki','Lounge','Kitchen','Walnut floor']) {
      const root = room.getObjectByName(name)
      if (root) yield* buffers(root)
    }
    if (options.prepareHead?.idle) yield* options.prepareHead.idle()
    else if (options.prepareHead) yield options.prepareHead
    const head = room.getObjectByName('Player head')
    if (head) yield () => compile(head, room, offscreen)
    if (!options.primed) {
      for (const root of river.getObjectByName('Hudson').children) yield () => compile(root, river, true)
    }
    if (!offscreen && !useDisplayMirrors(options.touch,quality.tier,renderer)) {
      // The vanity has the same mapped glass shader the cabinet will
      // need once it has a live image. Keep the cabinet target lazy.
      for (const name of ['Companion',...reflected]) {
        const root = room.getObjectByName(name)
        if (root) yield () => compile(root, room, true)
      }
      // A head assembled after loading was absent from the player's batch.
      if (head && linearReady.size && !linearReady.has(head)) yield () => compile(head,room,true)
    }
    for (const name of ['Player','Snowball']) {
      const root = room.getObjectByName(name)
      if (root) yield* buffers(root)
    }
    for (const name of ['Bedroom','Bathroom','Vanity mirror','Medicine cabinet','Tub slider']) {
      const root = room.getObjectByName(name)
      if (root) yield* buffers(root)
    }
  }

  function compile(root, scene, texture) {
    if ((texture ? linearReady : displayReady).has(root)) return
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

  // A texture's first upload is separate from shader compilation. Queue
  // static surfaces individually, never a mirror target or a live display.
  function* buffers(root) {
    const batch = [], maps = []
    function collect(t) {
      if (!t?.isTexture || !t.version || !t.image || t.image.complete === false ||
          t.isRenderTargetTexture || t.isVideoTexture || t.isFramebufferTexture ||
          t.isCubeTexture || textures.has(t)) return
      textures.add(t)
      maps.push(t)
    }
    function surface(m) {
      collect(m.map)
      collect(m.normalMap)
      collect(m.roughnessMap)
    }
    root.traverse(object => {
      retainedTextures(object)?.forEach(collect)
      if (Array.isArray(object.material)) object.material.forEach(surface)
      else if (object.material) surface(object.material)
      const g = object.geometry
      if (!object.isMesh || !g || seen.has(g)) return
      seen.add(g)
      batch.push(g)
    })
    for (const t of maps) yield () => renderer.initTexture(t)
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

  // Compile with the established room lights. Only borrow the roots for
  // traversal here, since Group.add would reparent the live scene.
  function linkRoom(names, texture) {
    const selected = new Group()
    const ready = texture ? linearReady : displayReady
    for (const name of names) {
      const root = room.getObjectByName(name)
      if (!root || ready.has(root)) continue
      // Apartment already contains Kitchen. Player owns its prepared head.
      let parent = root.parent
      while (parent && !selected.children.includes(parent)) parent = parent.parent
      if (!parent) selected.children.push(root)
      ready.add(root)
    }
    if (!selected.children.length) return
    compile(selected,room,texture)
  }

  // Once a joystick is held, there may be no idle slot between the desk,
  // kitchen and first bathroom reflection. Submit those shader links before
  // revealing the desk, keeping live mirror captures and most uploads lazy.
  function prime() {
    if (done || primedRoom || !available() || options.deskOnly) return
    primedRoom = true
    const offscreen = quality.tier >= 2
    if (options.touch) {
      fridge.prepare()
      stocked = true
      const actors = []
      // Never interrupt the worker or build a missing sculpt synchronously.
      if (options.prepareCompanion && options.companionReady?.()) {
        options.prepareCompanion()
        actors.push('Companion')
      }
      if (options.prepareHead && options.driverReady?.()) {
        options.prepareHead()
        actors.push('Player head')
      }
      const shared = [...reflected,...actors]
      linkRoom([...shared,'Laundry closet','Loki','Lounge','Kitchen','Granite counters','PC chassis','Ninja','Shadow'],offscreen)
      if (!offscreen && !useDisplayMirrors(true,quality.tier,renderer)) linkRoom(shared,true)
      return
    }
    for (const name of ['Loki','Lounge','Kitchen','Walnut floor','Granite counters','Contact shadows']) {
      const root = room.getObjectByName(name)
      if (root) compile(root,room,offscreen)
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
    textures.clear()
    displayReady.clear()
    linearReady.clear()
    hidden?.dispose()
    staging?.clear()
    linear?.dispose()
    staging = hidden = linear = null
  }
  return { prime, schedule, dispose }
}
