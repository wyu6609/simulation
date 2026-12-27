// Compare first one-time seat index construction under identical browser settings.
import {chromium} from '@playwright/test'
import {build,preview} from 'vite'
import {resolve} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const roots=[resolve(process.argv[2]),resolve('.')],servers=[],dirs=[]
const probe={name:'desk-index-timing',transform(code,id){
  if(!id.endsWith('/src/deskSeat.js'))return
  if(!code.includes('if (!batch.seated) {')||!code.includes('registerVariants(mesh,full,batch.seated,batch.swivel)'))throw Error('Missing timing markers')
  return code.replace('if (!batch.seated) {','if (!batch.seated) { const started=performance.now();')
    .replace('registerVariants(mesh,full,batch.seated,batch.swivel)','registerVariants(mesh,full,batch.seated,batch.swivel); (window.seatIndexMs ??= []).push(performance.now()-started)')
}}
let browser
try{
 for(let i=0;i<2;i++){
  const outDir=mkdtempSync(resolve(tmpdir(),'seat-index-profile-'));dirs.push(outDir)
  await build({root:roots[i],logLevel:'error',plugins:[probe],build:{outDir,emptyOutDir:true}})
  servers.push(await preview({root:roots[i],configFile:false,build:{outDir},preview:{port:4290+i,strictPort:true,host:'127.0.0.1'}}))
 }
 browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
 for(const rate of [4,8]){
  for(const i of [0,1,1,0,1,0,0,1]){
   const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
   const page=await context.newPage(),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.route('https://yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Local profile</title>'}))
   await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
   const cdp=await context.newCDPSession(page)
   await cdp.send('Emulation.setCPUThrottlingRate',{rate})
   await page.goto('http://127.0.0.1:'+(4290+i)+'/?quality=low',{waitUntil:'domcontentloaded'})
   await page.locator('#loading.done').waitFor({state:'attached',timeout:90000})
   await page.waitForFunction(()=>window.seatIndexMs?.length===3,null,{timeout:20000})
   const result=await page.evaluate(()=>({ready:performance.now(),seat:window.seatIndexMs,total:window.seatIndexMs.reduce((a,b)=>a+b,0),gl:document.querySelector('#view').getContext('webgl2').getError()}))
   assert.equal(result.gl,0);assert.deepEqual(errors,[])
   console.log(JSON.stringify({candidate:!!i,rate,...result}))
   await context.close()
  }
 }
}finally{await browser?.close();for(const s of servers)await new Promise(r=>s.httpServer.close(r));for(const dir of dirs)rmSync(dir,{recursive:true,force:true})}
