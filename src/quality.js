import { BasicShadowMap, PCFSoftShadowMap } from 'three'
import { initialTier } from './frameBudget.js'

export const levels = ['ultra-low','low','medium','high']
export const presets = {
  'ultra-low': { shadow: 0, crowd:.18, post:false, ao:false, smaa:false },
  low: { shadow: 512, crowd:.36, post:false, ao:false, smaa:false },
  medium: { shadow:1024, crowd:.82, post:true, ao:false, smaa:false },
  high: { shadow:2048, crowd:1, post:true, ao:true, smaa:true },
}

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

export function qualityMenu(renderer,scene,touch,configure,exterior) {
  const crowd = crowdQuality(exterior)
  const select = document.querySelector('#quality')
  const hint = document.querySelector('#qualityHint')
  const safe = document.querySelector('#safeMode')
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
  const gl = renderer.getContext()
  const detected = initialTier({
    touch, dpr:window.devicePixelRatio, cores:navigator.hardwareConcurrency,
    memory:navigator.deviceMemory, maxTexture:renderer.capabilities.maxTextureSize,
    renderer:gl.getParameter(gl.RENDERER), userAgent:navigator.userAgent,
  })
  const maximum = hdr ? 3 : 1
  const ceiling = Math.min(maximum,detected+1)
  for (const option of select.options) option.disabled = levels.indexOf(option.value)>maximum
  let saved, previous
  try {
    saved = localStorage.getItem('simulation:graphics')
    previous = localStorage.getItem('simulation:beforeSafe')
  } catch {}
  if (!levels.includes(previous) || previous==='ultra-low' || levels.indexOf(previous)>maximum) previous = 'auto'
  const setting = new URLSearchParams(location.search).get('quality') || saved
  select.value = levels.includes(setting) ? levels[Math.min(maximum,levels.indexOf(setting))] : 'auto'
  const sun = scene.children.find(o => o.isDirectionalLight && o.castShadow)
  const weather = scene.getObjectByName('Window weather')
  let tier
  function apply(next) {
    tier = next
    const preset = presets[levels[tier]]
    exterior.userData.tier = scene.userData.tier = tier
    if (weather) weather.userData.tier = tier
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
    configure(preset)
  }
  function choose() {
    if (select.value!=='ultra-low') previous = select.value
    apply(select.value === 'auto' ? Math.min(maximum,detected) : levels.indexOf(select.value))
  }
  choose()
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
    select, ceiling,
    get tier() { return tier },
    get value() { return levels[tier] },
    get automatic() { return select.value==='auto' },
    shift(step) { if (select.value==='auto') apply(Math.min(ceiling,Math.max(0,tier+step))) },
  }
}
