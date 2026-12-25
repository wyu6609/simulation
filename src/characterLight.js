import { ShaderChunk } from 'three'

// Widen only the diffuse terminator. Preserve Three's shadow attenuation,
// metallic response and specular highlights. Skin scatters more red than blue.
export function wrapDiffuse(shader, skin = false, mask = 'smoothstep(0.1, 0.34, material.diffuseColor.r - material.diffuseColor.b)') {
  const name = skin ? 'lights_physical_pars_fragment' : 'lights_lambert_pars_fragment'
  const wrap = skin
    ? `mix(vec3(0.08), vec3(0.34, 0.19, 0.14), ${mask})`
    : 'vec3(0.24)'
  const chunk = ShaderChunk[name].replace(
    'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
    `vec3 scatter = ${wrap};
     float cosine = dot(geometryNormal, directLight.direction);
     vec3 wrapped = max(vec3(0.), cosine + scatter) / (1. + scatter);
     reflectedLight.directDiffuse += wrapped * directLight.color * BRDF_Lambert(material.diffuseColor);`,
  )
  shader.fragmentShader = shader.fragmentShader.replace(`#include <${name}>`, chunk)
}
