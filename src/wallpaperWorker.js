import {canvasLayer} from './wallpaperArt.js'

const layout={sky:[360,512],far:[456,229,541],high:[456,337,567],near:[456,272,594],meadow:[384,150]}
const visitKey='simulation:portrait-painted:v1'

function release(packet) {
  if(packet)for(const layer of Object.values(packet))layer?.bitmap?.close?.()
}

export function restoreWallpaper(packet) {
  if(!packet)return null
  try {
    const layers={}
    for(const [name,[w,h,bottom]] of Object.entries(layout)){
      const layer=packet[name]
      if(layer?.bitmap?.width!==w || layer.bitmap.height!==h || layer.bottom!==bottom)return null
      const ctx=canvasLayer(w,h)
      ctx.drawImage(layer.bitmap,0,0)
      layers[name]=bottom ? {canvas:ctx.canvas,bottom} : ctx.canvas
    }
    return layers
  } catch { return null }
  finally { release(packet) }
}

// Optional repeat-visit off-thread paint. A cold start never adds a worker
// request alongside critical material downloads. The first real portrait
// draw records eligibility; denied storage and older APIs simply paint locally.
export function prepareWallpaper(enabled, storage) {
  if(!enabled || typeof Worker!=='function' || typeof OffscreenCanvas!=='function')return ()=>null
  try {
    storage??=globalThis.localStorage
    if(!storage)return ()=>null
    if(storage.getItem(visitKey)!=='1')return ()=>{
      try {storage.setItem(visitKey,'1')} catch {}
      return null
    }
  } catch {return ()=>null}
  let worker,packet,timeout
  function stop() {
    clearTimeout(timeout)
    if(!worker)return
    worker.onmessage=worker.onerror=worker.onmessageerror=null
    worker.terminate()
    worker=null
  }
  function expire() {
    stop()
    release(packet)
    packet=null
  }
  try {
    worker=new Worker(new URL('./wallpaperBake.worker.js',import.meta.url),{type:'module'})
    worker.onmessage=event=>{
      packet=event.data
      stop()
      // Release a result that is never consumed, e.g. a narrow view.
      timeout=setTimeout(expire,5000)
    }
    worker.onerror=event=>{event.preventDefault();expire()}
    worker.onmessageerror=expire
    timeout=setTimeout(expire,10000)
  } catch { expire() }
  // Never wait for a blocked/slow worker at the first draw.
  return ()=>{
    stop()
    const result=packet
    packet=null
    return restoreWallpaper(result)
  }
}\n