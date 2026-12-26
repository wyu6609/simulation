import {createWallpaperLayers} from './wallpaperArt.js'

const createLayer=(width,height,willReadFrequently=false)=>{
  const canvas=new OffscreenCanvas(width,height)
  return canvas.getContext('2d',{willReadFrequently})
}
const layers=createWallpaperLayers(createLayer),packet={},transfer=[]
for(const [name,layer] of Object.entries(layers)){
  const canvas=layer.canvas??layer,bitmap=canvas.transferToImageBitmap()
  packet[name]={bitmap,bottom:layer.bottom}
  transfer.push(bitmap)
  canvas.width=0
}
self.postMessage(packet,transfer)\n