// Compare the worker's five final canvases to the same engine's local painter.
import {createServer} from 'vite'
import {chromium,webkit,firefox} from '@playwright/test'
import assert from 'node:assert/strict'
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:4199,strictPort:true,hmr:false},plugins:[{
 name:'wallpaper-pixel-test',configureServer(server){server.middlewares.use((req,res,next)=>{
  if(req.url!=='/__wallpaper-pixels.html')return next()
  res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Wallpaper comparison</title>')
 })}
}]})
await server.listen()
try {
 for(const [name,engine] of Object.entries({chromium,webkit,firefox})){
  const browser=await engine.launch()
  try {
   const page=await browser.newPage()
   await page.goto('http://127.0.0.1:4199/__wallpaper-pixels.html')
   const report=await page.evaluate(async()=>{
    const {createWallpaperLayers}=await import('/src/wallpaperArt.js')
    const {restoreWallpaper}=await import('/src/wallpaperWorker.js')
    if(typeof OffscreenCanvas!=='function')return {unsupported:true}
    const local=createWallpaperLayers()
    const worker=new Worker('/src/wallpaperBake.worker.js',{type:'module'})
    let packet
    try {
     packet=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Wallpaper worker timeout')),10000)
      worker.onmessage=e=>{clearTimeout(timer);resolve(e.data)}
      worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message))}
     })
    } finally {worker.terminate()}
    const remote=restoreWallpaper(packet),diffs={}
    if(!remote)throw Error('Worker output was not restored')
    for(const name of Object.keys(local)){
     const a=local[name].canvas??local[name],b=remote[name].canvas??remote[name]
     const p=a.getContext('2d').getImageData(0,0,a.width,a.height).data,q=b.getContext('2d').getImageData(0,0,b.width,b.height).data
     let changed=0,maxPremul=0,alphaChanged=0,alphaMax=0,sum=0
     for(let i=0;i<p.length;i++){
      if(p[i]!==q[i])changed++
      if(i%4===3){if(p[i]!==q[i])alphaChanged++;alphaMax=Math.max(alphaMax,Math.abs(p[i]-q[i]));continue}
      const d=Math.abs(p[i]*p[i|3]-q[i]*q[i|3])/255
      maxPremul=Math.max(maxPremul,d);sum+=d
     }
     diffs[name]={changed,bytes:p.length,maxPremul,meanPremul:sum/p.length,alphaChanged,alphaMax}
    }
    return {diffs}
   })
   console.log(JSON.stringify({engine:name,...report}))
   if(!report.unsupported)for(const result of Object.values(report.diffs)){
    assert.ok(result.alphaMax<=2,'Worker alpha raster differs')
    assert.ok(result.maxPremul<=3,'Worker visible raster differs')
   }
  } finally {await browser.close()}
 }
} finally {await server.close()}\n