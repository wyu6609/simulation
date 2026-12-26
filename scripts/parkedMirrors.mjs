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
        aim(mesh,center,crop);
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
  edit('  function update(',`  function aim(mesh, center, crop) {
    frameMirror(camera, crop);
    camera.position.copy(center).applyMatrix4(mesh.matrixWorld);
    camera.up.set(0, 1, 0).transformDirection(mesh.matrixWorld);
    camera.lookAt(look.set(1, 0, 0).transformDirection(mesh.matrixWorld).add(camera.position));
  }
  // Submit only programs used by the three mirror cameras. Keep live
  // targets, pose caches and geometry uploads lazy. The temporary group
  // is a traversal list for compile(), never reparent the real objects.
  function prime() {
    const selected = new T.Group(), seen = new Set();
    const frustum = new T.Frustum(), vp = new T.Matrix4();
    for (const {mesh,center,wing} of mirrors) {
      aim(mesh,center,mirrorWindow(wing,false));
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      scene.traverseVisible(o => {
        if (!o.geometry || seen.has(o) || o.material?.name === 'rear-facing-mirror') return
        if (o.frustumCulled && !frustum.intersectsObject(o)) return
        seen.add(o);
        selected.children.push(o);
      });
    }
    const previous = renderer.getRenderTarget();
    const scratch = new WebGLRenderTarget(1,1,{depthBuffer:false});
    try {
      renderer.setRenderTarget(scratch);
      renderer.compile(selected,camera,scene);
    } finally {
      renderer.setRenderTarget(previous);
      scratch.dispose();
    }
  }
  function update(`)
  const tail=code.slice(end)
  const api='    update,\n    invalidate() {'
  if (!tail.includes(api)) throw Error('Unexpected Pearl mirror API')
  return code.slice(0,start)+update+tail.replace(api,'    update,\n    prime,\n    invalidate() {')
}
