import { surfaceMaps } from './surfaceMaps.js'
import { grayscaleMap } from './grayscaleMap.js'
import { packedSurface } from './furnitureMaterial.js'
import { bedroom } from './bedroomLayout.js'
import * as THREE from 'three'
import { layout } from './entryLayout.js'

// Eight grain patterns share one mipmapped texture. Paint the seams in the
// map so thin strips and holes between planks can't shimmer in the distance.
export function createWalnutMaps() {
  const width = 256, height = 512
  const texels = new Uint8Array(width * height)
  const relief = new Uint8Array(texels.length * 4)
  let seed = 38
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let strip = 0; strip < 8; strip++) {
    const fibers = Array.from({ length: 64 }, () => noise() - 0.5)
    const knotX = 5 + noise() * 22, knotY = 75 + noise() * 362
    const bend = noise() * 3 + 1
    const satin = 100 + 34 * Math.abs(fibers[0] - fibers[1])
    for (let y = 0; y < height; y++) {
      const drift = bend * Math.sin(y * 0.021 + strip) + 0.7 * Math.cos(y * 0.041 - strip)
      const ky = (y - knotY) * 0.13
      for (let x = 0; x < 32; x++) {
        const kx = x - knotX
        const ring = kx * kx + ky * ky
        const grain = x + drift + kx * 36 / (ring + 18)
        const line = Math.floor(2 * grain) & 63
        const edge = x === 0 || x === 31 || y < 2 || y >= height - 2
        const shade = 216 + 30 * fibers[line] + 10 * Math.sin(grain * 0.62)
          + 9 * noise() - 42 * Math.max(0, 1 - ring / 15) - (edge ? 30 : 0)
        const i = width * y + strip * 32 + x
        texels[i] = shade
        relief[i*4+3] = satin + (edge ? 38 : 0) + 21 * fibers[line] + (216-shade)*.18
      }
    }
  }
  // Short scuffs break up the specular lobe, with only a faint change
  // to the tint. Keep them within one board and away from the end cuts.
  for (let j=0; j<126; j++) {
    const start = Math.floor(noise()*8)*32 + 6 + Math.floor(noise()*20)
    const row = Math.floor(noise()*466)+3, length = 7 + noise()*33
    const slope = (noise()-.5)*.25
    for (let k=0; k<length; k++) {
      const i = (row+k)*width + start + Math.round(k*slope)
      const strength = Math.sin(k*Math.PI/length)
      texels[i] = Math.min(255,texels[i]+strength*6)
      relief[i*4+3] = Math.min(255,relief[i*4+3]+strength*42)
    }
  }
  // Filter the grain and the groove together. Treat each outer edge as
  // a recessed joint, so the normal is independent of the adjacent plank.
  for (let i=0; i<texels.length; i++) {
    const x = i%32, y = Math.floor(i/width)
    const dx = ((x === 0 ? 120 : texels[i-1]) - (x === 31 ? 120 : texels[i+1]))*.0018
    const dy = ((y === 0 ? 120 : texels[i-width]) - (y === height-1 ? 120 : texels[i+width]))*.0024
    const k = 127.5 / Math.sqrt(1 + dx*dx + dy*dy)
    relief[i*4] = Math.round(127.5 + dx*k)
    relief[i*4+1] = Math.round(127.5 + dy*k)
    relief[i*4+2] = Math.round(127.5 + k)
  }
  const map = new THREE.DataTexture(texels, width, height, THREE.RedFormat)
  const normalMap = new THREE.DataTexture(relief, width, height)
  map.name = 'walnut-albedo'
  normalMap.name = 'walnut-normal'
  for (const texture of [map,normalMap]) {
    texture.generateMipmaps = true
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.anisotropy = 8
    texture.needsUpdate = true
  }
  return { map, normalMap }
}

export function createFloor(scene, random) {
  const positions = [], colors = [], uv = [], indices = []
  // Honey oak with closely matched boards, leaving the grain visible at low light.
  const palette = [0xa97e59, 0xae825d, 0xb78c64, 0xb48c68, 0xbd916a, 0xad825a, 0xb38962].map(c => new THREE.Color(c))
  function boards(x0, x1, end, start = 0) {
    const count = Math.round((x1 - x0) / 0.158)
    const width = (x1 - x0) / count
    for (let i = 0; i < count; i++) {
      const left = x0 + i * width, right = left + width
      for (let z = start - 0.04 - random() * 1.55; z < end;) {
        const front = Math.max(z, start)
        z = Math.min(end, z + 1.25 + random() * 0.8)
        const depth = z - front
        if (depth <= 0) continue
        const color = palette[Math.floor(random() * palette.length)]
        const strip = depth > 0.3 ? Math.floor(random() * 8) : i % 8
        const flip = depth > 0.3 && random() < 0.5
        const u = strip / 8, v = Math.min(1, depth / 1.25)
        const n = positions.length / 3
        positions.push(left, 0, front, left, 0, z, right, 0, z, right, 0, front)
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
        const a = flip ? v : 0, b = flip ? 0 : v
        uv.push(u, a, u, b, u + 0.125, b, u + 0.125, a)
        for (let j = 0; j < 4; j++) {
          const x = j < 2 ? left : right
          const depthAtVertex = j === 1 || j === 2 ? z : front
          const edge = depthAtVertex <= bedroom.back ? bedroom.right : 6.95
          const distance = Math.min(x + 3.4, edge - x, end - depthAtVertex)
          const k = 0.76 + 0.2 * THREE.MathUtils.smoothstep(distance, 0, 0.53)
          colors.push(color.r * k, color.g * k, color.b * k)
        }
      }
    }
  }
  boards(-3.4, 3.4, layout.kitchenBack)
  boards(3.4, 6.95, layout.kitchenBack)
  boards(layout.landingLeft, layout.landingRight, layout.exitWall, layout.kitchenBack)
  boards(6.95, bedroom.right, bedroom.back)
  boards(layout.landingLeft - layout.closetDepth, layout.landingLeft, layout.closetZ + 0.9, layout.closetZ - 0.9)
  const g = new THREE.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  const surface = new THREE.MeshStandardMaterial({ ...surfaceMaps('walnut',createWalnutMaps), vertexColors: true })
  surface.onBeforeCompile = shader => {
    grayscaleMap(shader)
    packedSurface(shader)
  }
  const floor = new THREE.Mesh(g, surface)
  floor.name = 'Walnut floor'
  floor.receiveShadow = true
  floor.matrixAutoUpdate = false
  scene.add(floor)
}
