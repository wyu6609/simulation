// Walnut and yarn encode a single linear intensity. Keep tint, vertex
// colors and opacity in the material, including filtered mip levels.
export function grayscaleMap(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
    'diffuseColor.rgb *= texture2D(map, vMapUv).rrr;')
}
