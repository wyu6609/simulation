import * as T from 'three'

// Pearl already bakes rigid trim into its hinge's local space. Coalesce
// only plain double-sided finishes; keep glass, displays, body paint,
// lamps and all shader/animation hooks on their original objects.
function eligible(mesh) {
  const m = mesh.material, g = mesh.geometry
  if (!mesh.isMesh || mesh.name || mesh.isSkinnedMesh || !g.index || !g.userData.pieces ||
      mesh.parent.name==='Gear selector' || mesh.parent.name==='engine-bay' ||
      mesh.userData.liftgateStrut || m?.type!=='MeshStandardMaterial' || m.name ||
      m.side!==T.DoubleSide || m.map || m.vertexColors || m.flatShading || m.transparent ||
      !m.visible || m.envMapIntensity!==1 || m.emissive.getHex() || Object.keys(m.userData).length ||
      m.onBeforeCompile!==T.Material.prototype.onBeforeCompile ||
      Object.keys(g.attributes).length!==2 || !(g.attributes.normal?.array instanceof Int16Array)) return false
  return mesh.position.lengthSq()===0 && mesh.quaternion.w===1 &&
    mesh.scale.x===1 && mesh.scale.y===1 && mesh.scale.z===1
}

// Cosine-weighted RGB of the fixed 128px B1 studio at the two poles.
// The hemisphere approximation saves the diffuse and specular PMREM
// atlas lookups on the many overlapping trim surfaces only. Keep paint,
// windows, chrome badges and the direct key/rim lighting unchanged.
const studioLight = `
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
    vec3 lowLight = vec3(.468, .463, .461);
    vec3 highLight = vec3(1.473, 1.518, 1.563);
    vec3 worldNormal = inverseTransformDirection(geometryNormal, viewMatrix);
    vec3 ray = reflect(-geometryViewDir,geometryNormal);
    float reflectedY = inverseTransformDirection(ray,viewMatrix).y;
    float glossY = mix(reflectedY,worldNormal.y,material.roughness*material.roughness);
    iblIrradiance += PI * envMapIntensity * mix(lowLight,highLight,.5+.5*worldNormal.y);
    radiance += envMapIntensity * mix(lowLight,highLight,.5+.5*glossY);
  #endif
`

