import { mobileRoom } from './mobileRoom.js'
import { BasicShadowMap, PCFSoftShadowMap } from 'three'
import { recommendGraphics } from './deviceQuality.js'

import { levels, presets } from './renderTiers.js'
export { levels, presets }

// Interleave the length of each route, keeping a child and accompanying
// adult together. The station and ramp have their own alternating order.
// Changing quality then only changes the draw count, with no re-uploads.
export function crowdQuality(exterior) {
  const crowds = []
  exterior.traverse(({geometry:g})=>{
    const a = g?.attributes
    if (!g?.isInstancedBufferGeometry || !a.path || !a.style || !a.hair) return
    const n = g.instanceCount
    const ends = []
    if (!a.trip) {
      const groups = []
      for (let i=0;i<n;i++) {
        if (i && a.style.getY(i)<.8) groups.at(-1).push(i)
        else groups.push([i])
      }
      const order = []
      const key = i => (i*.61803398875)%1
      groups.sort((a,b)=>key(a[0])-key(b[0]))
      for (const group of groups) ends.push(order.push(...group))
      for (const attr of Object.values(a)) {
        if (!attr.isInstancedBufferAttribute) continue
        const source = attr.array.slice(), size = attr.itemSize
        for (let i=0;i<n;i++) for (let j=0;j<size;j++) attr.array[i*size+j] = source[order[i]*size+j]
      }
    }
    crowds.push({g,n,ends})
  })
  return factor => {
    for (const {g,n,ends} of crowds) {
      const count = Math.ceil(n*factor)
      g.instanceCount = ends.find(k=>k>=count) ?? count
    }
  }
}

export function qualityMenu(renderer,scene,touch,configure,exterior,setting,recoverStartup=false) {
  const crowd = crowdQuality(exterior)
  const room = touch ? mobileRoom(scene) : null
  const select = document.querySelector('#quality')
  const hint = document.querySelector('#qualityHint')
  const safe = document.querySelector('#safeMode')
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
  const gl = renderer.getContext()
  const {tier:detected,ceiling,maximum,reason} = recommendGraphics({
    touch, hdr, dpr:window.devicePixelRatio, cores:navigator.hardwareConcurrency,
    memory:navigator.deviceMemory, maxTexture:renderer.capabilities.maxTextureSize,
    maxRenderbuffer:gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    screenWidth:window.screen.width, screenHeight:window.screen.height,
    userAgent:navigator.userAgent, platform:navigator.platform,
    maxTouchPoints:navigator.maxTouchPoints,
  })
  // Expose the seed and ceiling for diagnostics, independently of the
  // current adaptive tier or an explicit visitor override.
  hint.dataset.recommendedTier = levels[detected]
  hint.dataset.autoCeiling = levels[ceiling]
  hint.dataset.recommendationReason = reason
  for (const option of select.options) option.disabled = levels.indexOf(option.value)>maximum
  let previous
  try { previous = localStorage.getItem('simulation:beforeSafe') } catch {}
  if (!levels.includes(previous) || previous==='ultra-low' || levels.indexOf(previous)>maximum) previous = 'auto'
  select.value = levels.includes(setting) ? levels[Math.min(maximum,levels.indexOf(setting))] : 'auto'
  const sun = scene.children.find(o => o.isDirectionalLight && o.castShadow)
  const weather = scene.getObjectByName('Window weather')
  let tier
  function constrain(on) {
    if (scene.userData.constrained === on) return
    exterior.userData.constrained = scene.userData.constrained = on
    // Leave shadow targets, resolution, close-up actors and shaders intact.
    const reduced = on ? Math.max(0,tier-1) : tier
    if (weather) {
      weather.userData.tier = reduced
      weather.userData.constrained = on && tier === 0
    }
    crowd(on && tier === 0 ? .10 : presets[levels[reduced]].crowd)
  }
  function apply(next) {
    tier = next
    const preset = presets[levels[tier]]
    exterior.userData.tier = scene.userData.tier = tier
    exterior.userData.constrained = scene.userData.constrained = false
    if (weather) {
      weather.userData.tier = tier
      weather.userData.constrained = false
    }
    exterior.userData.lowPower = scene.userData.lowPower = tier <= 1
    renderer.shadowMap.type = tier <= 1 ? BasicShadowMap : PCFSoftShadowMap
    const chosen = select.querySelector('[value="'+levels[tier]+'"]')
    // The switch pins the lowest tier. Auto can temporarily use the
    // same budget without overwriting the visitor's saved preference.
    safe.checked = select.value==='ultra-low'
    hint.textContent = select.value==='auto'
      ? tier===0 ? 'Auto · Safe Mode active until performance recovers.' : 'Auto · '+chosen.textContent
      : chosen.dataset.hint
    // Static walls only change when furniture moves. Tier 0 keeps baked
    // room light and contact masks without allocating a sun depth texture.
    const size = touch ? Math.min(preset.shadow,1024) : preset.shadow
    if (sun && (size!==sun.shadow.mapSize.x || renderer.shadowMap.enabled!==!!size)) {
      sun.shadow.map?.dispose()
      sun.shadow.map = null
      renderer.shadowMap.enabled = sun.castShadow = !!size
      if (size) sun.shadow.mapSize.set(size,size)
      renderer.shadowMap.needsUpdate = !!size
    }
    crowd(preset.crowd)
    room?.(tier===0)
    configure(preset)
  }
  function choose(recover = false) {
    if (select.value!=='ultra-low') previous = select.value
    apply(select.value === 'auto' ? recover ? 0 : Math.min(maximum,detected) : levels.indexOf(select.value))
  }
  choose(recoverStartup)
  select.addEventListener('change',()=>{
    choose()
    try {
      localStorage.setItem('simulation:graphics',select.value)
      localStorage.setItem('simulation:beforeSafe',previous)
    } catch {}
  })
  safe.addEventListener('change',()=>{
    select.value = safe.checked ? 'ultra-low' : previous
    select.dispatchEvent(new Event('change',{bubbles:true}))
  })
  return {
    select, ceiling, constrain,
    get constrained() { return scene.userData.constrained },
    get tier() { return tier },
    get value() { return levels[tier] },
    get automatic() { return select.value==='auto' },
    shift(step) { if (select.value==='auto') apply(Math.min(ceiling,Math.max(0,tier+step))) },
  }
}
