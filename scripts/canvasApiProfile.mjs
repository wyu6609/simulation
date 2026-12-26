
import {preview} from 'vite'
import {chromium} from '@playwright/test'
import {resolve} from 'node:path'
const target=resolve(process.argv[2]||'.')
const server=await preview({root:target,logLevel:'error',preview:{host:'127.0.0.1',port:4199,strictPort:true}})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
 for(const mask of ['none','roundRect','decode','fonts']){
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
  const page=await ctx.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
  await page.addInitScript(mask=>{
   if(mask==='roundRect')Object.defineProperty(CanvasRenderingContext2D.prototype,'roundRect',{value:undefined,configurable:true})
   if(mask==='decode')Object.defineProperty(HTMLImageElement.prototype,'decode',{value:undefined,configurable:true})
   if(mask==='fonts')Object.defineProperty(document,'fonts',{value:undefined,configurable:true})
  },mask)
  const start=Date.now()
  await page.goto('http://127.0.0.1:4199/?quality=ultra-low',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>document.querySelector('#monitor')?.classList.contains('online') ||
   document.querySelector('#loading [role=progressbar]')?.hidden,{},{timeout:30000})
  const report=await page.evaluate(()=>({online:document.querySelector('#monitor').classList.contains('online'),
    stage:document.querySelector('#loadingStage').textContent}))
  console.log(JSON.stringify({mask,...report,ms:Date.now()-start,errors}))
  await ctx.close()
 }
}finally{await browser.close();await new Promise((yes,no)=>server.httpServer.close(e=>e?no(e):yes()))}
