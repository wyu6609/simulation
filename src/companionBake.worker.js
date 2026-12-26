// No WebGL context or textures in this worker. Transfer the same packed
// attribute storage used by the local fallback, including both LODs.
import { sculptFace, sculptBody } from './companion.js'
import { packSurface } from './companionLod.js'
import { sculptDriverHead } from './player/driverHead.js'
import { stagedBuild } from './stagedBuild.js'

const transfer = []
function send(array) {
  transfer.push(array.buffer)
  return array
}

function encode(meshes, pack = true) {
  const packet = {}
  for (const [finish, geometry] of Object.entries(meshes)) {
    if (pack) packSurface(geometry)
    const attributes = {}
    for (const [key, a] of Object.entries(geometry.attributes)) {
      attributes[key] = [send(a.array), a.itemSize, a.normalized, a.isFloat16BufferAttribute]
    }
    packet[finish] = {
      attributes,
      index: send(geometry.index.array),
      full: geometry.drawRange.count,
      morphs: geometry.morphAttributes.position?.map(a => send(a.array)),
      relative: geometry.morphTargetsRelative,
    }
  }
  return packet
}

// Post the kitchen first so a slower device never waits for the mirror.
// A separate transfer lets the two rigs be consumed in either order.
self.postMessage({
  head: encode(stagedBuild(sculptFace)()),
  body: encode(stagedBuild(sculptBody)()),
}, transfer)
transfer.length = 0
const { surfaces, closed } = stagedBuild(sculptDriverHead)()
self.postMessage({ driver: encode(surfaces, false), closed: send(new Float64Array(closed)) }, transfer)
