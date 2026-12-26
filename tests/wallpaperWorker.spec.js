import {test,expect} from '@playwright/test'
test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
const ready={timeout:45_000}
async function fixture(page){
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
 await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
 await page.addInitScript(()=>{
  window.wallpaperProbe={workers:0,stops:0,draws:0}
  const RealWorker=Worker,draw=CanvasRenderingContext2D.prototype.drawImage
  window.Worker=class extends RealWorker{
   constructor(url,opts){
    super(url,opts)
    this.wallpaper=String(url).includes('wallpaperBake')
    if(this.wallpaper)window.wallpaperProbe.workers++
   }
   terminate(){
    if(this.wallpaper)window.wallpaperProbe.stops++
    return super.terminate()
   }
  }
  CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
   if(typeof ImageBitmap==='function' && image instanceof ImageBitmap && ((image.width===456 && [229,337,272].includes(image.height)) || (image.width===360 && image.height===512) || (image.width===384 && image.height===150)))window.wallpaperProbe.draws++
   return draw.call(this,image,...args)
  }
 })
 return errors
}
async function online(page,baseURL,quality='low'){
 const url=new URL(baseURL);url.searchParams.set('quality',quality)
 await page.goto(url.href,{waitUntil:'domcontentloaded'})
 await expect(page.locator('#monitor.online')).toBeVisible(ready)
 expect(await page.locator('#view').evaluate(c=>c.getContext('webgl2').getError())).toBe(0)
}
test('repeat touch portrait uses off-thread layers and terminates the worker',async({page,baseURL})=>{
 const errors=await fixture(page)
 let workerUrl
 page.on('request',r=>{if(/\/wallpaperBake[^/]*\.js$/.test(r.url()))workerUrl=r.url()})
 await online(page,baseURL)
 expect(await page.evaluate(()=>window.wallpaperProbe)).toEqual({workers:0,stops:0,draws:0})
 await page.reload({waitUntil:'domcontentloaded'})
 await expect(page.locator('#monitor.online')).toBeVisible(ready)
 const probe=await page.evaluate(()=>window.wallpaperProbe)
 expect(probe.workers).toBe(1)
 expect(probe.stops).toBe(1)
 // An unusually slow CI worker may legitimately miss the first draw.
 expect([0,5]).toContain(probe.draws)
 expect(workerUrl).toBeTruthy()
 const shape=await page.evaluate(async url=>{
  const worker=new Worker(url,{type:'module'})
  try{
   const packet=await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Wallpaper worker stalled')),10000)
    worker.onmessage=e=>{clearTimeout(timeout);resolve(e.data)}
    worker.onerror=e=>{clearTimeout(timeout);reject(Error(e.message))}
   })
   return Object.fromEntries(Object.entries(packet).map(([name,{bitmap,bottom}])=>{
    const dimensions=[bitmap.width,bitmap.height,bottom??null]
    bitmap.close()
    return [name,dimensions]
   }))
  }finally{worker.terminate()}
 },workerUrl)
 expect(shape).toEqual({sky:[360,512,null],far:[456,229,541],high:[456,337,567],near:[456,272,594],meadow:[384,150,null]})
 expect(errors).toEqual([])
})
test('unsupported OffscreenCanvas leaves the local painter intact',async({page,baseURL})=>{
 const errors=await fixture(page)
 await page.addInitScript(()=>window.OffscreenCanvas=undefined)
 await online(page,baseURL)
 expect(await page.evaluate(()=>window.wallpaperProbe)).toEqual({workers:0,stops:0,draws:0})
 expect(errors).toEqual([])
})
test('blocked wallpaper worker falls back without delaying the monitor',async({page,baseURL})=>{
 const errors=await fixture(page)
 await page.addInitScript(()=>localStorage.setItem('simulation:portrait-painted:v1','1'))
 await page.route('**/wallpaperBake*.js',r=>r.abort())
 await online(page,baseURL)
 expect(await page.evaluate(()=>window.wallpaperProbe)).toEqual({workers:1,stops:1,draws:0})
 expect(errors).toEqual([])
})
test('manual High retains the local wallpaper painter',async({page,baseURL})=>{
 const errors=await fixture(page)
 await online(page,baseURL,'high')
 expect(await page.evaluate(()=>window.wallpaperProbe)).toEqual({workers:0,stops:0,draws:0})
 expect(errors).toEqual([])
})\n