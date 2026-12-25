import * as THREE from 'three'
import { wrapDiffuse } from './characterLight.js'

// One small RG tile for all four coats. Red is a tapered fringe mask,
// green is streaked fur grain. Mip filtering softens both at distance.
function furTexture() {
  const n = 128, pixels = new Uint8Array(n * n * 2)
  let seed = 39
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const knots = Uint8Array.from({ length: n * 24 }, () => random() * 255)
  for (let y = 0; y < n; y++) {
    const t = y / n
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 2
      const v = 24 * t
      const i = Math.floor(v) * n + x
      pixels[k + 1] = THREE.MathUtils.lerp(knots[i], knots[(i + n) % knots.length], v % 1)
    }
  }
  for (let i = 0; i < 21; i++) {
    const length = n * (0.54 + 0.46 * random()), bend = 17 * random() - 7
    for (let j = 0; j < length; j++) {
      const t = j / length, center = i * n / 21 + bend * t * t
      const radius = 3.7 * (1 - t)
      for (let x = Math.ceil(center - radius); x <= center + radius; x++) {
        pixels[(j * n + (x + n) % n) * 2] = 255
      }
    }
  }
  const tex = new THREE.DataTexture(pixels, n, n, THREE.RGFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

const coatMap = furTexture()

export function shadeFur(shader, start) {
  if (!shader.fragmentShader) return
  wrapDiffuse(shader)
  shader.uniforms.coatMap = { value: coatMap }
  shader.uniforms.fringeStart = { value: start }
  // The final run of vertices is made of quads. Derive their corners
  // directly from the index, avoiding a UV buffer over the whole rig.
  shader.vertexShader = 'uniform int fringeStart; varying vec3 vCoat;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', `#include <begin_vertex>
      if (gl_VertexID >= fringeStart) {
        int corner = (gl_VertexID - fringeStart) % 4;
        vCoat = vec3(corner == 1 || corner == 2 ? 1. : 0., corner >= 2 ? .98 : 0., 2.);
      } else {
        // Grain stays in bone-local space through walking and rolling.
        bool face = skinIndex.x == 2. || skinIndex.x == 3. || skinIndex.x >= 30.;
        vec2 uv = vec2(position.x + .38 * position.z + .04 * position.y, position.y + .82 * position.z);
        vCoat = vec3(uv * .15, face || color.r > 1.5 * color.g ? 0. : 1.);
      }
    `,
  )
  shader.fragmentShader = 'uniform sampler2D coatMap; varying vec3 vCoat;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 strands = texture2D(coatMap, vCoat.xy).rg;
      if (vCoat.z > 1.5 && strands.r < (.34 + smoothstep(.52, .94, vCoat.y))) discard;
      float fur = min(1., vCoat.z);
      diffuseColor.rgb *= 1. + fur * .24 * (strands.g - .5);
    `)
    .replace('#include <opaque_fragment>', `
      float edge = 1. - abs(dot(normal, normalize(vViewPosition)));
      outgoingLight += (outgoingLight * .19 + vec3(.012, .011, .009)) * edge * edge * fur;
      #include <opaque_fragment>
    `)
}

// Sample the actual pinna, ruff and tail surfaces. Each tuft inherits
// the coat colour, normal and bone of its roots, including tabby stripes.
export function furCards(add, bone, paint, surface, region) {
  const { position, normal } = surface.attributes
  const row = (surface.parameters?.radialSegments ?? surface.userData.grids[region === 'chest' ? 1 : 0].width) + 1
  const points = [], normals = [], indices = []
  const sample = i => new THREE.Vector3().fromBufferAttribute(position, i)
  function card(i, tangent, sweep, length) {
    const n = new THREE.Vector3().fromBufferAttribute(normal, i)
    const root = sample(i).addScaledVector(n, -0.19)
    const tip = root.clone().addScaledVector(n, length).add(sweep)
    const first = points.length / 3
    for (const [p, side] of [[root, -1], [root, 1], [tip, 0.8], [tip, -0.8]]) {
      points.push(...p.clone().addScaledVector(tangent, side).toArray())
      normals.push(n.x, n.y, n.z)
    }
    // The cupped pinnae and tufts share one double-sided material.
    for (const k of [0, 1, 2, 0, 2, 3]) indices.push(first + k)
  }
  const along = (i, step, size) => sample(i + step).sub(sample(i - step)).setLength(size)
  if (region === 'ear') {
    for (const side of [7, 21]) for (let y = 1; y <= 15; y++) {
      const i = y * row + side
      card(i, along(i, row, 0.62), new THREE.Vector3(0, 0.5, 0.1), 0.55)
    }
  } else if (region === 'chest') {
    for (let j = 11; j <= 17; j++) for (let x = -6 + j % 2; x <= 6; x += 2) {
      const i = surface.userData.grids[1].offset + j * row + (x + row - 1) % (row-1)
      card(i, along(i, 1, 1.24), new THREE.Vector3(0, -0.08, -1.35), 0.86)
    }
  } else {
    for (let i = 0; i < 16; i += 2) {
      const angle = i * Math.PI / 8
      card(i + 17, new THREE.Vector3(Math.cos(angle), -Math.sin(angle), 0).multiplyScalar(.72),
        new THREE.Vector3(0, 0, -1.98), 0.57)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setIndex(indices)
  add(bone, paint, geo)
}
