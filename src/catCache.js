// One record preserves shared typed arrays across the four coats. Replace
// it in place on model changes so old releases cannot accumulate on disk.
const database = 'simulation-geometry'
const store = 'models'
const key = 'cats'

function sized(array, Type, length) {
  return array instanceof Type && array.length === length
}
// Array.every skips holes in sparse records. Require every slot.
function all(array, check) {
  if (!Array.isArray(array) || !array.length) return false
  for (const item of array) if (!check(item)) return false
  return true
}
function indices(array, limit, stride = 3) {
  if (!array.length || array.length % stride) return false
  for (let i=0; i<array.length; i++) if (array[i] >= limit) return false
  return true
}
function point(p) {
  return Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.z)
}
function validModel(model, first) {
  const { vertices, colors, normals, skinIndex, skinWeight, full, distant, furStart, face, parts } = model
  const n = vertices.length / 3, eye = face.eyes, size = eye.position.length
  // Validate shared arrays only once, before binding any of the four meshes.
  const shared = model !== first && vertices.length === first.vertices.length &&
    full === first.full && distant === first.distant && skinIndex === first.skinIndex
  return vertices instanceof Float32Array && Number.isInteger(n) && Number.isInteger(furStart) &&
    furStart > 0 && furStart < n &&
    sized(colors, Uint16Array, n*3) && sized(normals, Int16Array, n*3) &&
    sized(skinIndex, Uint8Array, n*4) && sized(skinWeight, Uint8Array, n*4) &&
    full instanceof Uint16Array && distant instanceof Uint16Array && distant.length < full.length &&
    (shared || (indices(full,n) && indices(distant,n) && indices(skinIndex,32,4))) &&
    eye.position instanceof Float32Array && size > 0 && sized(eye.closed, Float32Array, size) &&
    sized(eye.color, Float32Array, size) && sized(eye.uv, Float32Array, size/3*2) &&
    eye.index instanceof Uint16Array && indices(eye.index,size/3) &&
    Number.isInteger(face.offset) && face.offset >= 0 &&
    all(face.changes, ({k,y,z,dy,dz}) => Number.isInteger(k) && k > 0 && face.offset*3+k+1 < vertices.length &&
      Number.isFinite(y+z+dy+dz)) &&
    all(parts, ({bone,start,count,bounds}) =>
      Number.isInteger(bone) && bone >= 0 && bone < 32 && start >= 0 && count > 0 && start+count <= full.length &&
      point(bounds.min) && point(bounds.max))
}

export function validCats(data) {
  try {
    return data.models.length === 4 && all(data.models, m => validModel(m,data.models[0])) &&
      data.pixels.length === 4 && all(data.pixels, p => sized(p, Uint8Array, 128*128*4))
  } catch {
    return false
  }
}

// Open alongside material setup. Budget only time the app spends waiting
// for storage after setup yields, even on a slow first browser launch.
export function readCatCache(revision, setup = Promise.resolve()) {
  return new Promise(resolve => {
    let db, deadline, ended = false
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
    try {
      const open = indexedDB.open(database, 1)
      open.onupgradeneeded = () => open.result.createObjectStore(store)
      open.onblocked = open.onerror = miss
      open.onsuccess = () => {
        db = open.result
        if (ended) return db.close()
        db.onversionchange = () => db.close()
        try {
          const read = db.transaction(store).objectStore(store).get(key)
          read.onerror = miss
          read.onsuccess = () => {
            if (ended) return
            ended = true
            clearTimeout(deadline)
            const record = read.result
            if (record?.revision === revision && validCats(record.data)) {
              db.close()
              resolve({ data:record.data })
            } else resolve({ save })
          }
        } catch { miss() }
      }
    } catch { miss() }
  })
}
