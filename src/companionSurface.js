import * as T from 'three'
import { surfaceMaps } from './surfaceMaps.js'
import { wrapDiffuse } from './characterLight.js'

// One linear sample for the entire outfit and skin. RG are the sloped
// sides of interlocking knit stitches. BA carry skin grain and mottling.
export function createCompanionMaps() {
  const size = 256, pixels = new Uint8Array(size * size * 4)
  const wave = t => Math.sin(t * Math.PI * 2)
  const byte = x => T.MathUtils.clamp(Math.round(x * 255),0,255)
  let seed = 303
  const fibre = () => {
    seed = (Math.imul(1664525,seed)+1013904223) >>> 0
    return seed / 4294967296 - .5
  }
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const u=x/size, v=y/size, i=4*(y*size+x)
    const loop = 24*u, row = 32*v + .22*Math.abs(wave(loop))
    const grain = wave(5*u+3*v) + .54*wave(15*v-8*u) + .28*wave(23*u+12*v)
    pixels[i] = byte(.5 + .23*wave(2*loop+.10*wave(row)) + .13*wave(loop) + .1*fibre())
    pixels[i+1] = byte(.5 + .19*wave(row) - .1*wave(2*loop-row) + .1*fibre())
    pixels[i+2] = byte(.5 + .12*grain + .48*fibre())
    pixels[i+3] = byte(.5 + .16*wave(2*u-4*v) + .07*grain + .33*fibre())
  }
  const map = new T.DataTexture(pixels,size,size)
  map.name='companion-detail'
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return {map}
}

// Use the red-weighted diffuse wrap only on exposed skin. The regular
// specular lobe and the directional light's visibility remain intact.
export function companionMaterial() {
  const material = new T.MeshStandardMaterial({
    name:'Skin and knit', vertexColors:true, side:T.DoubleSide,
    normalMap:surfaceMaps('companion',createCompanionMaps).map, roughness:.83,
  })
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float skinMask; varying float vSkin;\n'+shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vSkin = skinMask;')
    shader.fragmentShader = 'varying float vSkin;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        vec4 relief = texture2D(normalMap,vNormalMapUv) - .5;
        float roughnessFactor = mix(roughness + relief.a*.09, .59 + relief.b*.21, vSkin);
        diffuseColor.rgb *= 1. + mix(relief.b*.042,relief.a*.051,vSkin);`)
      .replace('#include <normal_fragment_maps>',`
        vec2 slope = mix(relief.rg*.40, relief.ba*.065, vSkin);
        normal = normalize(normal + tbn[0]*slope.x + tbn[1]*slope.y);`)
    wrapDiffuse(shader,true,'vSkin')
  }
  return material
}

// Lofted meshes have an intentional texture seam. Smooth the normals on
// both edges without welding UVs or changing any joint or morph indices.
export function joinRings(geometry, rings) {
  const {position,normal} = geometry.attributes
  const a = new T.Vector3(), b = new T.Vector3()
  for (const [start,columns,rows] of rings) {
    for(let j=0;j<=rows;j++) {
      const i=start+j*(columns+1), end=i+columns
      a.fromBufferAttribute(position,i)
      if (a.distanceToSquared(b.fromBufferAttribute(position,end))>1e-10) continue
      // A cap has coincident vertices around the whole circumference.
      if (a.distanceToSquared(b.fromBufferAttribute(position,i+(columns>>1)))<1e-12) {
        a.set(0,0,0)
        for (let k=i;k<=end;k++) a.add(b.fromBufferAttribute(normal,k))
        if (a.lengthSq()<1e-12) continue
        a.normalize()
        for (let k=i;k<=end;k++) normal.setXYZ(k,a.x,a.y,a.z)
      } else {
        a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,end)).normalize()
        normal.setXYZ(i,a.x,a.y,a.z)
        normal.setXYZ(end,a.x,a.y,a.z)
      }
    }
  }
}
