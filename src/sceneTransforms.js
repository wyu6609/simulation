// The room is stationary. Its top-level objects may move, but animation
// only advances once per frame, even when two mirrors and the eye draw it.
// Check visibility separately for each pass so a reflection-only actor
// and a character first seen in the main view both get their current pose.
export function prepareTransforms(scene) {
  const updated = new WeakMap()
  let frame = 0
  scene.matrixWorldAutoUpdate = false
  scene.onBeforeRender = () => {
    for (const root of scene.children) {
      if (!root.visible || updated.get(root) === frame) continue
      root.updateMatrixWorld()
      updated.set(root, frame)
    }
  }
  return () => { frame++ }
}
