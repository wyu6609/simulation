import {readGeometry} from '../geometryCache.js'

const chunk=96*3
const maxBytes=4*1024*1024

// Store only the alternate element buffers and their crop offsets. Bound the
// data before allocating any Three objects; no scene, texture or GPU state.
export function validGarageLodRecord(entries) {
  if(!Array.isArray(entries)||!entries.length||entries.length>512)return false
  let bytes=0
  for(const entry of entries){
    if(!entry || typeof entry.signature!=='string' || entry.signature.length>512 ||
        !Number.isInteger(entry.vertices)||entry.vertices<1||entry.vertices>2**20 ||
        !Number.isInteger(entry.count)||entry.count<0||entry.count>2**22 ||
        entry.count%3 || ![.012,.016,.025].includes(entry.cell))return false
    const {indices,offsets,vertices,count}=entry
    if(indices===null&&offsets===null)continue
    if(!(indices instanceof Uint16Array||indices instanceof Uint32Array)||
       !(offsets instanceof Uint32Array)||!indices.length||indices.length%3||
       indices.length>count*.82||offsets.length!==Math.ceil(count/chunk)+1||
       offsets[0]!==0||offsets[offsets.length-1]!==indices.length)return false
    bytes+=indices.byteLength+offsets.byteLength
    if(bytes>maxBytes)return false
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2]
      if(a>=vertices||b>=vertices||c>=vertices||a===b||b===c||c===a)return false
    }
    for(let i=1;i<offsets.length;i++)if(offsets[i]<offsets[i-1]||
      offsets[i]>Math.min(i*chunk,indices.length)||offsets[i]-offsets[i-1]>Math.min(chunk,count-(i-1)*chunk)||offsets[i]%3)return false
  }
  return true
}
export function readGarageLodCache(revision,setup) {
  return readGeometry('garage-low-lod',revision,validGarageLodRecord,setup,true)
}
