import * as THREE from 'three'

// The same tile supplies filtered cloud density and wave slopes. Integrating
// wind separately from time avoids a jump on every new weather report.
export function weatherNoise() {
  const bytes = new Uint8Array(256 * 256 * 2)
  let state = 67523
  for (let i = 0; i < bytes.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    bytes[i] = state >>> 24
  }
  const tile = new THREE.DataTexture(bytes, 256, 256, THREE.RGFormat)
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.generateMipmaps = true
  tile.magFilter = THREE.LinearFilter
  tile.minFilter = THREE.LinearMipmapLinearFilter
  tile.needsUpdate = true
  return tile
}

export function createSky(sky) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: sky,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 phase, mist;
      uniform sampler2D noiseMap;
      uniform float gloom, clouds, fog, drift, bearing, time;
      float field(vec2 p) {
        vec2 a = texture2D(noiseMap, p).rg;
        vec2 b = texture2D(noiseMap, 2.19*p).rg;
        vec2 c = texture2D(noiseMap, 5.32*p).rg;
        return dot(a, vec2(.34,.19)) + dot(b,vec2(.18,.13)) + dot(c,vec2(.09,.07));
      }
      void main() {
        vec3 d = normalize(direction);
        float y = max(0., d.y);
        float horizon = exp(-y*9.);
        float altitude = smoothstep(0., .84, pow(y,.65));
        vec3 day = mix(vec3(.67,.83,.96), vec3(.11,.36,.69), altitude);
        vec3 dusk = mix(vec3(.40,.44,.65), vec3(.023,.068,.20), altitude);
        vec3 night = mix(vec3(.125,.26,.425), vec3(.008,.023,.074), altitude);
        vec3 sky = day*phase.x + dusk*phase.y + night*phase.z;
        float warmth = .64 + .36*cos(3.6*d.x - .4);
        sky += horizon*(vec3(.21,.10,.01)*phase.x + warmth*
          (vec3(.43,.145,-.10)*phase.y + vec3(.20,.071,.022)*phase.z));

        vec3 sun = normalize(vec3(sin(bearing),.19 + .4*phase.x + .19*phase.z,-cos(bearing)));
        float r = length(d - sun);
        float disk = 1. - smoothstep(.012,.015,r);
        vec3 rays = mix(vec3(1.,.8,.53), vec3(.55,.75,1.), phase.z);
        sky += rays * ((.55 - .43*phase.z)*exp(-r*7.) + .37*exp(-r*45.));
        sky = mix(sky, vec3(1.,.98,.91), disk);
        vec2 stars = floor(d.xy*850.);
        float star = fract(52.982*fract(dot(stars, vec2(.06711,.005837))));
        sky += smoothstep(.9987,1.,star)*(.47+.11*sin(time+star*134.))*
               smoothstep(.15,.52,y) * phase.z;

        // Intersect a high, wind-driven cloud deck. A lower layer thickens
        // the ceiling with overcast conditions, rain or snow.
        vec2 uv = d.xz / (y+.085) * .027;
        uv.x -= drift;
        float bank = field(uv);
        float cover = max(clouds,gloom*.87);
        float edge = .79 - .44*cover;
        float density = smoothstep(edge-.09,edge+.13,bank);
        float veil = smoothstep(.0,.1,y)*min(1.,cover*4.)*density;
        vec3 gray = mix(mist, vec3(.94,.96,1.)*phase.x + vec3(.66,.53,.65)*phase.y
            + vec3(.13,.18,.28)*phase.z, .67);
        vec3 vapor = gray*(1.19-.52*bank) + rays*.16*exp(-r*4.)*(1.-phase.z);
        sky = mix(sky,vapor,veil*.89);
        sky = mix(sky, mist*(1.08-.39*y-.33*bank), gloom*.83);
        sky = mix(sky, mist, fog*.97);
        gl_FragColor = sRGBTransferEOTF(vec4(sky,1.));
        #include <colorspace_fragment>
      }
    `,
  })
  const dome = new THREE.Mesh(new THREE.BoxGeometry(16000, 16000, 16000), material)
  dome.renderOrder = 5
  dome.name = 'Jersey City sky'
  return dome
}
