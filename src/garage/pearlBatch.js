import { BoxGeometry, BufferGeometry, BufferAttribute } from 'three'

// Pearl's two-segment fillets share one template. Low builds a second
// single-segment template for millimetre-scale untextured trim.
// Cache the corner directions in double precision and change dimensions
// only. This keeps the exact flat triangle seams of RoundedBoxGeometry
// without computing thousands of arc UVs that are immediately discarded.
let detailed, compact
function cornerDirections(n) {
  const grid = new BoxGeometry(1,1,1,n,n,n)
  const offset = .5/n
  const vertices = grid.attributes.position.array
  const indices = grid.index.array
  const result = new Float64Array(indices.length * 3)
  for (let i = 0; i < indices.length; i++) {
    const start = indices[i] * 3
    const x = vertices[start], y = vertices[start+1], z = vertices[start+2]
    const a = x-Math.sign(x)*offset, b = y-Math.sign(y)*offset, c = z-Math.sign(z)*offset
    const scale = 1/Math.sqrt(a*a+b*b+c*c)
    result[3*i] = a*scale
    result[3*i+1] = b*scale
    result[3*i+2] = c*scale
  }
  return result
}

export function trimBox([w,h,d],bevel,low=false) {
  const corners = low && bevel <= .01 ? (compact ??= cornerDirections(3)) : (detailed ??= cornerDirections(5))
  const r = Math.min(w/2,h/2,d/2,bevel)
  const x = w/2-r, y = h/2-r, z = d/2-r
  const pos = new Float32Array(corners.length)
  for (let i=0; i<pos.length; i+=3) {
    pos[i] = x*Math.sign(corners[i])+corners[i]*r
    pos[i+1] = y*Math.sign(corners[i+1])+corners[i+1]*r
    pos[i+2] = z*Math.sign(corners[i+2])+corners[i+2]*r
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(pos,3))
}

// Concatenate the already indexed sheets directly. Every original index
// still addresses its own normal and color, including deliberate creases.
export function joinFinish(batch) {
  let vertices = 0, count = 0
  for (const { index, attributes } of batch) {
    vertices += attributes.position.count
    count += index?.count ?? attributes.position.count
  }
  const geometry = new BufferGeometry()
  const ids = vertices < 65535 ? new Uint16Array(count) : new Uint32Array(count)
  let start = 0, cursor = 0
  for (const { index, attributes } of batch) {
    if (index) {
      for (let i=0; i<index.count; i++) ids[cursor++] = start+index.array[i]
    } else {
      for (let i=0; i<attributes.position.count; i++) ids[cursor++] = start+i
    }
    start += attributes.position.count
  }
  geometry.setIndex(new BufferAttribute(ids,1))
  for (const [name,attr] of Object.entries(batch[0].attributes)) {
    const array = new attr.array.constructor(vertices*attr.itemSize)
    let cursor = 0
    for (const part of batch) {
      const data = part.attributes[name].array
      array.set(data,cursor)
      cursor += data.length
    }
    geometry.setAttribute(name,new BufferAttribute(array,attr.itemSize,attr.normalized))
  }
  return geometry
}
