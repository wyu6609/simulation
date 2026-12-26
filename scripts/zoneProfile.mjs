import {measure} from './stress.mjs'

// Train the desk with deterministic slow callback intervals, then allow
// standing to recover on a fast clock. Record the first frame after reseating
// before timing a real wall-clock pan. This is not a physical device benchmark.
export async function measureZones(page,quality,throttle) {
  const report=()=>page.evaluate(()=>{
    const {renderer,game,scale}=window.measure
    return {scale,walking:game.state.walking,buffer:[renderer.domElement.width,renderer.domElement.height]}
  })
  const advance=({ms,count,panning=false,pan=0})=>{
    const {step,game}=window.measure
    const yaw=game.state.player.yaw
    window.measure.panning=panning
    try{
      for(let i=0;i<count;i++) {
        game.state.player.yaw=yaw+pan*Math.sin(i*2*Math.PI/32)
        step(ms)
      }
    }finally{
      game.state.player.yaw=yaw
      window.measure.panning=false
    }
  }
  await page.waitForSelector('#monitor.online')
  for(const [width,height] of [[390,844],[844,390]]){
    if(width===844)await page.reload({waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.measure)
    await page.setViewportSize({width,height})
    await page.waitForFunction(w=>document.getElementById('view').clientWidth===w,width)
    await page.evaluate(advance,{ms:65,count:80,panning:true,pan:.85})
    const trained=await report()
    await page.locator('#pose').click()
    await page.evaluate(advance,{ms:33,count:1})
    const stood=await report()
    await page.evaluate(advance,{ms:1000/60,count:300})
    const walked=await report()
    await page.locator('#pose').click()
    await page.evaluate(advance,{ms:33,count:1})
    const returned=await report()
    if(trained.walking||!stood.walking||!walked.walking||returned.walking)throw Error('Unexpected desk pose')
    const pan=await page.evaluate(measure,{count:48,pan:.85,pose:null,hide:false,cycles:3,adaptive:true})
    console.log(JSON.stringify({quality,throttle,width,trained,stood,walked,returned,pan}))
  }
}
