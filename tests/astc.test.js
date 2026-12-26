import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readdirSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { read, KHR_DF_TRANSFER_SRGB } from 'three/addons/libs/ktx-parse.module.js'
import { SRGBColorSpace, LinearSRGBColorSpace, RGBA_ASTC_4x4_Format, RGBA_BPTC_Format, RGB_ETC2_Format, RGBA_ETC2_EAC_Format } from 'three'
import { packSurfaces } from '../scripts/astc.mjs'
import { unpackSurfaces } from '../src/surfaceMaps.js'

for (const [kind,format] of [['astc',RGBA_ASTC_4x4_Format],['bc7',RGBA_BPTC_Format],['etc2','etc2']])
test('the native '+kind+' bundle preserves every source map, color space and mip', async () => {
  const root = new URL('../src/materials/',import.meta.url)
  const files = readdirSync(root).filter(name=>name.endsWith('.ktx2'))
  const archive = await packSurfaces(fileURLToPath(root),kind)
  const data = gunzipSync(archive)
  const maps = unpackSurfaces(data,format)
  assert.throws(()=>unpackSurfaces(data.subarray(0,-1),format),/Incomplete surface/)
  for (const name of files) {
    const source = read(readFileSync(new URL(name,root)))
    const [key,kind] = name.slice(0,-5).split('-')
    const texture = maps.get(key)[kind==='normal'?'normalMap':'map']
    // UASTC channel 3 is RGBA; channel 0 is RGB. Match the fallback worker.
    const expectedFormat = format==='etc2' ? source.dataFormatDescriptor[0].samples[0].channelType===3 ? RGBA_ETC2_EAC_Format : RGB_ETC2_Format : format
    assert.equal(texture.format,expectedFormat)
    assert.equal(texture.name+'.ktx2',name)
    const dfd = source.dataFormatDescriptor[0]
    assert.equal(dfd.flags,0)
    assert.equal(texture.colorSpace,dfd.transferFunction===KHR_DF_TRANSFER_SRGB ? SRGBColorSpace : LinearSRGBColorSpace)
    assert.equal(texture.mipmaps.length,source.levels.length)
    for (const [i,mip] of texture.mipmaps.entries()) {
      assert.equal(mip.width,Math.max(1,source.pixelWidth>>i))
      assert.equal(mip.height,Math.max(1,source.pixelHeight>>i))
      assert.equal(mip.data.byteLength,source.levels[i].uncompressedByteLength / (expectedFormat===RGB_ETC2_Format ? 2 : 1))
    }
  }
})
