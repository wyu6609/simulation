import { readGeometry } from './geometryCache.js'

// Match the worker's packed surfaces before constructing any Three objects.
// Missing attributes can otherwise fail much later during a blink or a turn.
const groups = {
  head: ['hair','matte','gold','expression','eyes'],
  body: ['torso','arm','lower','palm','thigh','leg','foot','waist','bangle'],
  driver: ['matte','eyes','lips','steel','frame','glass'],
}

function validSurface(g, group, name) {
  const a = g.attributes
  const n = a.position[0].length / 3
  const packed = group !== 'driver'
  function matches(key, Type, size, normalized = false, half = false) {
    const field = a[key]
    return field?.[0] instanceof Type && field[0].length === n*size && field[1] === size &&
      field[2] === normalized && !!field[3] === half
  }
  if (!Number.isInteger(n) || !n || n>65536 || !matches('position',Float32Array,3) ||
      !matches('color',packed ? Uint16Array : Float32Array,3,false,packed) ||
      !matches('normal',packed ? Int16Array : Float32Array,3,packed) ||
      !(g.index instanceof Uint16Array) || !Number.isInteger(g.full) ||
      g.full<=0 || g.full>g.index.length || g.full%3 || g.index.length%3) return false
  for (let i=0;i<g.index.length;i++) if (g.index[i]>=n) return false
  if (name==='hair') {
    if (!matches('uv',Uint16Array,2,true) || !matches('tangent',Int16Array,4,true) ||
        !matches('skinIndex',Uint8Array,4) || !matches('skinWeight',Uint8Array,4,true)) return false
  } else if (group==='head' && name==='matte' || group==='body' && name!=='bangle') {
    if (!matches('uv',Float32Array,2) || !matches('skinMask',Uint8Array,1,true)) return false
  }
  const count = !packed ? 0 : name==='hair' || name==='eyes' ? 2 : name==='palm' || name==='expression' ? 4 : 0
  if ((g.morphs?.length ?? 0)!==count) return false
  for (const points of g.morphs ?? []) if (!(points instanceof Float32Array) || points.length!==n*3) return false
  return true
}

export function validCharacters(data) {
  try {
    for (const [group,names] of Object.entries(groups)) {
      if (Object.keys(data[group]).length!==names.length) return false
      for (const name of names) if (!validSurface(data[group][name],group,name)) return false
    }
    return data.closed instanceof Float64Array && data.closed.length===data.driver.eyes.attributes.position[0].length
  } catch {
    return false
  }
}

export function readCharacterCache(revision, setup) {
  return readGeometry('characters', revision, validCharacters, setup)
}