// One byte per vertex selects exact linear PBR values. Use uniforms in
// the vertex shader so there is no additional texture lookup per pixel.
function trimMaterial(finishes) {
  const material = new T.MeshStandardMaterial({side:T.DoubleSide})
  const colors = [], properties = []
  for (const {color,roughness,metalness} of finishes) {
    colors.push(color)
    properties.push(new T.Vector2(roughness,metalness))
  }
  material.userData.trimColors = colors
  material.customProgramCacheKey = ()=>'parked-trim-'+colors.length
  material.onBeforeCompile = shader=>{
    if (material.defines.B1_TRIM) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', studioLight)
    }
    shader.uniforms.trimColor = {value:colors}
    shader.uniforms.trimSurface = {value:properties}
    const values = 'flat varying vec3 surfaceTint; flat varying vec2 surfaceRM;\n'
    shader.vertexShader = values+`attribute float finish;
      uniform vec3 trimColor[${colors.length}];
      uniform vec2 trimSurface[${colors.length}];
      `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        surfaceTint = trimColor[int(finish)];
        surfaceRM = trimSurface[int(finish)];`)
    shader.fragmentShader = values+shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= surfaceTint;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = surfaceRM.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = surfaceRM.y;')
  }
  return material
}

// Keep indices 16-bit even on the full-detail model. A single scratch
// buffer is reused across all zones. Weld only exact position, packed
// normal and finish tuples, preserving hard edges and component ranges.
function writer(material) {
  const max = 65535
  const position = new Float32Array(3*max), normal = new Int16Array(3*max)
  const finish = new Uint8Array(max), table = new Uint16Array(131072)
  let remap = new Uint16Array(max)
  return (parent,parts)=>{
    const count = parts.reduce((n,p)=>n+p.end-p.start,0)
    const index = new Uint16Array(count)
    let vertices=0, cursor=0, first=0, pieces=[], source, words, lastId
    function flush() {
      if (!vertices) return
      const g = new T.BufferGeometry()
      g.setAttribute('position',new T.BufferAttribute(position.slice(0,3*vertices),3))
      g.setAttribute('normal',new T.BufferAttribute(normal.slice(0,3*vertices),3,true))
      g.setAttribute('finish',new T.BufferAttribute(finish.slice(0,vertices),1))
      g.setIndex(new T.BufferAttribute(index.subarray(first,cursor),1))
      g.userData.pieces = pieces
      parent.add(new T.Mesh(g,material))
      table.fill(0)
      source=null
      vertices=0
      first=cursor
      pieces=[]
    }
    for (const {g,start,end,id,assembly} of parts) {
      if (vertices+end-start>max) flush()
      const pos = g.attributes.position.array, n = g.attributes.normal.array
      if (source!==g || lastId!==id) {
        source=g
        lastId=id
        words = new Uint32Array(pos.buffer,pos.byteOffset,pos.length)
        if (remap.length<pos.length/3) remap = new Uint16Array(pos.length/3)
        else remap.fill(0,0,pos.length/3)
      }
      for (let i=start;i<end;i++) {
        const src = g.index.array[i]
        if (remap[src]) {
          index[cursor++]=remap[src]-1
          continue
        }
        const j = src*3
        let hash = Math.imul(words[j],73856093) ^ Math.imul(words[j+1],19349663) ^
          Math.imul(words[j+2],83492791) ^ Math.imul(id,2654435761)
        hash = (hash ^ (hash>>>16)) & 131071
        while (table[hash]) {
          const existing = table[hash]-1, k = existing*3
          if (finish[existing]===id &&
              position[k]===pos[j] && position[k+1]===pos[j+1] && position[k+2]===pos[j+2] &&
              normal[k]===n[j] && normal[k+1]===n[j+1] && normal[k+2]===n[j+2]) break
          hash = (hash+1)&131071
        }
        if (!table[hash]) {
          const k=vertices*3
          position[k]=pos[j]; position[k+1]=pos[j+1]; position[k+2]=pos[j+2]
          normal[k]=n[j]; normal[k+1]=n[j+1]; normal[k+2]=n[j+2]
          finish[vertices]=id
          table[hash]=++vertices
        }
        remap[src]=table[hash]
        index[cursor++]=table[hash]-1
      }
      pieces.push({assembly,end:cursor-first})
    }
    flush()
  }
}

export function batchParkedFinishes(vehicle,boundsOfRun) {
  const groups = new Map(), ids = new Map()
  vehicle.traverseVisible(mesh=>{
    if (!eligible(mesh)) return
    if (!groups.has(mesh.parent)) groups.set(mesh.parent,[])
    groups.get(mesh.parent).push(mesh)
    if (!ids.has(mesh.material)) ids.set(mesh.material,ids.size)
  })
  // Preserve the ordinary meshes if a future model exceeds the budget
  // for vertex uniforms on a minimum-spec WebGL2 device.
  if (!ids.size || ids.size>64) return
  const material = trimMaterial(ids.keys())
  const write = writer(material)
  const bounds = new T.Box3()
  for (const [parent,meshes] of groups) {
    if (meshes.length<2) continue
    const zones = new Map()
    for (const mesh of meshes) {
      const g=mesh.geometry, id=ids.get(mesh.material)
      let start=0
      for (const {end,assembly} of g.userData.pieces) {
        if (end===start) continue
        let zone=0
        if (!parent.userData.panel && !parent.parent?.userData.panel && !parent.name) {
          boundsOfRun(g,start,end,bounds)
          // Local -X is the nose. Full-length seals stay separate.
          zone = bounds.max.x-bounds.min.x>1.75 ? 'long' : Math.round((bounds.min.x+bounds.max.x)*.5)
        }
        if (!zones.has(zone)) zones.set(zone,[])
        const group = zones.get(zone)
        while (start<end) {
          const next = Math.min(end,start+65535)
          group.push({g,start,end:next,assembly,id})
          start=next
        }
      }
    }
    for (const parts of zones.values()) write(parent,parts)
    for (const mesh of meshes) {
      parent.remove(mesh)
      mesh.geometry.dispose()
    }
  }
  return enabled => {
    if (!!material.defines.B1_TRIM === enabled) return
    if (enabled) material.defines.B1_TRIM = 1
    else delete material.defines.B1_TRIM
    material.needsUpdate = true
  }
}
