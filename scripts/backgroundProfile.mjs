
import {preview} from 'vite'
import {chromium} from '@playwright/test'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const base=resolve(process.argv[2]||'.'), root=resolve('.')
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
 for(const target of [base,root,root,base]){
  const server=await preview({root:target,logLevel:'error',preview:{host:'127.0.0.1',port:4199,strictPort:true}})
  try {
   for(const quality of ['ultra-low','low'])for(const garage of [false,true]){
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
    const page=await ctx.newPage(), errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
    await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
    const cdp=await ctx.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
    await page.addInitScript(()=>{
     let hidden=false
     Object.defineProperty(document,'hidden',{get:()=>hidden,configurable:true})
     Object.defineProperty(document,'visibilityState',{get:()=>hidden?'hidden':'visible',configurable:true})
     const proto=WebGL2RenderingContext.prototype, contexts=new WeakMap()
     function state(gl){
      if(!contexts.has(gl))contexts.set(gl,{Texture:new Set(),Framebuffer:new Set(),Renderbuffer:new Set(),sizes:new Map(),draws:0})
      return contexts.get(gl)
     }
     for(const name of ['Texture','Framebuffer','Renderbuffer']){
      const create=proto['create'+name], dispose=proto['delete'+name]
      proto['create'+name]=function(...args){const obj=create.apply(this,args);if(obj)state(this)[name].add(obj);return obj}
      proto['delete'+name]=function(obj){state(this)[name].delete(obj);state(this).sizes.delete(obj);return dispose.apply(this,arguments)}
     }
     const storage=proto.texStorage2D
     proto.texStorage2D=function(target,levels,format,width,height){
      const obj=this.getParameter(target===this.TEXTURE_2D?this.TEXTURE_BINDING_2D:this.TEXTURE_BINDING_CUBE_MAP)
      if(obj)state(this).sizes.set(obj,{width,height,levels,format})
      return storage.apply(this,arguments)
     }
     const image=proto.texImage2D
     proto.texImage2D=function(target,level,format,width,height){
      if(arguments.length>=9 && level===0){
       const obj=this.getParameter(target===this.TEXTURE_2D?this.TEXTURE_BINDING_2D:this.TEXTURE_BINDING_CUBE_MAP)
       if(obj)state(this).sizes.set(obj,{width,height,levels:1,format})
      }
      return image.apply(this,arguments)
     }
     for(const name of ['renderbufferStorage','renderbufferStorageMultisample']){
      const original=proto[name]
      proto[name]=function(...args){
       const [format,width,height]=args.slice(-3),obj=this.getParameter(this.RENDERBUFFER_BINDING)
       if(obj)state(this).sizes.set(obj,{width,height,levels:1,format,samples:name.endsWith('Multisample')?args[1]:1})
       return original.apply(this,args)
      }
     }
     for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
      const original=proto[name]
      proto[name]=function(...args){state(this).draws++;return original.apply(this,args)}
     }
     window.snapshot=()=>{
      const gl=document.querySelector('#view').getContext('webgl2'),s=state(gl)
      gl.finish();return {textures:s.Texture.size,framebuffers:s.Framebuffer.size,renderbuffers:s.Renderbuffer.size,draws:s.draws,error:gl.getError(),sizes:[...s.sizes.values()].map(o=>JSON.stringify(o)).sort()}
     }
     window.visibility=(value,persisted=false)=>{
      hidden=value
      document.dispatchEvent(new Event('visibilitychange'))
      if(persisted)window.dispatchEvent(new PageTransitionEvent(value?'pagehide':'pageshow',{persisted:true}))
     }
     window.resume=async persisted=>{
      const gl=document.querySelector('#view').getContext('webgl2'),before=state(gl).draws,start=performance.now()
      window.visibility(false,persisted)
      await new Promise((done,reject)=>{
       function tick(){if(state(gl).draws>before)return done();if(performance.now()-start>10000)return reject(Error('No resume draw'));requestAnimationFrame(tick)}
       requestAnimationFrame(tick)
      })
      gl.finish()
      return performance.now()-start
     }
    })
    try{
     await page.goto('http://127.0.0.1:4199/?quality='+quality+(garage?'&view=garage':''),{waitUntil:'domcontentloaded'})
     await page.locator('#loading').waitFor({state:'hidden',timeout:90000})
     const floor=garage?'B1':'Floor 38'
     assert.equal(await page.locator('#floor').textContent(),floor)
     await page.waitForTimeout(500)
     for(const [label,delay,persisted] of [['short',250,false],['long',6500,false],['cached',250,true]]){
      const before=await page.evaluate(()=>window.snapshot())
      await page.evaluate(p=>window.visibility(true,p),persisted)
      const paused=await page.evaluate(()=>window.snapshot())
      await page.waitForTimeout(delay)
      const hidden=await page.evaluate(()=>window.snapshot())
      assert.equal(hidden.draws,paused.draws,'Render while hidden')
      const resumeMs=await page.evaluate(p=>window.resume(p),persisted)
      await page.waitForTimeout(200)
      const after=await page.evaluate(()=>window.snapshot())
      assert.equal(after.error,0)
      assert.ok(after.draws>hidden.draws)
      assert.equal(await page.locator('#floor').textContent(),floor)
      assert.equal(await page.locator('#quality').inputValue(),quality)
      assert.deepEqual(errors,[])
      const removed=[...before.sizes]
      for(const item of hidden.sizes){const i=removed.indexOf(item);if(i!==-1)removed.splice(i,1)}
      delete before.sizes;delete hidden.sizes;delete after.sizes
      console.log(JSON.stringify({revision:target===base?'old':'new',quality,garage,label,before,hidden,after,resumeMs,removed:removed.map(JSON.parse)}))
     }
    }finally{await ctx.close()}
   }
  }finally{await new Promise((yes,no)=>server.httpServer.close(e=>e?no(e):yes()))}
 }
}finally{await browser.close()}
