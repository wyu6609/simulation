// Retain the host's actual ETC2 support; mask higher-priority formats only.
// Record compressed uploads, not merely whether the network asset loaded.
export function etcOnly(){
 const proto=WebGL2RenderingContext.prototype
 const disabled=/astc|bptc|s3tc|etc1|pvrtc/i
 const get=proto.getExtension, list=proto.getSupportedExtensions
 proto.getExtension=function(name){return disabled.test(name)?null:get.call(this,name)}
 proto.getSupportedExtensions=function(){return list.call(this)?.filter(n=>!disabled.test(n))}
 window.etcUploads={}
 for(const [name,index] of [['compressedTexImage2D',2],['compressedTexSubImage2D',6]]){
  const original=proto[name]
  proto[name]=function(...args){
   const format=args[index]
   if(format>=0x9274&&format<=0x9279)window.etcUploads[format]=(window.etcUploads[format]||0)+1
   return original.apply(this,args)
  }
 }
}
