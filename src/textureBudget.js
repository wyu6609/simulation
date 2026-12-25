// For private, immutable canvas maps only. Keep the same texture, UVs and
// sampler type so a tier change cannot invalidate materials or ray targets.
export function halfCanvas(texture) {
  const source = texture.image
  const doc = source.ownerDocument ?? globalThis.document
  const anisotropy = texture.anisotropy
  let half
  function setSafe(safe) {
    if (safe && !half) {
      if (!doc) return
      const canvas = doc.createElement('canvas')
      canvas.width = Math.max(1,source.width >> 1)
      canvas.height = Math.max(1,source.height >> 1)
      const ctx = canvas.getContext('2d')
      if (!ctx) return // Keep the original when canvas memory is exhausted.
      ctx.drawImage(source,0,0,canvas.width,canvas.height)
      half = canvas
    }
    const image = safe ? half : source
    if (image === texture.image) return
    // WebGL cannot resize an allocated mip chain. Drop the old GPU storage
    // before uploading the new image on the next visible draw.
    texture.dispose()
    texture.image = image
    texture.anisotropy = safe ? 1 : anisotropy
    texture.needsUpdate = true
  }
  // The room owns and disposes the active texture. Release the extra
  // canvas backing store when that room goes away.
  setSafe.dispose = () => {
    if (half) half.width = 0
    half = undefined
  }
  return setSafe
}
