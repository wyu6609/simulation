import * as THREE from 'three'

// Blend the original sunset pixel art with daylight and moonlit palettes in
// display space. All three bands and the river use the same window lights.
// Three builds a separate program for each target color space. The screen
// can use our display-space palette directly. Mirrors still need linear RGB.
export function paletteMaterial(options) {
  const material = new THREE.ShaderMaterial(options)
  material.onBeforeCompile = shader => {
    if (shader.outputColorSpace === THREE.SRGBColorSpace) {
      shader.fragmentShader = '#define DIRECT_SRGB_OUTPUT\n' + shader.fragmentShader
    }
  }
  return material
}

const light = `
  vec4 paletteOutput(vec3 color) {
    #ifdef DIRECT_SRGB_OUTPUT
      return vec4(color, 1.);
    #else
      return linearToOutputTexel(sRGBTransferEOTF(vec4(color, 1.)));
    #endif
  }

  uniform vec3 phase, mist;
  uniform float time, bearing, gloom, fog;
  vec3 tint(vec3 day, vec3 dusk, vec3 night) {
    return day * phase.x + dusk * phase.y + night * phase.z;
  }
`

export const cityShader =
  light +
  `
  vec3 facade(vec3 ink, float angle, float layer) {
    float windowLight = smoothstep(.976,.998,ink.r) * smoothstep(.60,.67,ink.g);
    float v = dot(ink,vec3(.26,.55,.19));
    float glow = 1. - smoothstep(0.,.38,abs(angle-bearing));
    float shade = min(1.,.75*v + .24*ink.b);
    vec3 blue = mix(vec3(.04,.22,.40), vec3(.8,.93,1.), shade);
    blue += max(0.,ink.r-ink.b) * vec3(.72,.43,.21);
    vec3 sunset = mix(ink, vec3(1.,.65,.39),.5*glow);
    // Keep a cool separation between the three shorelines at night. A
    // little reflected sky on the high glass makes the towers read as facets.
    vec3 dark = mix(vec3(.018,.043,.14), vec3(.34,.44,.70), shade*shade);
    dark += (.087 + .048*glow) * vec3(.72,.6,1.) * (1.-layer);
    vec3 city = tint(blue,sunset,dark);
    city = mix(city,mist,(.07+.2*gloom)*(1.-layer) + .11*gloom);
    vec3 lit = mix(vec3(.99,.61,.30),vec3(1.,.91,.68),smoothstep(.69,.94,ink.g));
    city = mix(city,lit,windowLight*(phase.z+.28*phase.y));
    return mix(city, mist, fog*(.96-layer*.26));
  }
`

const vertexShader = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`

export function cityBand(map, sky, layer, radius, fullHeight) {
  // The PNGs omit transparent rows above each skyline. Trim the geometry
  // to match so those fragments never sample a texture just to discard it.
  const height = fullHeight * map.image.height / 256
  const arc = 2 * Math.PI / 128
  const coast = new THREE.CylinderGeometry(radius, radius, height, 66, 1, true, arc * 31, arc * 66)
  const uv = coast.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setX(i, (31 + 66 * uv.getX(i)) / 128)

  // Both the facade and its water reflection read the original palette
  // directly. Nearest sampling preserves each one-pixel window.
  map.colorSpace = THREE.NoColorSpace
  map.magFilter = map.minFilter = THREE.NearestFilter
  map.generateMipmaps = false
  const material = paletteMaterial({
    side: THREE.BackSide,
    uniforms: { ...sky, city: { value: map }, layer: { value: layer / 2 } },
    vertexShader,
    fragmentShader: `
      uniform sampler2D city;
      uniform float layer;
      varying vec2 coord;
      ${cityShader}
      void main() {
        vec4 pixel = texture2D(city, coord);
        if (pixel.a < .4) discard;
        vec3 color = facade(pixel.rgb, (coord.x-.5)*6.2831853, layer);
        gl_FragColor = paletteOutput(color);
      }
    `,
  })
  const band = new THREE.Mesh(coast, material)
  band.position.y = height / 2
  band.renderOrder = 4 - layer
  band.scale.x = -1
  return band
}

export function skyMaterial(map, sky) {
  return paletteMaterial({
    side: THREE.BackSide,
    uniforms: { ...sky, banks: { value: map }, crop: { value: 800 / map.image.height } },
    vertexShader,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D banks;
      uniform float drift, clouds, crop;
      ${light}
      float hashStar(vec2 p) {
        vec3 q = fract(p.xyx * .1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      vec3 bank(vec3 behind, vec2 uv, float opacity) {
        vec4 pixel = texture2D(banks,uv);
        vec3 ink = sRGBTransferOETF(pixel).rgb;
        float l = smoothstep(.27,.88,ink.g);
        vec3 white = mix(vec3(.68,.81,.96),vec3(1.,1.,.98),l);
        vec3 blue = mix(vec3(.09,.12,.29),vec3(.34,.38,.65),l);
        vec3 vapor = tint(white, ink, blue);
        vapor = mix(vapor,mist*(.71+.38*l),gloom*.82);
        return mix(behind,vapor,pixel.a*opacity);
      }
      void main() {
        // Extend the haze below eye level to meet the lower river horizon.
        vec2 p = floor((coord - vec2(.5,0.))*vec2(3072.,848.) - vec2(0.,80.));
        float h = clamp(p.y / 420.,0.,1.);
        vec3 day = mix(vec3(1.,.93,.81),vec3(.39,.77,.98),smoothstep(-.02,.38,h));
        day = mix(day,vec3(.075,.29,.68),smoothstep(.15,1.,h));
        vec3 twilight = mix(vec3(1.,.88,.57),vec3(.96,.51,.59),smoothstep(0.,.25,h));
        twilight = mix(twilight,vec3(.47,.42,.69),smoothstep(.19,.58,h));
        twilight = mix(twilight,vec3(.21,.21,.45),smoothstep(.55,1.,h));
        vec3 night = mix(vec3(.55,.31,.56),vec3(.115,.185,.46),smoothstep(-.04,.29,h));
        night = mix(night,vec3(.016,.027,.126),smoothstep(.1,.86,h));
        vec3 sky = tint(day,twilight,night);
        if (phase.z + phase.y > 0.) {
          float star = hashStar(p);
          sky += smoothstep(.9965,1.,star)*(.64+.22*sin(time*1.6+star*3141.))*
            smoothstep(.05,.26,h)*(phase.z+.26*phase.y);
        }
        vec2 offset = p - vec2(bearing*488.924, 98.+phase.x*147.+phase.z*27.);
        float d = length(offset);
        vec3 aura = tint(vec3(.99,1.,.97),vec3(1.,.79,.41),vec3(.49,.68,1.));
        float radius = 31. - 12.*phase.z;
        sky = mix(sky,aura, (1.-smoothstep(radius,204.-phase.z*102.,d))*(.87-.56*phase.z));
        vec3 disc = mix(vec3(1.,.99,.84),vec3(.95,.99,1.),phase.z);
        if (d < radius) sky = disc;
        sky = mix(sky,mist*(1.05-.43*h),gloom*.94);
        float cloudY = (coord.y*848.-48.)/800.*crop;
        sky = bank(sky, vec2(coord.x-drift,cloudY), .07+.93*smoothstep(.0,.35,clouds));
        if (clouds > .48)
          sky = bank(sky, vec2(coord.x*.74+.21-drift*.6,cloudY*.57), smoothstep(.48,.94,clouds)*.86);
        sky = mix(sky,mist,.86*fog);
        gl_FragColor = paletteOutput(sky);
      }
    `,
  })
}
