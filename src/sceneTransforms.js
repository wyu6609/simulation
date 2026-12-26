// The room is stationary. Its top-level objects may move, but animation
// only advances once per frame, even when two mirrors and the eye draw it.
// Check visibility separately for each pass so a reflection-only actor
// and a character first seen in the main view both get their current pose.
export function prepareTransforms(scene, afterPose) {
  const updated = new WeakMap()
  let frame = 0
  scene.matrixWorldAutoUpdate = false
  scene.onBeforeRender = () => {
    for (const root of scene.children) {
      if (!root.visible) continue
      // A baked leaf has no moving descendants. A manual updateMatrix()
      // marks it dirty again, for example when a desk changes height.
      if (!root.matrixAutoUpdate && !root.children.length && !root.matrixWorldNeedsUpdate && updated.has(root)) continue
      // Only an unchanged sampled pose can reuse bone matrices. Never
      // skip its first visible pass or a dirty parent after an interaction.
      const last = updated.get(root)
      if (last === frame) continue
      if (last !== frame-1 || !root.userData.reusePose || root.matrixWorldNeedsUpdate) root.updateMatrixWorld()
      updated.set(root, frame)
    }
    afterPose?.()
  }
  return () => { frame++ }
}
