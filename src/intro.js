import { levels } from './renderTiers.js'

const seenKey='simulation:intro:v1'
const graphicsKey='simulation:graphics'

// Ask before creating WebGL or loading textures. A URL that already states
// a quality/scene is a direct link and must remain immediate. Existing
// visitors who chose a graphics mode do not need to repeat onboarding.
export function introChoice() {
  const params=new URLSearchParams(location.search)
  if (params.has('quality') || params.has('view') || params.has('debug')) return Promise.resolve()
  try {
    const saved=localStorage.getItem(graphicsKey)
    if (localStorage.getItem(seenKey) || saved==='auto' || levels.includes(saved)) return Promise.resolve()
  } catch {}
  const dialog=document.getElementById('intro')
  // Safari versions without native dialog support still get Auto
  // detection and the normal WebGL compatibility fallback.
  if (typeof dialog?.showModal!=='function') return Promise.resolve()
  return new Promise(resolve=>{
    const loading=document.getElementById('loading')
    try { dialog.showModal() } catch { resolve(); return }
    loading.hidden=true
    dialog.addEventListener('close',()=>{
      const choice=dialog.returnValue==='ultra-low' ? 'ultra-low' : 'auto'
      try {
        localStorage.setItem(seenKey,'seen')
        localStorage.setItem(graphicsKey,choice)
      } catch {}
      loading.hidden=false
      resolve(choice)
    },{once:true})
  })
}
