import * as THREE from 'three'
import { addSurface } from './surfaceMaps.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import decoder from 'three/addons/libs/basis/basis_transcoder.js?url'
import wasm from 'three/addons/libs/basis/basis_transcoder.wasm?url'

// Let Vite hash the decoder files and keep all requests relative to the
// application base, including deployments in /simulation/.
export async function readSurfaces(renderer, pending, advance, signal) {
  const manager = new THREE.LoadingManager()
  manager.setURLModifier(url => url === 'basis_transcoder.js' ? decoder :
    url === 'basis_transcoder.wasm' ? wasm : url)
  const loader = new KTX2Loader(manager).setWorkerLimit(1).detectSupport(renderer)
  const groups = new Map(), failed = new Set()
  let rejectAbort
  const aborted = new Promise((_,reject)=>{ rejectAbort = reject })
  const cancel = () => {
    manager.abort?.()
    rejectAbort(Error('Texture decoder cancelled'))
  }
  signal?.addEventListener('abort',cancel,{once:true})
  try {
    // Start the WASM and wrapper now, without waiting for a texture to
    // finish downloading. Keep one worker so phones only compile it once.
    const ready = loader.init()
    // Three creates its worker URL in the asynchronous init handler.
    // On browsers without AbortSignal.any the download may finish late.
    ready.then(()=>{
      if (signal?.aborted && loader.workerSourceURL) URL.revokeObjectURL(loader.workerSourceURL)
    },()=>{})
    if (signal?.aborted) cancel()
    await Promise.race([aborted,Promise.all(pending.map(async ({path,data})=>{
      const [key,kind] = path.split('/').pop().split('.')[0].split('-')
      try {
        const [buffer] = await Promise.all([data,ready])
        if (!buffer || signal?.aborted) return failed.add(key)
        const t = await new Promise((resolve,reject)=>loader.parse(buffer,texture=>{
          if (signal?.aborted) { texture.dispose(); reject(Error('Texture decoder cancelled')) }
          else resolve(texture)
        },reject))
        if (signal?.aborted) t.dispose()
        else addSurface(groups,key,kind,t)
      } catch {
        failed.add(key)
      } finally {
        advance()
      }
    }))])
    // Regenerate only incomplete groups. Keep albedo and normal maps
    // together, and discard their unused counterpart if one is missing.
    for (const key of failed) {
      for (const texture of Object.values(groups.get(key) ?? {})) texture.dispose()
      groups.delete(key)
    }
    if (failed.size) console.warn('Using local material generators for', ...failed)
    return groups
  } catch(error) {
    for (const maps of groups.values()) for (const texture of Object.values(maps)) texture.dispose()
    groups.clear()
    throw error
  } finally {
    signal?.removeEventListener('abort',cancel)
    loader.dispose()
  }
}
