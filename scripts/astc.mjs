import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { compileFunction } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'

// Three ships the Basis factory as a classic worker script within an ESM
// package. Load that exact installed factory on the build host only.
export async function packSurfaces(folder, kind) {
  const require = createRequire(import.meta.url)
  const script = require.resolve('three/addons/libs/basis/basis_transcoder.js')
  const factory = compileFunction(readFileSync(script,'utf8')+'\nreturn BASIS', ['require','__dirname'])
  const basis = await factory(require,dirname(script))({wasmBinary:readFileSync(script.replace(/js$/,'wasm'))})
  basis.initializeBasis()
  const formats = KTX2Loader.TranscoderFormat
  if (!['astc','bc7','etc2'].includes(kind)) throw Error('Unknown surface format '+kind)
  const manifest = [], blocks = []
  for (const name of readdirSync(folder).filter(n=>n.endsWith('.ktx2')).sort()) {
    const file = new basis.KTX2File(new Uint8Array(readFileSync(join(folder,name))))
    try {
      if (!file.isValid() || !file.isUASTC() || !file.startTranscoding()) throw Error('Invalid UASTC asset '+name)
      // The apartment uses straight-alpha, BT.709, 2D maps. Keep the
      // original transfer function and every authored mip, down to 1x1.
      const levels = file.getLevels()
      const alpha = !!file.getHasAlpha()
      const format = formats[kind==='astc' ? 'ASTC_4x4' : kind==='bc7' ? 'BC7_M5' : alpha ? 'ETC2' : 'ETC1']
      const entry = [name.slice(0,-5),file.getWidth(),file.getHeight(),levels,file.getDFDTransferFunc()]
      if (kind==='etc2') entry.push(alpha)
      manifest.push(entry)
      for (let i=0;i<levels;i++) {
        const block = new Uint8Array(file.getImageTranscodedSizeInBytes(i,0,0,format))
        if (!file.transcodeImage(block,i,0,0,format,0,-1,-1)) throw Error('Surface transcoding failed for '+name)
        blocks.push(block)
      }
    } finally {
      file.close()
      file.delete()
    }
  }
  const json = JSON.stringify(manifest)
  const header = json.padEnd(Math.ceil((json.length+1)/16)*16-1)+'\n'
  const archive = gzipSync(Buffer.concat([Buffer.from(header),...blocks]),{level:9})
  archive[9] = 255 // Omit the host OS from the gzip header for Windows/Linux parity.
  return archive
}

// Rollup resolves the fingerprinted URL relative to the importing chunk.
// Nothing is written to the source tree. Development uses the KTX2 path.
export function nativeSurfaces() {
  return {
    name:'apartment-surfaces', apply:'build', enforce:'pre',
    async transform(code,id) {
      if (!id.endsWith('/src/surfaceMaps.js')) return
      const bundles = []
      for (const kind of ['astc','bc7','etc2']) {
        const source = await packSurfaces(join(dirname(id),'materials'),kind)
        const ref = this.emitFile({ type:'asset',name:'surfaces.'+kind,source })
        bundles.push(kind+':{url:import.meta.ROLLUP_FILE_URL_'+ref+',size:'+source.length+'}')
      }
      return code.replace('import.meta.surfaceBundles','{'+bundles.join(',')+'}')
    },
  }
}
