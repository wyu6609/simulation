import { surfaceMaps } from './surfaceMaps.js'
import { registerTextures } from './disposeRooms.js'
import * as THREE from 'three'

// The tangent-space normal and local roughness share a single filtered
// lookup. Both use the mesh UVs, including on flipped floorboards.
export function packedSurface(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
    vec4 detail = texture2D(normalMap, vNormalMapUv);
    vec3 bump = detail.xyz * 2.0 - 1.0;
    bump.xy *= normalScale;
    normal = normalize(tbn * bump);
    roughnessFactor *= detail.a;
  `)
}

// Two columns and four running-bond courses form a seamless glaze tile.
// Each 244 x 116 mm module has a 4 mm grout joint and a rolled ceramic rim.
export function createTileMaps() {
  const size = 512, pixels = new Uint8Array(size*size*4)
  const normals = new Uint8Array(pixels.length)
  const shades = [0xe4e9ed,0xd9dfe6,0xe2e1df,0xe7e8e4,0xe2e3e6,0xe4e9ed,0xdfe3e2,0xdee2e8]
  for (let y=0; y<size; y++) {
    const row = y >> 7, v = (y % 128 + .5)/128 - .5
    for (let x=0; x<size; x++) {
      const col = (x + (row%2)*128) % 512
      const u = (col % 256 + .5)/256 - .5
      const dx = (.5-Math.abs(u))*244, dy = (.5-Math.abs(v))*116
      const distance = Math.min(dx,dy)
      const rim = THREE.MathUtils.smoothstep(distance,0,3) * (1-THREE.MathUtils.smoothstep(distance,3,9))
      const i = 4*(x+size*y)
      const nx = dx<dy ? Math.sign(u)*rim*.32 : 0
      const ny = dy<=dx ? Math.sign(v)*rim*.32 : 0
      const shade = distance<2 ? 0x9d9b9b : shades[row*2+(col>>8)]
      pixels[i] = shade>>16
      pixels[i+1] = shade>>8 & 255
      pixels[i+2] = shade & 255
      pixels[i+3] = 255
      normals[i] = Math.round(127.5*(1+nx))
      normals[i+1] = Math.round(127.5*(1+ny))
      normals[i+2] = Math.round(127.5*(1+Math.sqrt(1-nx*nx-ny*ny)))
      normals[i+3] = distance<2 ? 209 : 57 + (shade & 7)*2 + rim*12
    }
  }
  const map = new THREE.DataTexture(pixels,size,size)
  map.name = 'subway-albedo'
  map.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.DataTexture(normals,size,size)
  normalMap.name = 'subway-normal'
  for (const texture of [map,normalMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.generateMipmaps = true
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.anisotropy = 4
    texture.needsUpdate = true
  }
  return { map, normalMap }
}

export function subwayTile(geometry) {
  const { position } = geometry.attributes
  const uv = new THREE.BufferAttribute(new Float32Array(position.count*2),2)
  for (let i=0; i<position.count; i++) {
    uv.setXY(i,(position.getX(i)+2.274)/.488,(position.getY(i)-.938)/.464)
  }
  geometry.setAttribute('uv',uv)
  const surface = new THREE.MeshStandardMaterial({ ...surfaceMaps('subway',createTileMaps), vertexColors: true })
  surface.onBeforeCompile = packedSurface
  return surface
}

// Assign finishes before per-vertex light spill changes the palette. Keep
// swatches local to each batch so unrelated props and prints stay matte.
const palettes = new Map()
function swatches(area, wood, cloth, metal) {
  const palette = new Map()
  for (const c of wood) palette.set(c, 1)
  for (const c of cloth) palette.set(c, 4)
  for (const c of metal) palette.set(c, 5)
  palettes.set(area, palette)
}
swatches('Bedroom', [0xba895f, 0x774b35, 0xaa7959],
  [0xd1b695, 0xb8c1ac, 0x97afa0, 0xe5d9c1, 0xe5d5b7, 0xdac5a4, 0x53766b, 0xd47b4f,
    0xf8f2e5, 0xe6d5bb, 0xf5e8d1, 0xcfbca0], [0xc99450])
swatches('Lounge', [0xb78c64, 0xa76540],
  [0xb0997f, 0xdac7aa, 0xe1d1b8, 0x829281, 0xa5b098, 0xf4eee1], [0xc79053])
swatches('Cat pole', [0xc48650, 0xe5b77a], [0xffe7bf, 0x629487], [0xd79751])
swatches('Island', [0x834930], [0x3d6056],
  [0x9eaab3, 0x707b86, 0xb7c1cf, 0xd1d9de, 0x97a5b1, 0x778690, 0x606f7d, 0xc79053])
swatches('Kitchen', [0x834930, 0xcd8855, 0xa76540], [], [0x9eaab3, 0x707b86, 0xb7c1cf, 0xafb2bd, 0x999ba9])
swatches('Bathroom', [], [0xe0dcd7, 0xbdb4ad, 0x7194af, 0xa2becf], [0xa9b2b8, 0x58616c, 0xcdd6db])
swatches('Desk chair', [], [0x5f596d, 0x443e53, 0x353444], [])
swatches('Desk hammocks', [], [0xc96d43, 0x588b91], [0xca965b])
swatches('Desk', [0x252434], [], [0x88889a, 0x595769, 0x7a7584])
swatches('MacBook', [], [], [0xc9ced8])

export function finishCode(area, color, w = 1, h = 0, d = 0) {
  if (area === 'Kitchen' || area === 'Island') {
    if (color.isColor || color === 0x495062 || color === 0xb0ada7) return 6
    if (color === 0x374154 || color === 0x151c2b) return 7
  }
  const code = palettes.get(area)?.get(color)
  // Align the long fibres with a board's length, including vertical battens.
  if (code === 1) return h > w && h > d ? 2 : d > w ? 3 : 1
  // The same dye also appears on small book spines and wardrobe panels.
  if (area === 'Bedroom' && code === 4 && (w < 0.29 && h < 0.3 || color === 0xf8f2e5 && d < 0.1)) return 0
  return code ?? 0
}

// Both surfaces use the same filtered lookup. R holds gently wandering
// grain with darker pores and G the alternating warp/weft of upholstery.
function makeTile() {
  const size = 128
  const pixels = new Uint8Array(size * size * 2)
  let seed = 491
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296 - 0.5
  }
  const threads = Array.from({ length: size }, noise)
  const mean = threads.reduce((sum, value) => sum + value, 0) / size
  for (let i = 0; i < size; i++) threads[i] -= mean
  const phase = Math.PI * 2 / size
  for (let x = 0; x < size; x++) {
    const drift = 1.3 * Math.sin(x * phase) + 0.48 * Math.cos(x * phase * 3)
    for (let y = 0; y < size; y++) {
      const i = (y * size + x) * 2
      const v = y + drift + 1.2 * Math.sin(phase * (x + 2 * y))
      const grain = Math.sin(phase * 12 * v) + 0.43 * Math.cos(phase * 25 * v)
      const yarn = Math.cos(x * Math.PI / 2) * Math.cos(y * Math.PI / 2)
      pixels[i] = Math.round(127.5 + 30 * grain + 66 * threads[Math.floor(v) & (size - 1)] + 22 * noise())
      pixels[i + 1] = Math.round(127.5 + 49 * yarn + 30 * (threads[y] + threads[x]) + 52 * noise())
    }
  }
  const map = new THREE.DataTexture(pixels, size, size, THREE.RGFormat)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

const tile = makeTile()
tile.name = 'furniture-fibres'

// A single PBR program handles both movable and static kitchen batches.
// Local space keeps the horizontal brushed finish attached to moving doors.
const kitchen = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .77 })
kitchen.onBeforeCompile = shader => {
  shader.uniforms.fibres = { value: tile }
  shader.vertexShader = `
    attribute float finishCode;
    varying vec3 vSurface;
  ` + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vec3 p = finishCode == 2. ? position.yzx : finishCode == 3. ? position.zxy : position;
    vec2 metres = vec2(p.x + .55*p.y, p.z - p.y);
    if (finishCode == 5.) metres = vec2(p.y * 3.6, (p.x + p.z) * .22);
    vSurface = vec3(metres,finishCode);
  `)
  shader.fragmentShader = `
    varying vec3 vSurface;
    uniform sampler2D fibres;
  ` + shader.fragmentShader.replace('#include <metalnessmap_fragment>', `
    #include <metalnessmap_fragment>
    vec2 detail = texture2D(fibres,vSurface.xy).rg - .5;
    float finish = vSurface.z;
    if (finish > .5 && finish < 3.5) diffuseColor.rgb *= 1. + .38*detail.r;
    if (finish > 3.5 && finish < 4.5) diffuseColor.rgb *= 1. + .46*detail.g;
    if (finish > 4.5 && finish < 5.5) {
      metalnessFactor = .64;
      roughnessFactor = .31 + .34*detail.r;
      diffuseColor.rgb *= 1. + .14*detail.r;
    } else if (finish > 5.5) {
      roughnessFactor = finish > 6.5 ? .14 : .43 + .06*detail.g;
    }
  `)
}
const furniture = new THREE.MeshLambertMaterial({ vertexColors: true })
furniture.onBeforeCompile = shader => {
  shader.uniforms.fibres = { value: tile }
  shader.vertexShader = `
    attribute float finishCode;
    varying vec3 vFinish;
  ` + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    // Oblique projection wraps over the bevels without seams or another UV set.
    vec3 p = finishCode == 2. ? position.yzx : finishCode == 3. ? position.zxy : position;
    vec2 uvMetres = vec2(p.x + 0.55*p.y, p.z - p.y);
    vFinish = vec3(uvMetres * (finishCode == 4. ? vec2(5.4) : vec2(1.1, 3.7)), finishCode);
  `)
  shader.fragmentShader = `
    varying vec3 vFinish;
    uniform sampler2D fibres;
  ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
    vec2 grain = texture2D(fibres, vFinish.xy).rg - 0.5;
    if (vFinish.z > 0.5 && vFinish.z < 3.5) outgoingLight *= 1.0 + 0.38 * grain.r;
    if (vFinish.z > 3.5 && vFinish.z < 4.5) {
      float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
      outgoingLight *= 1.0 + 0.46 * grain.g + 0.075 * edge * edge;
    }
    #if NUM_DIR_LIGHTS > 0
      if (vFinish.z > 4.5) {
        // Use the room's already shadowed light so dark hardware stays dark.
        vec3 halfDir = normalize(directionalLights[0].direction + normalize(vViewPosition));
        float gleam = saturate(dot(normal, halfDir));
        outgoingLight += reflectedLight.directDiffuse * (0.36 * pow(gleam, 32.0));
      }
    #endif
    #include <opaque_fragment>
  `)
}

// Untagged batches keep their original shader. Other batches need only one
// byte per vertex, independent of the buffers edited by switches and clocks.
export function finishFurniture(mesh, ranges) {
  if (!ranges.length) return
  const tags = new Uint8Array(mesh.geometry.attributes.position.count)
  for (const [start, count, code] of ranges) tags.fill(code, start, start + count)
  mesh.geometry.setAttribute('finishCode', new THREE.BufferAttribute(tags, 1))
  registerTextures(mesh, tile)
  mesh.material = mesh.name === 'Kitchen' || mesh.name === 'Island' ? kitchen : furniture
}

export function finishAppliance(mesh, ranges) {
  finishFurniture(mesh,ranges)
  if (!ranges.length) registerTextures(mesh, tile)
  mesh.material = kitchen
}
