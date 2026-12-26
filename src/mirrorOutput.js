import { Material, NoColorSpace, SRGBColorSpace } from 'three'

// Three r180 normally links a second linear program for every reflected
// material. Its display-target path shares the canvas's ACES / sRGB
// programs. This flag selects that WebGLRenderer path only. There is no
// XR session, XR camera or change to the renderer's global color settings.
export function useDisplayMirrors(touch, tier, renderer) {
  return !!touch && tier === 0 && renderer.outputColorSpace === SRGBColorSpace
}

function sampleDisplay(shader) {
  // The render target holds encoded RGBA8 values. Decode once before the
  // glass tint. The room already received ACES when the mirror was drawn.
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
    diffuseColor *= sRGBTransferEOTF(texture2D(map, vMapUv));
  `)
}

export function mirrorOutput(target, material, display) {
  if (!!target.isXRRenderTarget === display) return
  target.dispose()
  target.isXRRenderTarget = display
  target.texture.colorSpace = display ? SRGBColorSpace : NoColorSpace
  material.toneMapped = !display
  material.onBeforeCompile = display ? sampleDisplay : Material.prototype.onBeforeCompile
  material.needsUpdate = true
}
