import {test,expect} from '@playwright/test'
import { wakeDesk } from './wakeDesk.js'
import {etcOnly} from './etcOnly.js'

for(const fallback of [false,true])test('ETC2-only '+(fallback?'native bundle failure falls back to KTX2':'startup uses the native compressed bundle'),async({page})=>{
 const available=await page.evaluate(()=>{
  const gl=document.createElement('canvas').getContext('webgl2')
  return !!gl?.getExtension('WEBGL_compressed_texture_etc')&&typeof DecompressionStream==='function'
 })
 test.skip(!available,'Host does not expose ETC2 and gzip streaming')
 await page.addInitScript(etcOnly)
 const failures=[],requests=[]
 page.on('pageerror',e=>failures.push(e.message))
 page.on('request',r=>requests.push(r.url()))
 await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
 await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
 if(fallback)await page.route('**/*.etc2',r=>r.fulfill({status:404,body:'missing'}))
 await page.goto('./?quality=low',{waitUntil:'domcontentloaded'})
 await wakeDesk(page,{timeout:90000})
 expect(requests.filter(u=>u.endsWith('.etc2'))).toHaveLength(1)
 expect(requests.some(u=>/basis_transcoder.*\.wasm/.test(u))).toBe(fallback)
 expect(requests.some(u=>u.endsWith('.ktx2'))).toBe(fallback)
 const state=await page.locator('#view').evaluate(c=>{
  const gl=c.getContext('webgl2')
  return {error:gl.getError(),lost:gl.isContextLost(),uploads:window.etcUploads}
 })
 expect(state.error).toBe(0)
 expect(state.lost).toBe(false)
 // ETC2 RGB and ETC2 RGBA/EAC, linear or sRGB variants of each.
 expect((state.uploads[0x9274]||0)+(state.uploads[0x9275]||0)).toBeGreaterThan(0)
 expect((state.uploads[0x9278]||0)+(state.uploads[0x9279]||0)).toBeGreaterThan(0)
 expect(failures).toEqual([])
})
