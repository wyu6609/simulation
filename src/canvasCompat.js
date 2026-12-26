/** Add the positive-size, uniform-radius rounded rectangles used by our textures. */
export function roundedRect(ctx,x,y,w,h,r) {
  if (typeof ctx.roundRect==='function') return ctx.roundRect(x,y,w,h,r)
  // The application's callers use nonnegative sizes and numeric radii.
  // arcTo keeps circular corners, including when the radius must shrink.
  r=Math.min(r,w/2,h/2)
  ctx.moveTo(x+r,y)
  ctx.arcTo(x+w,y,x+w,y+h,r)
  ctx.arcTo(x+w,y+h,x,y+h,r)
  ctx.arcTo(x,y+h,x,y,r)
  ctx.arcTo(x,y,x+w,y,r)
  ctx.closePath()
}

// Image and font readiness are best effort, not mandatory graphics APIs.
// A decode failure can still be followed by a normal image load.
export function imageReady(image) {
  function loaded() {
    if (image.complete) return Promise.resolve()
    return new Promise(resolve=>{
      function finish() {
        image.removeEventListener('load',finish)
        image.removeEventListener('error',finish)
        resolve()
      }
      image.addEventListener('load',finish)
      image.addEventListener('error',finish)
    })
  }
  return typeof image.decode==='function' ? Promise.resolve().then(()=>image.decode()).catch(loaded) : loaded()
}

export function fontReady(font,fonts) {
  return Promise.resolve().then(()=>fonts?.load?.(font))
}
