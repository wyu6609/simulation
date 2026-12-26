import { Group, InstancedMesh, Matrix4 } from 'three'

// The parked hubs never steer or rotate. Keep the original wheels for
// picking, mirrors and detail selection, and group only matching opaque
// finishes after the main camera has selected its visible hubs and LOD.
export function wheelBatches(scene, wheels) {
  const groups = new Map(), batches = [], hidden = []
  wheels.updateWorldMatrix(true,true)
  const inverse = wheels.matrixWorld.clone().invert()
  wheels.traverse(mesh=>{
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.children.length ||
        !mesh.material.isMeshStandardMaterial || mesh.material.transparent || mesh.morphTargetInfluences ||
        mesh.matrixWorld.determinant()<=0) return
    let parts = groups.get(mesh.geometry)
    if (!parts) groups.set(mesh.geometry,parts=[])
    parts.push({mesh,local:new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)})
  })
  for (const [geometry,parts] of groups) {
    const {material} = parts[0].mesh
    if (parts.length<2 || parts.length>4 || parts.some(p=>p.mesh.material!==material)) continue
    const draw = new InstancedMesh(geometry,material,parts.length)
    draw.name = 'Parked '+parts[0].mesh.name
    draw.matrixAutoUpdate = false
    draw.visible = false
    draw.matrix.copy(wheels.matrixWorld)
    draw.updateMatrixWorld(true)
    for (let i=0;i<parts.length;i++) draw.setMatrixAt(i,parts[i].local)
    // Bound all four possible slots once. Every active subset fits this
    // sphere, including when a different pair of hubs comes into view.
    draw.computeBoundingSphere()
    scene.add(draw)
    batches.push({draw,parts,geometry,mask:(1<<parts.length)-1})
  }
  function apply(frustum) {
    if (!wheels.visible) return
    for (const batch of batches) {
      const {parts,draw} = batch
      let mask=0, geometry
      for (let i=0;i<parts.length;i++) {
        const {mesh} = parts[i]
        if (!mesh.visible || !mesh.layers.test(draw.layers)) continue
        let node=mesh.parent
        while (node && node!==wheels && node.visible) node=node.parent
        if (node!==wheels || !frustum.intersectsObject(mesh)) continue
        if ((geometry && geometry!==mesh.geometry) || mesh.material!==draw.material) {
          mask=0
          break
        }
        geometry=mesh.geometry
        mask |= 1<<i
      }
      // A single visible part is cheaper through the ordinary mesh path.
      if (!(mask & (mask-1))) continue
      let count=0
      for (let i=0;i<parts.length;i++) {
        if (!(mask & (1<<i))) continue
        const {mesh,local}=parts[i]
        if (mask!==batch.mask) draw.setMatrixAt(count,local)
        count++
        mesh.visible=false
        hidden.push(mesh)
      }
      if (mask!==batch.mask) draw.instanceMatrix.needsUpdate=true
      batch.mask=mask
      draw.count=count
      draw.geometry=geometry
      draw.visible=true
    }
  }
  function restore() {
    while (hidden.length) hidden.pop().visible=true
    for (const {draw,geometry} of batches) {
      draw.visible=false
      draw.geometry=geometry
    }
  }
  // Instanced brake hardware can be hidden at the aisle's distance.
  // Include its program in the one-time vehicle compile without making
  // its meshes visible or changing their real parents.
  function prime(renderer,camera,vehicle) {
    const drawList = new Group()
    drawList.children.push(vehicle)
    for (const {draw} of batches) drawList.children.push(draw)
    renderer.compile(drawList,camera,scene)
  }
  // Batches are scene roots, so disposeRooms releases their instance
  // buffers and deduplicates the shared source materials and geometry.
  return {apply,restore,prime}
}
