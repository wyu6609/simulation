// Use a Basis Universal CLI with KTX2 support (or set BASISU to its path).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { drawTransitSigns } from '../src/sky/transitSigns.js'
import { SRGBColorSpace } from 'three'
import { createWalnutMaps } from '../src/floor.js'
import { createTileMaps } from '../src/furnitureMaterial.js'
import { createGraniteMaps } from '../src/interior.js'
import { createCompanionMaps } from '../src/companionSurface.js'
import { createHairMaps } from '../src/companionHair.js'
import { createShoreMaps } from '../src/surfaceMaps.js'

const dir = mkdtempSync(join(tmpdir(),'simulation-maps-'))
mkdirSync('src/materials',{recursive:true})
function bake(texture) {
  const { data, width, height } = texture.image
  const channels = data.length/(width*height)
  const tga = Buffer.alloc(18+width*height*4)
  tga[2] = 2
  tga.writeUInt16LE(width,12)
  tga.writeUInt16LE(height,14)
  tga[16] = 32
  tga[17] = 40
  for (let i=0,j=18;i<data.length;i+=channels,j+=4) {
    tga[j] = data[i+(channels===1 ? 0 : 2)]
    tga[j+1] = data[i+(channels===1 ? 0 : 1)]
    tga[j+2] = data[i]
    tga[j+3] = channels===1 ? 255 : data[i+3]
  }
  const input = join(dir,texture.name+'.tga')
  writeFileSync(input,tga)
  execFileSync(process.env.BASISU || 'basisu', [
    '-ktx2','-uastc','-uastc_level','2','-mipmap',
    ...(texture.colorSpace===SRGBColorSpace ? [] : ['-linear']),
    '-file',input,'-output_file','src/materials/'+texture.name+'.ktx2',
  ],{stdio:'inherit'})
}
try {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
  try {
    const page = await browser.newPage()
    const source = await page.evaluate(`(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 1024
      canvas.height = 512
      const ctx = canvas.getContext('2d')
      ctx.translate(0,512)
      ctx.scale(1,-1);
      (${drawTransitSigns.toString()})(canvas)
      const pixels = ctx.getImageData(0,0,1024,512).data
      const chunks = []
      for(let i=0;i<pixels.length;i+=8192) chunks.push(String.fromCharCode(...pixels.subarray(i,i+8192)))
      return btoa(chunks.join(''))
    })()`)
    bake({name:'transit-signs',colorSpace:SRGBColorSpace,image:{width:1024,height:512,data:Buffer.from(source,'base64')}})
  } finally {
    await browser.close()
  }
  for (const make of [createWalnutMaps,createGraniteMaps,createTileMaps,createShoreMaps,createCompanionMaps,createHairMaps])
    Object.values(make()).forEach(bake)
} finally {
  rmSync(dir,{recursive:true,force:true})
}
