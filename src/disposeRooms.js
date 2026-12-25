// Dispose each shared WebGL allocation once. Textures owned by render
// targets (vanity, cabinet) must release the framebuffer as well. Other
// targets such as the garage mirrors have their own disposal hooks.
export function disposeRooms(...roots) {
  const seen = new Set()
  function release(value) {
    if (!value?.dispose || seen.has(value)) return
    seen.add(value)
    value.dispose()
  }
  function texture(value) {
    if (value?.isTexture) release(value.renderTarget || value)
  }
  function material(m) {
    if (!m || seen.has(m)) return
    for (const value of Object.values(m)) texture(value)
    if (m.uniforms) for (const uniform of Object.values(m.uniforms)) {
      if (!uniform.value?.isRenderTargetTexture) texture(uniform.value)
    }
    release(m)
  }
  for (const root of roots) root?.traverse(node => {
    if (node.isInstancedMesh) release(node)
    release(node.geometry)
    release(node.skeleton)
    release(node.shadow)
    if (Array.isArray(node.material)) node.material.forEach(material)
    else material(node.material)
  })
}
