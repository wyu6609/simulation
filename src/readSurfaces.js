import * as THREE from 'three'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import decoder from 'three/addons/libs/basis/basis_transcoder.js?url'
import wasm from 'three/addons/libs/basis/basis_transcoder.wasm?url'

// Let Vite hash the decoder files and keep all requests relative to the
// application base, including deployments in /simulation/.
export async function readSurfaces(renderer) {
  const manager = new THREE.LoadingManager()
  manager.setURLModifier(url => url === 'basis_transcoder.js' ? decoder :
    url === 'basis_transcoder.wasm' ? wasm : url)
  const loader = new KTX2Loader(manager).setWorkerLimit(1).detectSupport(renderer)
  const assets = import.meta.glob('./materials/*.ktx2', {query:'?url',import:'default',eager:true})
  const groups = new Map()
  try {
    const results = await Promise.allSettled(Object.entries(assets).map(async ([path,url])=>{
      const [key,kind] = path.split('/').pop().split('.')[0].split('-')
      const t = await loader.loadAsync(url)
      t.name = key+'-'+kind
      t.anisotropy = key==='walnut' ? 8 : key==='shore' ? 1 : 4
      if (key!=='walnut' && key!=='transit') t.wrapS = t.wrapT = THREE.RepeatWrapping
      if (!groups.has(key)) groups.set(key,{})
      groups.get(key)[kind==='normal'?'normalMap':'map'] = t
    }))
    if (results.some(r=>r.status==='rejected')) throw new Error('Incomplete surface atlas')
    return groups
  } finally {
    loader.dispose()
  }
}
