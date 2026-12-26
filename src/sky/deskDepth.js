import * as THREE from 'three'

// The panorama samples directions from the swivel centre. Project a
// whole shoreline batch onto the desk top, leaving room for the 19.5 cm
// eye travel, texture filtering and rounded edges. A steeper ray that
// clears the front edge falls below the sill before reaching the glass.
const halfWidth = .77, rear = .46, top = .76
export function behindSeatedDesk(eye, {min,max}) {
  if (max.y >= top || max.z >= 0) return false
  const t = (eye.y-top)/(eye.y-max.y)
  return eye.z + t*(min.z-eye.z) > rear &&
    eye.x + t*(min.x-eye.x) > -halfWidth && eye.x + t*(max.x-eye.x) < halfWidth
}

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
  const direct = indices.length
  // Never reuse the exact silhouette after a head movement. The narrow
  // crop can mask most of the primary panel. Only its common interior
  // across the entire chair circle is safe for a panoramic capture.
  const center = desk.screen.getWorldPosition(new THREE.Vector3())
  // The lanes are below eye level. Test the closest face of an entire
  // vessel (wake and projected reflection included) against the same
  // inset as the depth pass. Leave partial silhouettes in the draw.
  function covers(eye, {min,max}, wide) {
    if (max.z >= center.z || max.y >= eye.y || eye.y > center.y+(wide ? .13 : .15)) return false
    const t = (eye.z-center.z)/(eye.z-max.z)
    const side = wide ? .19 : .40
    return eye.y + t*(min.y-eye.y) > center.y-(wide ? .08 : .15) &&
      Math.abs(eye.x-center.x) + t*Math.max(Math.abs(min.x-eye.x),Math.abs(max.x-eye.x)) < side
  }
  function inset(w, bottom, upper, side, front, back) {
    const {x,y,z} = center
    const i = positions.length/3
    positions.push(x-w,y+bottom,z, x+w,y+bottom,z, x+w,y+upper,z, x-w,y+upper,z,
      -side,top,front, side,top,front, side,top,back, -side,top,back)
    for (const k of [i,i+4]) indices.push(k,k+1,k+2,k,k+2,k+3)
  }
  inset(.40,-.15,.15,.96,.94,.27)
  inset(.19,-.08,.13,halfWidth,1.12,rear)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setIndex(indices)
  geometry.setDrawRange(0,direct)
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
  mask.userData.covers = covers
  mask.userData.capture = wide => geometry.setDrawRange(direct+(wide ? 12 : 0),12)
  mask.userData.restore = () => geometry.setDrawRange(0,direct)
  mask.name = 'Desk depth mask'
  mask.renderOrder = -1
  // The shader remaps depth past the outdoor near plane. Include that
  // displacement in the bounds so CPU culling agrees with the projection.
  geometry.computeBoundingSphere()
  geometry.boundingSphere.radius += 6
  mask.matrixAutoUpdate = mask.matrixWorldAutoUpdate = false
  return mask
}
