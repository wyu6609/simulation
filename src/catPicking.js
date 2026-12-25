import * as THREE from 'three'

// The rig packs multiple shapes into one draw, but every shape has one
// rigid bone. Reject its entire index range when the ray misses its posed
// box. Use the original index/vertex arrays and Three's triangle tests so
// picking a whisker or a paw still returns the exact rendered face.
export function installCatPicking(mesh, parts) {
  const source = mesh.geometry
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(source.index)
  geometry.attributes = source.attributes
  geometry.boundingSphere = mesh.boundingSphere
  const picker = new THREE.Mesh(geometry, mesh.material)
  const posed = new THREE.Matrix4()
  const world = new THREE.Matrix4()
  const transform = new THREE.Matrix4()
  const box = new THREE.Box3()
  const sphere = new THREE.Sphere()

  // Use the same transform order as SkinnedMesh.applyBoneTransform.
  // Reuse the active bone product for every vertex in this range.
  picker.getVertexPosition = (index, point) => point.fromBufferAttribute(source.attributes.position, index)
    .applyMatrix4(mesh.bindMatrix).applyMatrix4(posed).applyMatrix4(mesh.bindMatrixInverse)

  // If an editor replaces/changes rig buffers the captured shape ranges no
  // longer describe the rendered mesh. Keep the general skinned path available.
  const rigid = ['position', 'skinIndex', 'skinWeight'].map(name => {
    const attribute = source.attributes[name]
    return { name, attribute, version: attribute.version }
  })
  const indexVersion = source.index.version
  const original = mesh.raycast
  mesh.raycast = function (raycaster, hits) {
    if (this !== mesh || mesh.geometry !== source || source.index !== geometry.index ||
        source.index.version !== indexVersion || mesh.boundingSphere !== geometry.boundingSphere || mesh.boundingBox ||
        source.drawRange.start !== 0 || source.drawRange.count !== Infinity ||
        source.morphAttributes.position || Array.isArray(mesh.material)) {
      return original.call(this, raycaster, hits)
    }
    for (const { name, attribute, version } of rigid) {
      if (source.attributes[name] !== attribute || attribute.version !== version) return original.call(this, raycaster, hits)
    }
    if (!raycaster.ray.intersectsSphere(sphere.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld))) return

    const { bones, boneInverses } = mesh.skeleton
    const first = hits.length
    picker.matrixWorld.copy(mesh.matrixWorld)
    picker.material = mesh.material
    world.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse)
    let current = -1
    for (const { bone, bounds, start, count } of parts) {
      if (bone !== current) {
        current = bone
        posed.multiplyMatrices(bones[bone].matrixWorld, boneInverses[bone])
        transform.multiplyMatrices(world, posed).multiply(mesh.bindMatrix)
      }
      // A tiny margin keeps grazing rays on a flat face despite rounding.
      box.copy(bounds).applyMatrix4(transform).expandByScalar(1e-8)
      if (!raycaster.ray.intersectsBox(box)) continue
      geometry.setDrawRange(start, count)
      picker.raycast(raycaster, hits)
    }
    for (let i = first; i < hits.length; i++) hits[i].object = mesh
  }
}
