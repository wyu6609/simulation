import {chromium} from 'playwright'
import {preview} from 'vite'
import {resolve} from 'node:path'
import {etcOnly} from '../tests/etcOnly.js'
const roots=[resolve(process.argv[2]),resolve('.')]
const servers=[]
let browser
try {
 for(let i=0;i<2;i++)servers.push(await preview({root:roots[i],configFile:false,preview:{port:4290+i,strictPort:true,host:'127.0.0.1'}}))
 browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
 for(const i of [0,1,1,0,0,1,1,0]){
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  const page=await context.newPage()
  await page.addInitScript(etcOnly)
  const cdp=await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:500000,uploadThroughput:250000})
  const errors=[],warnings=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='warning'&&/fallback|local material/.test(m.text()))warnings.push(m.text())})
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
  await page.goto('http://127.0.0.1:'+(4290+i)+'/?quality=low',{waitUntil:'domcontentloaded'})
  await page.locator('#loading.done').waitFor({state:'attached',timeout:90000})
  const result=await page.evaluate(()=>{
    const all=performance.getEntriesByType('resource').filter(e=>/surfaces-.*\.etc2|\.ktx2|basis_transcoder|readSurfaces/.test(e.name))
    const g=document.querySelector('#view').getContext('webgl2')
    return {ready:performance.now(),etc:!!g.getExtension('WEBGL_compressed_texture_etc'),gl:g.getError(),lost:g.isContextLost(),assets:all.length,transfer:all.reduce((n,e)=>n+e.transferSize,0),end:Math.max(...all.map(e=>e.responseEnd)),formats:window.etcUploads}
  })
  console.log(JSON.stringify({candidate:!!i,...result,errors,warnings}))
  await context.close()
 }
}finally{await browser?.close();for(const s of servers)await new Promise(r=>s.httpServer.close(r))}
