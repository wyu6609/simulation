// One replaceable key per generator. IndexedDB clones the arrays together,
// preserving shared buffers without carrying over any live animation state.
const database = 'simulation-geometry'
const store = 'models'

// Open alongside material setup. Budget only time the app spends waiting
// for storage after setup yields, even on a slow first browser launch.
export function readGeometry(key, revision, validate, setup = Promise.resolve(), repairLayout = false) {
  return new Promise(resolve => {
    let db, deadline, ended = false, created = false
    setup.then(() => {
      if (!ended) deadline = setTimeout(miss, 80)
    }, miss)
    function miss() {
      ended = true
      clearTimeout(deadline)
      db?.close()
      resolve(null)
    }
    function save(data) {
      try {
        const tx = db.transaction(store, 'readwrite')
        tx.objectStore(store).put({revision, data}, key)
        // Quota and private browsing failures leave the live rigs untouched.
        tx.onerror = event => event.preventDefault()
      } catch {
        // The connection may have closed between read and generation.
      } finally {
        db.close()
      }
    }
    function writable(data) {
      ended = true
      clearTimeout(deadline)
      const result = { save, close:() => db.close() }
      if (data!==undefined) result.data=data
      resolve(result)
    }
    try {
      const open = indexedDB.open(database, 1)
      open.onupgradeneeded = () => {
        open.result.createObjectStore(store)
        created = true
      }
      open.onblocked = open.onerror = miss
      open.onsuccess = () => {
        db = open.result
        if (ended) return db.close()
        db.onversionchange = () => db.close()
        // The connection that just created the store knows it is empty.
        // Skip an extra database round trip on the very first visit.
        if (created) return writable()
        try {
          const read = db.transaction(store).objectStore(store).get(key)
          read.onerror = miss
          read.onsuccess = () => {
            if (ended) return
            const record = read.result
            if (record?.revision !== revision || !validate(record.data)) return writable()
            // A validated record can still have a different live geometry
            // layout. Let that caller replace it; close on a normal hit.
            if (repairLayout) return writable(record.data)
            ended = true
            clearTimeout(deadline)
            db.close()
            resolve({ data:record.data })
          }
        } catch { miss() }
      }
    } catch { miss() }
  })
}
