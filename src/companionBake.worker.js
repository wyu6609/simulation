// No WebGL context or textures in this worker. Transfer the same packed
// attribute storage used by the local fallback, including both LODs.
import { sculptFace, sculptBody } from './companion.js'
import { packSurface } from './companionLod.js'
import { stagedBuild } from './stagedBuild.js'

const transfer = []
function send(array) {
  transfer.push(array.buffer)
  return array
}

function build(sculpt) {
  const packet = {}
  const meshes = stagedBuild(sculpt)()
  for (const [finish, geometry] of Object.entries(meshes)) {
    packSurface(geometry)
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

self.postMessage({head: build(sculptFace), body: build(sculptBody)}, transfer)
