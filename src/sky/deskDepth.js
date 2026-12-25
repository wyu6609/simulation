import * as THREE from 'three'

// Seed the exterior depth buffer with the surfaces that hide most of the
// river when seated. Only inner, opaque regions are eligible. No room
// materials or meshes participate in this pass, and the window pass clears
// this depth before drawing the player, cats, screens and window trim.
export function deskDepth(desk) {
  const positions = [], indices = []
  const point = new THREE.Vector3()
  for (const screen of [desk.screen,desk.portrait]) {
    screen.updateWorldMatrix(true,false)
    const offset = positions.length/3
    const { index, attributes: { position } } = screen.geometry
    for (let i=0; i<position.count; i++) {
      point.fromBufferAttribute(position,i)
      point.x *= .99
      point.y *= .99
      point.applyMatrix4(screen.matrixWorld).toArray(positions,positions.length)
    }
    for (const id of index.array) indices.push(offset+id)
  }
  const start = positions.length/3
  positions.push(-1.04,.747,1.01, 1.04,.747,1.01, 1.04,.747,.19, -1.04,.747,.19)
  indices.push(start,start+1,start+2,start,start+2,start+3)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    colorWrite: false,
    vertexShader: `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        // Preserve the actual screen projection, but place these indoor
        // surfaces just beyond the 6 m near plane of the outdoor camera.
        gl_Position.z = .05 - gl_Position.w;
      }
    `,
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }',
  })
  const mask = new THREE.Mesh(geometry,material)
  mask.name = 'Desk depth mask'
  mask.renderOrder = -1
  // The shader remaps depth past the outdoor near plane. Include that
  // displacement in the bounds so CPU culling agrees with the projection.
  geometry.computeBoundingSphere()
  geometry.boundingSphere.radius += 6
  mask.matrixAutoUpdate = mask.matrixWorldAutoUpdate = false
  return mask
}
