// Optional local instrumentation, loaded via the settings checkbox or ?debug=performance.
import { RedFormat, RGFormat, UnsignedByteType, HalfFloatType } from 'three'
import { retainedGeometries, retainedTextures } from './disposeRooms.js'

// Estimate attached mesh buffers and image storage. A shared attribute,
// interleaved buffer or texture is counted once. Driver memory, depth
// attachments, shadow maps and the browser compositor are outside this sum.
export function resources(scenes, garageScene) {
  const arrays = new Set(), maps = new Set(), materials = new Set(), geometries = new Set()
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
      for (const level of t.mipmaps) textures += level.data.byteLength
      return
    }
    const channels = t.format === RedFormat ? 1 : t.format === RGFormat ? 2 : 4
    const bytes = t.type === UnsignedByteType ? 1 : t.type === HalfFloatType ? 2 : 4
    textures += t.image.width * t.image.height * channels * bytes * (t.generateMipmaps ? 4/3 : 1)
  }
  function material(m) {
    if (!m || materials.has(m)) return
    materials.add(m)
    for (const name in m) texture(m[name])
    if (m.uniforms) for (const name in m.uniforms) texture(m.uniforms[name].value)
  }
  function meshBuffers(g) {
    if (!g || geometries.has(g)) return
    geometries.add(g)
    buffer(g.index)
    const {attributes,morphAttributes} = g
    for (const name in attributes) buffer(attributes[name])
    for (const name in morphAttributes) morphAttributes[name].forEach(buffer)
  }
  // Traverse hidden geometry and visible objects together. A shared mesh
  // still contributes its own instance data even when its geometry was seen.
  function visit(o, enabled) {
    enabled = enabled && o.visible
    if (o.isScene) texture(o.environment)
    retainedTextures(o)?.forEach(texture)
    if (o.geometry) {
      objects++
      if (enabled) visible++
      // Alternate geometry can be inactive between frames while its CPU
      // buffers (and previously uploaded allocations) remain attached.
      meshBuffers(o.geometry)
      retainedGeometries(o).forEach(meshBuffers)
      buffer(o.instanceMatrix)
      buffer(o.instanceColor)
      texture(o.skeleton?.boneTexture)
      if (Array.isArray(o.material)) o.material.forEach(material)
      else if (o.material) material(o.material)
    }
    for (let i=0;i<o.children.length;i++) visit(o.children[i], enabled)
  }
  for (const scene of scenes) visit(scene,true)
  if (garageScene) visit(garageScene,true)
  return { geometry, textures, visible, hidden: objects - visible }
}

export { timer } from './gpuTimer.js'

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
  let began, cpu = 0
  const history = new Float32Array(graph.width)
  const mib = n => (n / 1048576).toFixed(1)
  const priorReset = renderer.info.autoReset
  let start, wasPaused, count = 0, index = 0, samples = 0, nextMemory = 0, memory
  let draws = 0, triangles = 0
  renderer.info.autoReset = false
  return {
    dispose() {
      renderer.info.autoReset = priorReset
      panel.remove()
    },
    begin() {
      renderer.info.reset()
      began = performance.now()
    },
    end(now, ms, elapsed, paused) {
      // The frame clock returns zero across tab, scene and reader changes.
      // A long active frame is still a real stall, even above half a second.
      if (!elapsed || paused !== wasPaused) {
        wasPaused = paused
        start = now
        count = cpu = draws = triangles = 0
        return
      }
      if (!paused) {
        history[index] = elapsed*1000
        index = (index+1)%history.length
        if (samples < history.length) samples++
      }
      cpu += performance.now() - began
      count++
      draws += renderer.info.render.calls
      triangles += renderer.info.render.triangles
      if (now - start < 500) return
      const dt = (now - start) / count
      start = now
      const { width, height, clientWidth } = renderer.domElement
      if (now >= nextMemory || !memory) {
        memory = resources(scenes,garage?.scene)
        nextMemory = now+2500
      }
      const { geometry, textures, visible, hidden } = memory
      let peak = 0, slow = 0
      ctx.clearRect(0, 0, graph.width, graph.height)
      for (let x = 0; x < history.length; x++) {
        const t = history[(index + x) % history.length]
        peak = Math.max(peak,t)
        if (t>50) slow++
        ctx.fillStyle = t > 34 ? '#ff927e' : t > 18 ? '#ffda80' : '#8edfc5'
        ctx.fillRect(x, graph.height - 3, 1, -Math.round(t * .54))
      }
      label.data = [
        `Tier ${quality.tier} · ${quality.value} · ${quality.automatic ? 'Auto' : 'Manual'}`,
        `${Math.round(1000 / dt)} FPS  ${dt.toFixed(1)} ms`,
        `CPU ${(cpu/count).toFixed(2)} ms  GPU ${ms == null ? 'n/a' : ms.toFixed(2)+' ms'}`,
        `Active p95 ${budget.p95 ? budget.p95.toFixed(1)+' ms' : '...'}  DPR ${(width/clientWidth).toFixed(2)}`,
        `Active peak ${samples ? peak.toFixed(1)+' ms' : '...'}  >50 ms ${slow}/${samples}`,
        `${width}×${height}  ${Math.round(resolution.quality * 100)}%  ${frames.idle ? 'Idle' : paused ? 'Reading' : 'Active'}`,
        `${Math.round(draws/count)} draws  ${Math.round(triangles/count).toLocaleString('en-US')} triangles`,
        `Scene  ${visible} enabled  ${hidden} hidden`,
        `Est. MiB  ${mib(geometry)} mesh  ${mib(textures)} textures`,
        `Post  ${mib(effects.bytes())} MiB  Shader programs ${renderer.info.programs?.length ?? 'n/a'}`,
      ].join('\n')
      count = cpu = draws = triangles = 0
    },
  }
}
