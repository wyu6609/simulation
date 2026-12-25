// Optional local instrumentation, loaded via the settings checkbox or ?debug=performance.
import { RedFormat, RGFormat, UnsignedByteType, HalfFloatType } from 'three'

// Estimate attached mesh buffers and image storage. A shared attribute,
// interleaved buffer or texture is counted once. Driver memory, depth
// attachments, shadow maps and the browser compositor are outside this sum.
export function resources(scenes) {
  const arrays = new Set(), maps = new Set(), materials = new Set()
  let geometry = 0, textures = 0, objects = 0, visible = 0
  function buffer(attr) {
    const a = attr?.array
    if (a && !arrays.has(a)) {
      arrays.add(a)
      geometry += a.byteLength
    }
  }
  function texture(t) {
    if (!t?.isTexture || !t.image || maps.has(t)) return
    maps.add(t)
    if (t.isCompressedTexture) {
      textures += t.mipmaps.reduce((sum,level)=>sum+level.data.byteLength,0)
      return
    }
    const channels = t.format === RedFormat ? 1 : t.format === RGFormat ? 2 : 4
    const bytes = t.type === UnsignedByteType ? 1 : t.type === HalfFloatType ? 2 : 4
    textures += t.image.width * t.image.height * channels * bytes * (t.generateMipmaps ? 4/3 : 1)
  }
  function material(m) {
    if (materials.has(m)) return
    materials.add(m)
    for (const t of Object.values(m)) texture(t)
    if (m.uniforms) for (const u of Object.values(m.uniforms)) texture(u.value)
  }
  for (const scene of scenes) {
    texture(scene.environment)
    scene.traverseVisible(o => { if (o.geometry) visible++ })
    scene.traverse(o => {
      const g = o.geometry
      if (!g) return
      objects++
      buffer(g.index)
      for (const a of Object.values(g.attributes)) buffer(a)
      for (const attrs of Object.values(g.morphAttributes)) attrs.forEach(buffer)
      buffer(o.instanceMatrix)
      buffer(o.instanceColor)
      texture(o.skeleton?.boneTexture)
      if (Array.isArray(o.material)) o.material.forEach(material)
      else if (o.material) material(o.material)
    })
  }
  return { geometry, textures, visible, hidden: objects - visible }
}

// Only one outstanding sample. Never block presentation waiting for the GPU.
export function timer(gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let query, active = false, ms
  return {
    start() {
      if (!ext || gl.isContextLost()) return
      if (query) {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) ms = undefined
        else if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return
        else ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
        gl.deleteQuery(query)
      }
      query = gl.createQuery()
      if (query) {
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
        active = true
      }
    },
    stop() {
      if (active) gl.endQuery(ext.TIME_ELAPSED_EXT)
      active = false
      return ms
    },
    dispose() {
      if (query) gl.deleteQuery(query)
      query = null
    },
  }
}

export function performancePanel(renderer, scenes, resolution, frames, effects, garage, quality, budget) {
  const panel = document.createElement('div')
  panel.id = 'performance'
  panel.setAttribute('aria-hidden', 'true')
  panel.style.cssText = `position:absolute;z-index:3;pointer-events:none;white-space:pre;
    top:max(72px,calc(env(safe-area-inset-top) + 64px));left:max(var(--gutter),env(safe-area-inset-left));
    padding:8px 10px;border:1px solid #fff2d243;border-radius:6px;background:#191427eb;
    font:500 11px/1.45 "IBM Plex Mono",monospace;color:var(--light);font-variant-numeric:tabular-nums`
  const graph = document.createElement('canvas')
  graph.width = 212
  graph.height = 30
  graph.style.display = 'block'
  const ctx = graph.getContext('2d')
  const label = document.createTextNode('')
  panel.append(graph, label)
  document.getElementById('game').append(panel)
  const gpu = timer(renderer.getContext())
  const history = new Float32Array(graph.width)
  const mib = n => (n / 1048576).toFixed(1)
  const priorReset = renderer.info.autoReset
  let last, start, count = 0, index = 0, nextMemory = 0, memory
  let draws = 0, triangles = 0
  renderer.info.autoReset = false
  return {
    dispose() {
      gpu.dispose()
      renderer.info.autoReset = priorReset
      panel.remove()
    },
    begin() {
      renderer.info.reset()
      gpu.start()
    },
    end(now) {
      const ms = gpu.stop()
      if (last == null || now - last > 500) {
        start = last = now
        history.fill(0)
        count = draws = triangles = 0
        return
      }
      history[index++ % history.length] = now - last
      last = now
      count++
      draws += renderer.info.render.calls
      triangles += renderer.info.render.triangles
      if (now - start < 500) return
      const dt = (now - start) / count
      start = now
      const { width, height, clientWidth } = renderer.domElement
      if (now >= nextMemory || !memory) {
        memory = resources(garage?.scene ? [...scenes,garage.scene] : scenes)
        nextMemory = now+2500
      }
      const { geometry, textures, visible, hidden } = memory
      label.data = [
        `Tier ${quality.tier} · ${quality.value} · ${quality.automatic ? 'Auto' : 'Manual'}`,
        `${Math.round(1000 / dt)} FPS  ${dt.toFixed(1)} ms  GPU ${ms == null ? 'n/a' : ms.toFixed(2)+' ms'}`,
        `Active p95 ${budget.p95 ? budget.p95.toFixed(1)+' ms' : '...'}  DPR ${(width/clientWidth).toFixed(2)}`,
        `${width}×${height}  ${Math.round(resolution.quality * 100)}%  ${frames.idle ? 'Idle' : 'Active'}`,
        `${Math.round(draws/count)} draws  ${Math.round(triangles/count).toLocaleString('en-US')} triangles`,
        `Scene  ${visible} enabled  ${hidden} hidden`,
        `Est. MiB  ${mib(geometry)} mesh  ${mib(textures)} textures`,
        `Post  ${mib(effects.bytes())} MiB`,
      ].join('\n')
      count = draws = triangles = 0
      ctx.clearRect(0, 0, graph.width, graph.height)
      for (let x = 0; x < history.length; x++) {
        const t = history[(index + x) % history.length]
        ctx.fillStyle = t > 34 ? '#ff927e' : t > 18 ? '#ffda80' : '#8edfc5'
        ctx.fillRect(x, graph.height - 3, 1, -Math.round(t * .54))
      }
    },
  }
}
