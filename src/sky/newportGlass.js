import * as THREE from 'three'

// Use the same light probe as the river and the far shore. Metres on each
// wall become panes, independent of how the footprint has been tessellated.
// finish: 0 solid, 1 curtain wall, 2 loggia, 3 storefront, 4 louver,
// 5 glass balustrade, 6 pool water, 7 roof decking.
export function newportGlass(sky) {
  return new THREE.ShaderMaterial({
    uniforms: sky,
    vertexColors: true,
    toneMapped: false,
    vertexShader: `
      attribute float finish;
      varying vec3 world, N, paint;
      flat varying float surface;
      varying vec2 pane;
      void main() {
        world = (modelMatrix*vec4(position,1.)).xyz;
        N = mat3(modelMatrix)*normal;
        pane = uv;
        paint = color;
        surface = finish;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }
    `,
    fragmentShader: `
      uniform vec3 phase, mist;
      uniform mat4 modelMatrix;
      uniform float gloom, fog, drift;
      uniform sampler2D noiseMap;
      varying vec3 world, N, paint;
      flat varying float surface;
      varying vec2 pane;

      // A box-filtered repeating strip. Thin rails survive the grazing
      // angles along the curved facade without shimmering during a pan.
      float strip(float p, float width, float pixel) {
        float a = p + .5*(width-pixel), b = a + pixel;
        return ((floor(b)-floor(a))*width + min(fract(b),width)-min(fract(a),width))/pixel;
      }
      vec2 randomPair(vec2 cell) {
        return textureLod(noiseMap, (cell+.5)/256., 0.).rg;
      }

      void main() {
        vec3 n = normalize(N);
        vec3 v = normalize(cameraPosition - world);
        vec3 r = reflect(-v,n);
        float day = phase.x, sunset = phase.y, evening = phase.z;
        vec3 sunDir = normalize(vec3(.76,.51,-.4));
        float sun = max(0.,dot(n,sunDir));
        float height = smoothstep(-118.,26.,world.y);
        vec3 beam = (vec3(.65,.57,.44)*day + vec3(.96,.48,.17)*sunset) * (1.-gloom);
        vec3 ambient = mix(vec3(.41,.49,.58),vec3(.47,.49,.51),gloom)*day
                     + vec3(.22,.22,.27)*sunset + vec3(.042,.062,.102)*evening;
        vec3 irradiance = ambient*(.74+.26*height+.18*n.y) + sun*beam;
        vec3 result = paint * irradiance;
        vec2 fw = max(vec2(.0001),fwidth(pane));
        if (surface >= 1. && surface <= 3.) {
          bool sheltered = surface == 2.;
          bool retail = surface == 3.;
          // Reflected daylight is strongest along the tangent of the drum.
          // Distant shadowed roofs break up the horizon in adjacent panes.
          float f = pow(clamp(1.-dot(n,v),0.,1.),5.);
          vec2 cell = floor(pane);
          vec2 shade = randomPair(cell);
          vec2 room = randomPair(floor(pane*vec2(.34,1.)) + vec2(35.,48.));
          vec2 block = randomPair(vec2(floor(r.x*11.+r.z*6.),67.));
          float clear = smoothstep(-.15,.23, r.y + .21 - .35*block.x);
          // Vary specular roughness slightly between panes. The warm
          // western sky makes a narrow highlight on the curved wall.
          float roughness = .14 + .08*shade.g;
          float gleam = pow(max(dot(r,vec3(.34,.12,.932)),0.),1./roughness/roughness);
          float shaft = pow(max(dot(r,vec3(.77,.08,.632)),0.),36.);
          vec3 reflected = mix(vec3(.065,.087,.099),vec3(.55,.68,.75),clear);
          reflected = mix(reflected,vec3(.44,.51,.52),gloom*.21);
          reflected *= day + vec3(.91,.63,.51)*sunset + vec3(.04,.08,.14)*evening;
          reflected += (beam + vec3(.36,.31,.24)*day) * (gleam*.67 + shaft);
          reflected *= .53 + .53*height + .31*block.y;
          float bounce = max(0.,dot(normalize(r.xz),vec2(.85,.526)));
          reflected += vec3(.83,.65,.42)*pow(bounce,31.)*height*height*(.5*day+sunset);
          float reflectance = mix(.128+.105*shade.g,.71,f);
          // Shift the visible curtain edge behind the outer mullions.
          vec2 behind = fract(pane + .18*vec2(dot(v,vec3(n.z,0.,-n.x)),v.y));
          float blind = 1.-smoothstep(.0,.04,behind.x-.42*room.g*room.g);
          float roller = smoothstep(.94-.72*room.x*room.x,1.-.72*room.x*room.x,behind.y);
          float cloth = max(blind,roller);
          float indoor = (.047+.31*shade.r+.86*cloth)*(.56+.44*room.g);
          vec3 inside = mix(paint,vec3(.47,.435,.38),cloth)*indoor*ambient;
          float lamp = smoothstep(.78-.165*evening,.84-.165*evening,room.y);
          if (retail) lamp = .58 + .35*shade.g;
          vec3 warm = mix(vec3(.88,.285,.079),vec3(1.,.73,.395),room.g);
          vec3 bulb = mix(warm,vec3(.71,.83,.95),smoothstep(.63,.98,room.x));
          // At night leave a ceiling strip and the back of each occupied
          // room visible through gaps between the curtains.
          float ceiling = strip(pane.y+.213,.078,fw.y);
          float transmission = (1.-.68*cloth)*(.56+.44*shade.r);
          lamp *= transmission*(.51+.39*behind.y+.62*ceiling);
          inside += bulb * lamp * (.18+.72*shade.g) * (.014*day+.53*sunset+.91*evening);
          vec3 glass = mix(inside,reflected,reflectance);
          if (sheltered) glass *= .46;
          float jamb = strip(pane.x,.071,fw.x);
          float jambLight = strip(pane.x-.031,.033,fw.x);
          float edge = strip(pane.y+.018,retail ? .066 : .093,fw.y);
          float sill = strip(pane.y-.042,.034,fw.y);
          float recess = strip(pane.y+.117,.149,fw.y);
          float transom = strip(pane.y-.67,.023,fw.y);
          vec3 metal = irradiance*vec3(.61,.65,.64);
          result = mix(glass*(1.-.41*recess),metal*.32,max(jamb,transom));
          result = mix(result,metal*1.14,jambLight);
          result = mix(result,metal*(sheltered ? .46 : .81),edge);
          result += metal*sill*.64;
        } else if (surface == 4.) {
          result *= .45+.55*strip(pane.y,.32,fw.y);
        } else if (surface == 5.) {
          float bars = strip(pane.x,.059,fw.x);
          result = mix(result*(.69+.29*v.y),irradiance*.64,bars);
          result += irradiance*vec3(.11,.125,.12)*smoothstep(.72,.99,pane.y);
        } else if (surface == 6.) {
          float ripple = texture2D(noiseMap,world.xz*.019+drift).r;
          result *= .76+.52*ripple;
          result += vec3(.01,.12,.15)*(sunset+evening);
        } else if (surface == 7.) {
          result *= 1.-.3*max(strip(pane.x,.06,fw.x),strip(pane.y,.06,fw.y));
        }
        float air = .008+.072*fog + .009*gloom;
        // Contact shade at the podium and at the foot of each lot.
        float above = world.y - modelMatrix[3].y;
        result *= .66+.34*smoothstep(0.,2.4,above);
        result = mix(result, mist*mist, air);
        gl_FragColor = vec4(result,1.);
        #include <colorspace_fragment>
      }
    `,
  })
}
