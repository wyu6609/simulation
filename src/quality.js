export const presets = {
  low: { shadow: 768, crowd:.60, post:false, ao:false, smaa:false },
  medium: { shadow:1024, crowd:.82, post:true, ao:false, smaa:false },
  high: { shadow:2048, crowd:1, post:true, ao:true, smaa:true },
}

export function chooseQuality(setting,touch,hdr) {
  if (!hdr) return 'low'
  return Object.hasOwn(presets,setting) ? setting : touch ? 'medium' : 'high'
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
  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  let saved
  try { saved = localStorage.getItem('simulation:graphics') } catch {}
  const url = new URLSearchParams(location.search)
  select.value = chooseQuality(url.get('quality') || saved,touch,hdr)
  select.disabled = !hdr
  const sun = scene.children.find(o => o.isDirectionalLight && o.castShadow)
  function apply() {
    const preset = presets[select.value]
    const size = touch ? Math.min(preset.shadow,1024) : preset.shadow
    if (sun && size!==sun.shadow.mapSize.x) {
      sun.shadow.map?.dispose()
      sun.shadow.map = null
      sun.shadow.mapSize.set(size,size)
      renderer.shadowMap.needsUpdate = true
    }
    crowd(preset.crowd)
    configure(preset)
  }
  apply()
  select.addEventListener('change',()=>{
    apply()
    try { localStorage.setItem('simulation:graphics',select.value) } catch {}
  })
  return select
}
