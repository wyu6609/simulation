// Keep the parked mirror capture budget and geometry LOD when importing
// the pinned Pearl source. Reject an unfamiliar upstream implementation.
export function parkedMirrors(code) {
  const start=code.indexOf('function createMirrors(body, scene, renderer) {')
  const end=code.indexOf('  function setRoad(textures) {',start)
  if (start<0 || end<0) throw Error('Unexpected Pearl mirror source')
  let update=code.slice(start,end)
  function edit(from,to) {
    if (update.split(from).length!==2) throw Error('Unexpected Pearl mirror capture source')
    update=update.replace(from,to)
  }
  edit('    roof = false,\n  ) {','    roof = false,\n    maxCaptures = Infinity,\n    renderDetail,\n  ) {')
  edit(`    let capturing = false;
    for (const mirror of mirrors) {
      const { mesh, center, target, wing } = mirror;
      if (mirror.pose === pose) continue
      mesh.worldToLocal(localEye.copy(eye.position)).sub(center);
      if (localEye.dot(mesh.material.uniforms.aim.value) <= 0) continue
      if (!capturing) {
        for (const other of mirrors) other.mesh.visible = false;
        capturing = true;
      }
      const crop = mirrorWindow(wing, seated);
      mesh.material.uniforms.crop.value = crop;
      frameMirror(camera, crop);
      camera.position.copy(center).applyMatrix4(mesh.matrixWorld);
      camera.up.set(0, 1, 0).transformDirection(mesh.matrixWorld);
      camera.lookAt(look.set(1, 0, 0).transformDirection(mesh.matrixWorld).add(camera.position));
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      mirror.pose = pose;
    }
    if (capturing) {
      renderer.setRenderTarget(null);
      for (const { mesh } of mirrors) mesh.visible = true;
    }`,`    let capturing = false, count = 0, previousTarget;
    try {
      for (const mirror of mirrors) {
        const { mesh, center, target, wing } = mirror;
        if (mirror.pose === pose) continue
        mesh.worldToLocal(localEye.copy(eye.position)).sub(center);
        if (localEye.dot(mesh.material.uniforms.aim.value) <= 0) continue
        if (!capturing) {
          previousTarget = renderer.getRenderTarget();
          for (const other of mirrors) {
            other.visibleBeforeCapture = other.mesh.visible;
            other.mesh.visible = false;
          }
          capturing = true;
          // Apply only when a stale mirror actually needs a capture.
          renderDetail?.apply(opened);
        }
        const crop = mirrorWindow(wing, seated);
        mesh.material.uniforms.crop.value = crop;
        frameMirror(camera, crop);
        camera.position.copy(center).applyMatrix4(mesh.matrixWorld);
        camera.up.set(0, 1, 0).transformDirection(mesh.matrixWorld);
        camera.lookAt(look.set(1, 0, 0).transformDirection(mesh.matrixWorld).add(camera.position));
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        mirror.pose = pose;
        // On Low and Safe, never pay for several reflection captures
        // on the same interaction frame. Remaining stale poses retry.
        if (++count >= maxCaptures) break
      }
    } finally {
      if (capturing) {
        renderDetail?.restore();
        renderer.setRenderTarget(previousTarget);
        for (const other of mirrors) other.mesh.visible = other.visibleBeforeCapture;
      }
    }`)
  return code.slice(0,start)+update+code.slice(end)
}
