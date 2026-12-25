import * as THREE from 'three'

// Prebaked textures are optional. Tests, devices without block compression
// and offline clients with missing assets can regenerate the same patterns.
const packed = new Map()
export const surfaceMaps = (key, fallback) => packed.get(key) ?? fallback()

export async function loadSurfaces(renderer) {
  if (!['WEBGL_compressed_texture_astc','EXT_texture_compression_bptc',
    'WEBGL_compressed_texture_etc','WEBGL_compressed_texture_s3tc'].some(s=>renderer.extensions.has(s))) return
  try {
    const { readSurfaces } = await import('./readSurfaces.js')
    for (const [key, maps] of await readSurfaces(renderer)) packed.set(key,maps)
  } catch (error) {
    console.warn('Using local material generators',error)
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
