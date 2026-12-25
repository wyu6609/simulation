import * as THREE from 'three'

// At street level each crown consists of several overlapping boughs. Only
// their upper, apartment-facing lobes can be seen. Use an indexed cap per
// lobe, with the outlines of smaller leaf clusters in a shared coverage map.
function leaves() {
  const n = 96, data = new Uint8Array(n*n*2)
  let state = 2340
  const random = () => (state = (Math.imul(state,1664525)+1013904223) >>> 0) / 4294967296
  for (let i=0;i<250;i++) {
    const angle = random()*2*Math.PI, radius = Math.sqrt(random())*34
    const x = 48+radius*Math.cos(angle), y = 48+radius*Math.sin(angle)
    const r = 3+6*random(), light = 164+random()*83
    for (let v=Math.floor(y-r);v<=y+r;v++) {
      for (let u=Math.floor(x-r);u<=x+r;u++) {
        const a = (u-x)/r, b = (v-y)/r
        if (a*a+b*b>1.2-random()*.48) continue
        const k = (v*n+u)*2
        data[k] = Math.min(255,light*(.81+.31*random()-.18*a+.08*b))
        data[k+1] = 255
      }
    }
  }
  const map = new THREE.DataTexture(data,n,n,THREE.RGFormat)
  map.magFilter = THREE.LinearFilter
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

export function streetTrees(sky) {
  const geometry = new THREE.CircleGeometry(1.48,8)
  const p = geometry.attributes.position
  p.setZ(0,.97)
  geometry.deleteAttribute('normal')
  const material = new THREE.ShaderMaterial({
    uniforms: { ...sky, leaves: { value:leaves() } },
    toneMapped:false,
    vertexShader: `
      uniform float gloom, fog;
      uniform vec3 phase, mist;
      varying vec2 st;
      varying vec3 paint, haze;
      void main() {
        vec4 world = modelMatrix*instanceMatrix*vec4(position,1.);
        st = uv;
        vec3 light = vec3(.72,.79,.89)*phase.x + vec3(.86,.45,.28)*phase.y + vec3(.048,.082,.158)*phase.z;
        float sun = .64+.36*position.z+dot(position.xy,vec2(-.119,.096));
        float air = (.018+.035*gloom+.57*fog)*smoothstep(45.,310.,length(world.xz));
        paint = instanceColor*light*sun*(1.-.21*gloom)*(1.-air);
        haze = air*mist*mist;
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform sampler2D leaves;
      varying vec2 st;
      varying vec3 paint,haze;
      void main() {
        vec2 texel = texture2D(leaves,st).rg;
        if (texel.g < .38) discard;
        gl_FragColor = vec4(paint*(.65+texel.r)+haze,1.);
        #include <colorspace_fragment>
      }`,
  })
  return { geometry, material }
}
