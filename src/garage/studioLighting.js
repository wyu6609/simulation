// Cosine-weighted RGB of the fixed 128px B1 studio at the two poles.
// The hemisphere approximation saves the diffuse and specular PMREM
// atlas lookups for rough opaque surfaces. Keep paint,
// windows, chrome badges and the direct key/rim lighting unchanged.
export const studioLight = `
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
