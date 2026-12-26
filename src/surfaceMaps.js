import * as THREE from 'three'
import { optionalAsset } from './optionalAsset.js'

// Prebaked textures are optional. Tests, devices without block compression
// and offline clients with missing assets can regenerate the same patterns.
const packed = new Map()
export const surfaceMaps = (key, fallback) => packed.get(key) ?? fallback()

export function addSurface(groups,key,kind,t) {
  t.name = key+'-'+kind
  t.anisotropy = key==='walnut' ? 8 : key==='shore' ? 1 : 4
  if (key!=='walnut' && key!=='transit') t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (!groups.has(key)) groups.set(key,{})
  groups.get(key)[kind==='normal'?'normalMap':'map'] = t
}

// One JSON line, then complete mip chains. ETC2 RGB uses 8-byte blocks;
// ETC2 RGBA, ASTC and BC7 use 16. Views share the decompressed storage.
export function unpackSurfaces(bytes,format) {
  const end = bytes.indexOf(10)
  const manifest = JSON.parse(new TextDecoder().decode(bytes.subarray(0,end)))
  const groups = new Map()
  let offset = end+1
  for (const [name,width,height,levels,transfer,alpha] of manifest) {
    if (format==='etc2' && typeof alpha!=='boolean') throw Error('Invalid ETC2 alpha flag')
    const textureFormat = format==='etc2' ? alpha ? THREE.RGBA_ETC2_EAC_Format : THREE.RGB_ETC2_Format : format
    const blockBytes = textureFormat===THREE.RGB_ETC2_Format ? 8 : 16
    const mips = []
    for (let i=0;i<levels;i++) {
      const w = Math.max(1,width>>i), h = Math.max(1,height>>i)
      const size = blockBytes*Math.ceil(w/4)*Math.ceil(h/4)
      mips.push({width:w,height:h,data:bytes.subarray(offset,offset+size)})
      offset += size
    }
    const texture = new THREE.CompressedTexture(mips,width,height,textureFormat)
    texture.colorSpace = transfer===2 ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace
    texture.needsUpdate = true
    const [key,kind] = name.split('-')
    addSurface(groups,key,kind,texture)
  }
  if (offset!==bytes.length) throw Error('Incomplete surface atlas')
  return groups
}

async function nativeBundle({url,size},format,progress,signal) {
  const response = await fetch(url,{signal})
  if (!response.ok) throw Error('Missing surface bundle')
  let stream = response.body, received = 0
  if (typeof TransformStream==='function') {
    stream = stream.pipeThrough(new TransformStream({transform(chunk,controller) {
      received += chunk.length
      progress(Math.floor(18*Math.min(1,received/size))/20)
      controller.enqueue(chunk)
    }}))
  }
  const raw = stream.pipeThrough(new DecompressionStream('gzip'))
  return unpackSurfaces(new Uint8Array(await new Response(raw).arrayBuffer()),format)
}

export async function loadSurfaces(renderer, onProgress) {
  if (!['WEBGL_compressed_texture_astc','EXT_texture_compression_bptc',
    'WEBGL_compressed_texture_etc','WEBGL_compressed_texture_s3tc'].some(s=>renderer.extensions.has(s))) {
    onProgress?.(1)
    return
  }
  // Pick the same native GPU format as Three's UASTC transcoder. Only
  // request the selected bundle. Older clients retain the KTX2 fallback.
  const bundles = import.meta.surfaceBundles
  const astc = renderer.extensions.has('WEBGL_compressed_texture_astc')
  const bc7 = !astc && renderer.extensions.has('EXT_texture_compression_bptc')
  const etc2 = !astc && !bc7 && renderer.extensions.has('WEBGL_compressed_texture_etc')
  const atlas = bundles && (astc ? bundles.astc : bc7 ? bundles.bc7 : etc2 ? bundles.etc2 : null)
  let floor = 0
  try {
    const groups = await optionalAsset(async signal => {
      if (atlas && typeof DecompressionStream==='function') {
        try {
          const format = astc ? THREE.RGBA_ASTC_4x4_Format : bc7 ? THREE.RGBA_BPTC_Format : 'etc2'
          return await nativeBundle(atlas,format,f=>{
            if (signal.aborted || f<=floor) return
            floor = f
            onProgress?.(f)
          },signal)
        } catch (error) {
          if (signal.aborted) throw error
          console.warn('Using KTX2 fallback',error)
        }
      }
      if (typeof Worker!=='function' || typeof WebAssembly!=='object' || signal.aborted) return new Map()
      // Start transfers alongside the decoder, using the same deadline.
      const reader = import('./readSurfaces.js')
      const assets = import.meta.glob('./materials/*.ktx2', {query:'?url',import:'default',eager:true})
      const files = Object.entries(assets)
      let finished = 0
      const advance = () => {
        if (!signal.aborted) onProgress?.(floor + (1-floor)*++finished / (2*files.length+1))
      }
      const pending = files.map(([path,url]) => ({
        path,
        data:fetch(url,{signal,priority:'low'})
          .then(r => r.ok ? r.arrayBuffer() : null).catch(()=>null).finally(advance),
      }))
      const { readSurfaces } = await reader
      if (signal.aborted) return new Map()
      return readSurfaces(renderer,pending,advance,signal)
    },12_000,groups=>{
      for (const maps of groups.values()) for (const texture of Object.values(maps)) texture.dispose()
    })
    for (const [key,maps] of groups) packed.set(key,maps)
  } catch (error) {
    console.warn('Using local material generators',error)
  } finally {
    onProgress?.(1)
  }
}

// A single tiled lookup for every plaza, entrance and dock surface. Stone
// grain and mineral patches occupy RG, wood fibres B and metal patina A.
export function createShoreMaps() {
  const size = 256, pixels = new Uint8Array(size*size*4)
  let seed = 5487
  function noise() {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0
    return seed/4294967296-.5
  }
  const bands = Float32Array.from({length:size},noise)
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const x = i*Math.PI*2/size, y = j*Math.PI*2/size
    const k = (i+j*size)*4
    const vein = Math.sin(x*3+Math.sin(y*2))+Math.cos(4*y+Math.sin(2*x))
    const fibre = (i+Math.round(1.7*Math.sin(y*2)+Math.sin(x*3))) & 255
    pixels[k] = 128+noise()*156+vein*17
    pixels[k+1] = 128+vein*39+noise()*55
    pixels[k+2] = 128+148*bands[fibre]+noise()*36+21*Math.sin(28*x+Math.sin(y))
    pixels[k+3] = 128+noise()*106+vein*21
  }
  const map = new THREE.DataTexture(pixels,size,size)
  map.name = 'shore-atlas'
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return { map }
}
