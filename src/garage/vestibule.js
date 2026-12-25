import { fixtureAmbient } from './architecturalSurfaces.js'

// The elevator shares the garage material batches.
const lift=-2.65, steel=0xdbdfe0, dark=0x182029, brass=0xc29652
const front=Math.PI

export function lobbyFinishes(materials,grain) {
  // Local brushed steel highlights follow the viewer. A soft band of
  // reflected light under each downlight runs down the olive wall panels.
  materials.metal.onBeforeCompile = shader => {
    shader.uniforms.grainTile={value:grain}
    shader.vertexShader='attribute float painted; varying float paint; varying vec3 lobby;\n'+shader.vertexShader.replace(
      '#include <project_vertex>', `#include <project_vertex>
        ${fixtureAmbient}
        lobby=b1Point;
        paint=painted;`)
    shader.fragmentShader='varying float paint; varying vec3 lobby; uniform sampler2D grainTile;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.69,paint);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor=mix(metalnessFactor,.13,paint);')
      .replace(
      '#include <opaque_fragment>',`
      vec2 wall=vec2(lobby.x+2.65,lobby.y);
      float x=abs(wall.x);
      if(lobby.z>7.38 && lobby.z<7.78 && x<1.69 && wall.y<2.68) {
        vec3 sight=normalize(cameraPosition-lobby);
        if(x<.678 && wall.y<2.217 && lobby.z>7.607 && lobby.z<7.62) {
          float grain=texture2D(grainTile,wall*vec2(.094,2.92)).r-.91;
          float sweep=wall.x*.74-sight.x*1.48+grain*.23;
          float sky=smoothstep(.46,2.14,wall.y-.28*sight.y);
          float wash=.5+.5*cos(10.5*sweep+2.1);
          float gleam=pow(wash,4.);
          float base=.17+.26*sky+.11*wash+grain*.7;
          float rail=1.-smoothstep(.08,.36,abs(wall.y-1.04+sight.y*.18));
          float ao=smoothstep(0.,.14,min(.69-x,2.22-wall.y));
          vec3 brush=vec3(.99,1.,.985)*(base+.29*gleam-.084*rail)*(.59+.41*ao);
          outgoingLight=mix(outgoingLight,brush,.84);
        }
        if(lobby.z>7.47 && lobby.z<7.521 && x>.8){
          float grain=texture2D(grainTile,wall*vec2(2.,.35)).r-.9;
          float radius=max(.14,(2.76-wall.y)*.48);
          float pool=1.-smoothstep(.06,radius,abs(x-1.245));
          outgoingLight=vec3(.237,.244,.156)*(.56+grain+.34*wall.y+.73*pool);
        }
      }
      #include <opaque_fragment>`)
  }
}

export function vestibule({box,cylinder,sign},obstacles) {
  const panel=(x,y,z,w,h,d,c=steel,k='metal')=>box(lift+x,y,z,w,h,d,c,k)
  const lens=(x,y,z,r,d,c,k='metal')=>cylinder(lift+x,y,z,r,d,c,k,'z')
  // Recess with separate inner returns, satin jambs and a grooved sill.
  panel(0,1.382,7.815,3.38,2.764,.255,dark,'black')
  for(const side of [-1,1]) {
    const mirror=(x,...args)=>panel(x*side,...args)
    for (const y of [.677,1.982]) mirror(1.245,y,7.595,.882,1.302,.19,0x84855c)
    mirror(1.242,.061,7.482,.86,.122,.045,dark)
    mirror(1.671,1.318,7.48,.035,2.636,.045)
    mirror(.337,1.111,7.643,.665,2.187,.056)
    mirror(.666,1.111,7.606,.008,2.187,.007,0x787c7a)
    mirror(.006,1.111,7.61,.004,2.187,.009,0x767773)
    mirror(.748,1.131,7.551,.126,2.262,.193,0xb8bdbc)
    mirror(.805,1.134,7.443,.012,2.268,.022)
    mirror(.687,1.134,7.469,.013,2.268,.051,0xfbfcfb)
    mirror(.759,2.064,7.443,.062,.125,.025,dark)
    sign(0,lift+side*.759,2.064,7.429,.058,.04,front)
  }
  panel(0,2.269,7.55,1.622,.126,.196)
  panel(0,2.346,7.526,1.622,.029,.169,dark)
  panel(0,2.516,7.555,1.622,.303,.141,0x84855c)
  panel(0,.012,7.525,1.41,.024,.329)
  for(const z of [7.413,7.477,7.541]) panel(0,.025,z,1.35,.003,.015,dark)
  // Hall lantern and floor display.
  panel(0,2.509,7.466,.357,.156,.04,dark,'black')
  sign(0,lift-.043,2.51,7.443,.143,.102,front)
  for(let i=0;i<5;i++) panel(.092,2.489+i*.011,7.442,.088-i*.017,.011,.01,0xcff5ad,'lamp')
  // Right hand call station, illuminated up button and red recall key.
  const x=-1.067
  panel(x,1.275,7.475,.166,.65,.066,dark)
  panel(x,1.275,7.435,.152,.642,.022)
  for(const y of [1.089,1.465]) {
    const call=y<1.3
    lens(x,y,7.42,.051,.018,dark)
    lens(x,y,7.408,.043,.008,call?0xffdda1:0xe4291e,'lamp')
    lens(x,y,7.402,call?.035:.024,.01,call?0xc4c7c7:brass)
    panel(x,y,7.395,.006,.028,.008,dark)
    if(call) for(let i=0;i<3;i++) panel(x,y+.014-i*.003,7.395,.009+i*.008,.004,.009,dark)
  }
  panel(x,1.54,7.422,.124,.032,.01,0xb0271c,'black')
  panel(x,1.27,7.417,.098,.124,.019,dark)
  panel(x,1.302,7.406,.044,.008,.005,0x9fe7d1,'lamp')
  // Soffit and three recessed warm-white downlights.
  panel(0,2.909,7.615,3.424,.482,.77,0xe5e5e1,'stone')
  for(const offset of [-1.245,0,1.245]) {
    cylinder(lift+offset,2.659,7.365,.089,.023,steel)
    cylinder(lift+offset,2.644,7.365,.074,.013,0xfff0d9,'lamp')
  }
  obstacles.push({x:lift,z:7.659,w:3.425,d:.679})
}
