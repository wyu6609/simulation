import * as THREE from 'three'
import { texture } from './displays.js'

// Both units clip onto a common raceway at the back of the fridge
// cabinet. Keep the label and LED planes locked to each device face.
const router = -3.195, terminal = -2.966
const wall = 7.60, mount = wall - .036
const gatewayFace = mount - .164, ontFace = mount - .122
const ivory = 0xf6f5f1, graphite = 0x292936, trim = 0xbabac1

export function buildFios({zone,box,shadow}) {
  zone('Fios network')
  // Recessed rear sockets enter the channel directly. No projecting
  // brackets or cord loops across the exposed top of the cabinet.
  box(0xe7e3db,-3.075,2.657,(mount+wall)/2,.444,.146,wall-mount,.006)
  for (const x of [router,terminal]) {
    box(trim,x,2.568,7.579,.124,.058,.032,.004)
    box(graphite,x,2.557,7.548,.115,.008,.038)
  }
  box(ivory,router,2.666,mount-.082,.183,.224,.164,.026)
  box(trim,router,2.780,mount-.082,.137,.004,.109)
  box(0x373841,terminal,2.656,mount-.061,.213,.198,.122,.01)
  box(0x171722,terminal,2.663,ontFace-.002,.186,.149,.005)
  for (let i=0;i<8;i++) {
    box(0x14151a,terminal+.107,2.684,ontFace+.027+.009*i,.002,.056,.004)
    box(0xbfbfc5,router+.092,2.604,gatewayFace+.052+.008*i,.002,.019,.003)
  }
  shadow(-3.075,7.506,.435,.123,2.502,.29,.025)
  // A single short drop connects the channel to the wall feed.
  box(0xe7e3db,-3.08,2.542,7.585,.038,.084,.028,.004)
}

// The two printed faces and the indicator lenses share one small mipmapped
// atlas and one draw. All activity is driven by simulation time.
export function fiosIndicators(scene) {
  const map = texture(512,256,ctx=>{
    ctx.fillStyle='#191b23'
    ctx.textAlign='center'
    ctx.font='900 101px Arial, sans-serif'
    ctx.fillText('verizon',236,90)
    ctx.strokeStyle='#ec192a'
    ctx.lineWidth=14
    ctx.beginPath()
    ctx.moveTo(415,48)
    ctx.lineTo(431,81)
    ctx.lineTo(469,8)
    ctx.stroke()
    ctx.font='bold 72px Arial, sans-serif'
    ctx.fillText('fios',256,158)
    ctx.fillStyle='#fff'
    ctx.font='bold 58px Arial, sans-serif'
    ctx.fillText('FIBER   ONT',256,235)
  })
  const p = [], uv = [], id = [], ix = []
  function face(x,y,z,w,h,bottom,top,signal=0) {
    const i = id.length
    p.push(x+w/2,y-h/2,z, x-w/2,y-h/2,z, x-w/2,y+h/2,z, x+w/2,y+h/2,z)
    uv.push(0,bottom,1,bottom,1,top,0,top)
    id.push(signal,signal,signal,signal)
    ix.push(i,i+1,i+2,i,i+2,i+3)
  }
  face(router,2.71,gatewayFace-.001,.153,.053,.35,1)
  face(terminal,2.704,ontFace-.005,.153,.029,0,.32)
  face(router,2.658,gatewayFace-.002,.029,.029,0,1,1)
  for (let i=0;i<4;i++) face(terminal+.051-i*.034,2.663,ontFace-.005,.03,.03,0,1,2+i)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  g.setAttribute('signal',new THREE.Float32BufferAttribute(id,1))
  g.setIndex(ix)
  const time = {value:0}
  const m = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    uniforms:{faceMap:{value:map},time},
    vertexShader:`
      attribute float signal;
      varying vec2 v;
      varying float lamp;
      void main(){
        v=uv;
        lamp=signal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float time;
      uniform sampler2D faceMap;
      varying vec2 v;
      varying float lamp;
      void main(){
        vec4 ink=texture2D(faceMap,v);
        if(lamp>.5) {
          float r=length(v-.5);
          float pulse=lamp<2.5 ? 1. : .08+.92*step(.34,fract(time*(.67+lamp*.148)+lamp*.62));
          vec3 color=lamp<1.5 ? vec3(1.) : vec3(.046,1.,.16);
          ink=vec4(color*pulse,1.-smoothstep(.16,.46,r));
        }
        gl_FragColor=ink;
        #include <colorspace_fragment>
      }`,
  })
  const panel = new THREE.Mesh(g,m)
  panel.name = 'Verizon Fios indicators'
  scene.getObjectByName('Fios network').add(panel)
  return t => { time.value = t }
}
