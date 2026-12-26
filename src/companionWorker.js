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
export function prepareCompanionGeometry(cache) {
  let worker, packet, driver, writer, stopped = false, driverTaken = false, companionTaken = false
  function stop() {
    stopped = true
    writer?.close()
    writer = null
    if (!worker) return
    worker.onmessage = worker.onerror = worker.onmessageerror = null
    worker.terminate()
    worker = null
  }
  function start(record) {
    // The player can turn toward the kitchen or leave during an IDB read.
    // Never install a late result over a locally-built rig.
    if (stopped) return record?.close()
    if (record?.data) {
      packet = record.data
      if (!driverTaken) driver = {driver:packet.driver, closed:packet.closed}
      return true
    }
    writer = record
    try {
      worker = new Worker(new URL('./companionBake.worker.js', import.meta.url), { type: 'module' })
    } catch {
      stop()
      return false
    }
    worker.onmessage = event => {
      if (event.data.driver) {
        if (!driverTaken) driver = event.data
        // Save only complete, untouched pairs. If one was consumed early
        // its positions may already have been animated by the live rig.
        if (packet && writer) {
          writer.save({ ...packet, ...event.data })
          writer = null
        }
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
    return true
  }
  if (cache) cache.then(start, () => start(null))
  else if (!start(null)) return null
  function dispose() {
    stop()
    driver = packet = null
  }
  return {
    get ready() { return !!packet },
    get driverReady() { return !!driver },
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
