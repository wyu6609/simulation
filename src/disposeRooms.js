// Alternate index buffers share attributes with the active geometry, but
// each geometry has its own renderer disposal listener. Keep the inactive
// one reachable during teardown without putting it in the scene graph.
const variants = new WeakMap()
const noVariants = Object.freeze([])
export function registerVariants(mesh, ...geometries) {
  if (geometries.length) variants.set(mesh,geometries)
  else variants.delete(mesh)
}
export function retainedGeometries(mesh) {
  return variants.get(mesh) ?? noVariants
}

// Uniforms injected by onBeforeCompile belong to a compiled program,
// not material.uniforms. Keep their textures with the owning scene node
// even when the material is cloned or the WebGL context is restored.
const shaderMaps = new WeakMap()
export function registerTextures(node, ...maps) {
  const retained = shaderMaps.get(node)
  if (retained) retained.push(...maps)
  else shaderMaps.set(node, maps)
}
export function retainedTextures(node) {
  return shaderMaps.get(node)
}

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
    variants.get(node)?.forEach(release)
    retainedTextures(node)?.forEach(texture)
    release(node.skeleton)
    release(node.shadow)
    if (Array.isArray(node.material)) node.material.forEach(material)
    else material(node.material)
  })
}

// Retire only GPU geometry allocations for a temporarily hidden room.
// Three retains the source arrays and recreates buffers on its next draw.
export function releaseGeometryBuffers(root) {
  const seen = new Set()
  function release(g) {
    if (!g || seen.has(g)) return
    seen.add(g)
    g.dispose()
  }
  root.traverse(node => {
    // InstancedMesh owns its matrix/color GL buffers separately from
    // geometry. Its dispose event retires them but retains CPU arrays.
    // A morph texture is stateful, so keep that exceptional mesh intact.
    if (node.isInstancedMesh && node.morphTexture===null) node.dispose()
    release(node.geometry)
    variants.get(node)?.forEach(release)
  })
}
