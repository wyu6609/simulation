import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { kitchenCompanion } from '../src/companion.js'
import { prepareTransforms } from '../src/sceneTransforms.js'
import { alignReflection } from '../src/mirror.js'
import { createVisibility } from '../src/visibility.js'

test('the vanity clips only hidden parts of the current typing pose and restores them between cameras', () => {
  const scene = new T.Scene()
  const structure = new T.Group()
  structure.name = 'Apartment'
  scene.add(structure)
  const update = kitchenCompanion(scene)
  update.prepare()
  const actor = scene.getObjectByName('Companion')
  const parts = actor.getObjectsByProperty('isMesh', true)
  const camera = new T.PerspectiveCamera()
  const point = new T.Vector3()
  const { apply, afterPose } = createVisibility(scene, { solids: [] }, new T.Group())
  const begin = prepareTransforms(scene, afterPose)
  let trims = 0, partial = 0, hidden = 0
  for (let i = 0; i < 96; i++) {
    alignReflection(camera, new T.Vector3(2 + (i%16)*.29, 1.62, 5.64 + Math.floor(i/16)*.13))
    const eye = camera.position
    update(i*.17, .17, true)
    const frustum = apply(camera, false, true)
    begin()
    scene.onBeforeRender()
    let visible = 0
    for (const mesh of parts) {
      if (actor.visible && mesh.visible) { visible++; continue }
      trims++
      // Trace the posed vertices back through the hall-side jamb, including
      // morph targets and the two-bone hair skin.
      if (mesh.isSkinnedMesh) mesh.skeleton.update()
      for (let j=0; j<mesh.geometry.attributes.position.count; j++) {
        mesh.getVertexPosition(j,point).applyMatrix4(mesh.matrixWorld)
        const z = eye.z + (4.90-eye.x)/(point.x-eye.x)*(point.z-eye.z)
        if (z >= 5.46 && z <= 6.52 && frustum.containsPoint(point))
          assert.fail('culled visible vertex of '+mesh.name+' at pose '+i)
      }
    }
    if (visible && visible<parts.length) partial++
    if (!actor.visible) hidden++
    apply(camera, true, true)
    scene.onBeforeRender()
    assert.ok(parts.every(mesh=>mesh.visible))
    apply(camera)
    scene.onBeforeRender()
    assert.ok(parts.every(mesh=>mesh.visible))
  }
  assert.ok(trims > 150 && partial > 5 && hidden > 1)
})
