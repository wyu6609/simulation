import { ShaderChunk } from 'three'

// Tier 0 has no real-time shadow map or environment probe. Keep the normal
// maps, roughness, Fresnel and clearcoat, but use the linear approximation
// to Smith GGX visibility and skip the BRDF for backlit surfaces. None of
// these batches has a separate clearcoat normal or a wrapped skin response.
const physical = ShaderChunk.lights_physical_pars_fragment
  .replace(/(float V_GGX_SmithCorrelated\([^{}]+\{)[^}]+}/, `$1
    float projected = mix(2. * dotNL * dotNV, dotNL + dotNV, alpha);
    return .5 / max(projected, EPSILON);
  }`)
  .replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
    '$&\n  if (dotNL <= 0.) return;')

// The kitchen, island and fridge stay outside the monitor's 1.5 m range
// even with both doors open. Preserve point lights on the floor and walls.
export function mobileLighting(shader, lights, nearDesk) {
  const local = nearDesk ? lights : lights.replace('NUM_POINT_LIGHTS > 0','0')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_physical_pars_fragment>',physical)
    .replace('#include <lights_fragment_begin>',local)
}

// Opaque foreground surfaces seed depth for the larger batches. Keep all
// alpha passes and the visibility graph intact. Store the original order
// once so user-selected and automatic quality changes are reversible.
const order = {
  'Vanity mirror':-2, 'Cabinet mirror':-2, Portfolio:-2,
  'Door panel and stocked bins':-1, 'Refrigerator shell and freezer':1,
  'Subway tile':2, 'Walnut floor':3, Apartment:4,
}
const finishes = new Set(['Kitchen','Island','Granite counters','Subway tile','Walnut floor',
  'Door panel and stocked bins','Refrigerator shell and freezer'])

export function mobileRoom(scene) {
  const draws = [], materials = new Set()
  scene.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.transparent) return
    if (typeof order[mesh.name] === 'number') draws.push([mesh,mesh.renderOrder,order[mesh.name]])
    if (finishes.has(mesh.name) && mesh.material.isMeshStandardMaterial) materials.add(mesh.material)
  })
  let active = false
  return on => {
    if (on === active) return
    active = on
    for (const [mesh,original,optimized] of draws) mesh.renderOrder = on ? optimized : original
    for (const material of materials) {
      if (on) material.defines.MOBILE_ROOM = 1
      else delete material.defines.MOBILE_ROOM
      material.needsUpdate = true
    }
  }
}
