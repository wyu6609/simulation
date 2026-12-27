// ABBA production builds with only the first portrait paint instrumented.
// npm run build is still run separately for the uninstrumented release.
import {chromium} from '@playwright/test'
import {build,preview} from 'vite'
import {resolve} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const roots=[resolve(process.argv[2]),resolve('.')],servers=[],dirs=[]
const probe={name:'portrait-wallpaper-timing',transform(code,id){
  if(!id.endsWith('/src/displays.js'))return
  const marker=code.match(/refreshClock = wallpaper\([^\n]*\)/)?.[0]
  if(!marker)throw Error('Missing wallpaper first draw marker')
  if(code.includes('const prepared = takeWallpaper()'))code=code.replace('const prepared = takeWallpaper()','const wallStart=performance.now(); const prepared = takeWallpaper()')
  else code=code.replace(marker,'const wallStart=performance.now(); '+marker)
  return code.replace(marker,marker+'; window.wallpaperMs=performance.now()-wallStart; window.wallpaperSource=typeof prepared==="undefined" ? "generated" : prepared ? "worker" : "generated"')
}}
let browser
try{
 for(let i=0;i<2;i++){
  const outDir=mkdtempSync(resolve(tmpdir(),'wallpaper-profile-'));dirs.push(outDir)
  await build({root:roots[i],logLevel:'error',plugins:[probe],build:{outDir,emptyOutDir:true}})
  servers.push(await preview({root:roots[i],configFile:false,build:{outDir},preview:{port:4290+i,strictPort:true,host:'127.0.0.1'}}))
 }
 browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
 for(const {speed,rate,landscape} of [{speed:500000,rate:4,landscape:false},{speed:150000,rate:4,landscape:false},{speed:500000,rate:8,landscape:true}]){
  for(const i of [0,1,1,0]){
   const context=await browser.newContext({viewport:landscape?{width:844,height:390}:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
   const page=await context.newPage(),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>{
    const original=window.fetch
    window.fetch=function(input,...args){
     const url=typeof input==='string'?input:input?.url
     if(url?.startsWith('https://api.open-meteo.com/'))return Promise.resolve(new Response(JSON.stringify({current:{weather_code:0,temperature_2m:60,cloud_cover:10}}),{headers:{'Content-Type':'application/json'}}))
     return original.call(this,input,...args)
    }
   })
   const cdp=await context.newCDPSession(page)
   await cdp.send('Emulation.setCPUThrottlingRate',{rate})
   await cdp.send('Network.enable')
   await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:speed,uploadThroughput:250000})
   for(const warm of [false,true]){
    await page.goto('http://127.0.0.1:'+(4290+i)+'/?quality=low',{waitUntil:'domcontentloaded'})
    await page.locator('#loading.done').waitFor({state:'attached',timeout:90000})
    const result=await page.evaluate(()=>{
     const entries=performance.getEntriesByType('resource'),worker=entries.filter(e=>/wallpaperBake.*\.js/.test(e.name))
     return {ready:performance.now(),wallpaperMs:window.wallpaperMs,source:window.wallpaperSource,totalTransfer:entries.reduce((sum,e)=>sum+e.transferSize,0),worker:worker.map(e=>({transfer:e.transferSize,end:e.responseEnd})),gl:document.querySelector('#view').getContext('webgl2').getError()}
    })
    assert.equal(result.gl,0);assert.deepEqual(errors,[])
    console.log(JSON.stringify({candidate:!!i,speed,rate,landscape,warm,...result}))
    if(!warm)await page.waitForTimeout(2000)
   }
   await context.close()
  }
 }
}finally{await browser?.close();for(const s of servers)await new Promise(r=>s.httpServer.close(r));for(const dir of dirs)rmSync(dir,{recursive:true,force:true})}
