
import {chromium,webkit,firefox} from '@playwright/test'
import {roundedRect} from '../src/canvasCompat.js'
import assert from 'node:assert/strict'
for(const [name,engine] of Object.entries({chromium,webkit,firefox})){
 const browser=await engine.launch()
 try{
  const page=await browser.newPage()
  const result=await page.evaluate(source=>{
   const rounded=Function('return '+source)(),shapes=[[0,0,512,256,13],[7,7,498,242,10],[5,3,43.6,42,6],[120,4,8,8,4],[134,4,8,8,1.5]]
   function paint(fallback){
    const c=document.createElement('canvas');c.width=1024;c.height=512
    const ctx=c.getContext('2d');ctx.scale(2,2)
    if(fallback)Object.defineProperty(ctx,'roundRect',{value:undefined})
    for(const [x,y,w,h,r] of shapes){
     ctx.beginPath();rounded(ctx,x,y,w,h,r);ctx.strokeStyle='#1856a8';ctx.lineWidth=2;ctx.stroke()
    }
    return ctx.getImageData(0,0,c.width,c.height).data
   }
   const native=paint(false),fallback=paint(true)
   let changed=0,max=0,sum=0
   for(let i=0;i<native.length;i+=4){
    let d=0;for(let j=0;j<4;j++)d=Math.max(d,Math.abs(native[i+j]-fallback[i+j]))
    if(d)changed++;max=Math.max(max,d);sum+=d
   }
   return {changed,max,mean:sum/(native.length/4),pixels:native.length/4}
  },roundedRect.toString())
  console.log(JSON.stringify({name,...result}))
  assert.ok(result.changed/result.pixels<.005)
 }finally{await browser.close()}
}
