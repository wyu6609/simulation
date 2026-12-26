import { BufferAttribute, BufferGeometry, Float16BufferAttribute } from 'three'

function restore(packet) {
  const surfaces = {}
  for (const [finish, { attributes, index, full, morphs, relative }] of Object.entries(packet)) {
    const geo = new BufferGeometry()
    for (const [key, [data, size, normalized, half]] of Object.entries(attributes)) {
      const Attribute = half ? Float16BufferAttribute : BufferAttribute
      geo.setAttribute(key, new Attribute(data, size, normalized))
    }
    geo.setIndex(new BufferAttribute(index, 1))
    geo.setDrawRange(0, full)
    geo.morphTargetsRelative = relative
    if (morphs) geo.morphAttributes.position = morphs.map(data => new BufferAttribute(data, 3))
    surfaces[finish] = geo
  }
  return surfaces
}

// Never block the first sighting waiting for a download or worker. An
// early turn, unsupported browser or blocked worker uses the local sculpt.
export function prepareCompanionGeometry() {
  if (typeof Worker === 'undefined') return null
  let worker, packet, driver, driverTaken = false, companionTaken = false
  function stop() {
    if (!worker) return
    worker.onmessage = worker.onerror = worker.onmessageerror = null
    worker.terminate()
    worker = null
  }
  try {
    worker = new Worker(new URL('./companionBake.worker.js', import.meta.url), { type: 'module' })
  } catch {
    return null
  }
  worker.onmessage = event => {
    if (event.data.driver) {
      if (!driverTaken) driver = event.data
      stop()
    } else {
      packet = event.data
      if (driverTaken) stop()
    }
  }
  worker.onerror = event => {
    event.preventDefault()
    stop()
  }
  worker.onmessageerror = stop
  function dispose() {
    stop()
    driver = packet = null
  }
  return {
    get ready() { return !!packet },
    take() {
      if (companionTaken) return null
      companionTaken = true
      const result = packet
      packet = null
      if (!result) stop()
      return result && { head:restore(result.head), body:restore(result.body) }
    },
    takeDriver() {
      driverTaken = true
      if (packet) stop()
      const result = driver
      driver = null
      return result && { surfaces:restore(result.driver), closed:result.closed }
    },
    dispose,
  }
}
