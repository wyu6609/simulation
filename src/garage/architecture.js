import * as T from 'three'
import { vestibule, lobbyFinishes } from './vestibule.js'
import { aggregate, bays, concrete, dividers, epoxy, lightsX, lightsZ, signs } from './architecturalSurfaces.js'

const ivory = 0xe3e1d9, charcoal = 0x343b43, amber = 0xeab239
const iron = 0x222934, zinc = 0xadb7bd, rubber = 0x171a1f, fire = 0xad392e
const half = Math.PI/2

// Reuse unit primitives. Positions, concrete UVs, local ambient contact
// and colors go directly into a single indexed batch per finish.
function workshop(scene,grain) {
  const materials = {
    stone: concrete(grain),
    black: new T.MeshStandardMaterial({vertexColors:true,roughness:.69,metalness:.13}),
    metal: new T.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:.62}),
    lamp: new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}),
    glass: new T.MeshStandardMaterial({color:0x9cbbcb,metalness:.21,roughness:.17,transparent:true,opacity:.25,depthWrite:false}),
    sign: signs(),
  }
  lobbyFinishes(materials,grain)
  const cube = new T.BoxGeometry()
  const disc = new T.CylinderGeometry(1,1,1,10)
  const fitting = new T.CylinderGeometry(1,1,1,8)
  const pipe = new T.CylinderGeometry(1,1,1,10,1,true)
  const plane = new T.PlaneGeometry()
  const color = new T.Color()
  const matrix = new T.Matrix4(), euler = new T.Euler()
  const p = new T.Vector3(), n = new T.Vector3()
  const groups = new Map()
  const remap = new Int16Array(128)
  function stamp(g,k,x,y,z,w,h,d,c,rx=0,ry=0,rz=0,index=0) {
    if (!groups.has(k)) groups.set(k,{points:[],normals:[],colors:[],uv:[],faces:[]})
    const {points,normals,colors,uv,faces} = groups.get(k)
    const attrs = g.attributes
    const rotation = rx || ry || rz
    if (rotation) matrix.makeRotationFromEuler(euler.set(rx,ry,rz))
    color.set(c)
    for(let i=0;i<attrs.position.count;i++) {
      p.fromBufferAttribute(attrs.position,i)
      n.fromBufferAttribute(attrs.normal,i)
      p.set(p.x*w,p.y*h,p.z*d)
      if (rotation) {
        p.applyMatrix4(matrix)
        n.applyMatrix4(matrix)
      }
      p.x+=x
      p.y+=y
      p.z+=z
      // A standing camera remains inside the bay. Strip invisible
      // horizontal caps and outward wall faces from the merged geometry.
      const flat = g===cube || Math.abs(attrs.normal.getY(i))>.999
      if (flat && ((n.y>.999 && p.y>1.9) || (n.y<-.999 && p.y<1.3) ||
          (n.z>.999 && p.z>7.64) || (n.z<-.999 && p.z<-7.98) ||
          (Math.abs(n.x)>.999 && n.x*p.x>9.98))) {
        remap[i]=-1
        continue
      }
      remap[i]=points.length/3
      points.push(p.x,p.y,p.z)
      if(k==='sign') {
        const u = attrs.uv.getX(i), v = attrs.uv.getY(i)
        const span = index===0 ? 107 : index>=3 ? 142 : 252
        uv.push((index%2*512+256+(2*u-1)*span)/1024,1-(Math.floor(index/2)*128+125-122*v)/512)
        continue
      }
      if(k!=='lamp') normals.push(n.x,n.y,n.z)
      if(k==='stone') uv.push((p.x+p.z)*.53,(p.y+p.z*Math.abs(n.y))*.53)
      if(k==='glass') continue
      const edge = Math.max(0,1-Math.min(p.y,3.15-p.y)/.84)
      const ambient = k==='lamp' ? 1 : (.99-.39*edge)*(.92+.08*n.y)
      colors.push(color.r*ambient,color.g*ambient,color.b*ambient)
    }
    const indices=g.index.array
    for (let i=0;i<indices.length;i+=3) {
      const a=remap[indices[i]], b=remap[indices[i+1]], c=remap[indices[i+2]]
      if (a>=0 && b>=0 && c>=0) faces.push(a,b,c)
    }
  }
  function box(x,y,z,w,h,d,c,k='stone',ry=0) {
    stamp(cube,k,x,y,z,w,h,d,c,0,ry)
  }
  function cylinder(x,y,z,r,l,c,k='metal',axis='y') {
    const shape = l>=3.15 ? pipe : r<.1 && y>2.6 ? fitting : disc
    stamp(shape,k,x,y,z,r,l,r,c,axis==='z' ? half : 0,0,axis==='x' ? half : 0)
  }
  function sign(index,x,y,z,w,h,yaw=0) {
    stamp(plane,'sign',x,y,z,w,h,1,ivory,0,yaw,0,index)
  }
  function bake() {
    for(const [name,{points,normals,colors,uv,faces}] of groups) {
      const g = new T.BufferGeometry()
      g.setIndex(faces)
      g.setAttribute('position',new T.Float32BufferAttribute(points,3))
      if (normals.length) g.setAttribute('normal',new T.Int16BufferAttribute(normals.map(n=>Math.round(n*32767)),3,true))
      if (colors.length) g.setAttribute('color',new T.Uint16BufferAttribute(colors.map(c=>Math.round(c*65535)),3,true))
      if (uv.length) g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      const mesh = new T.Mesh(g,materials[name])
      mesh.name='B1 '+name
      mesh.matrixAutoUpdate=false
      mesh.receiveShadow=name==='stone'
      scene.add(mesh)
    }
    cube.dispose()
    disc.dispose()
    fitting.dispose()
    pipe.dispose()
    plane.dispose()
  }
  return {box,cylinder,sign,bake}
}

function enclosure({box,cylinder,sign},obstacles) {
  box(0,3.22,0,20,.14,16,0xf9f9f5)
  // Reinforced cross beams over the supporting column rows.
  for (const z of [.19,-6.62]) {
    box(0,2.986,z,20,.328,.59,0xf3f2ed)
    for(const s of [-1,1]) box(0,3.115,z+s*.31,20,.07,.03,0xc3c5c4)
  }
  // Continuous formwork breaks, a scuff-resistant plinth and a thin
  // ochre datum stripe around the perimeter.
  for (const s of [-1,1]) {
    const a=s*8, b=s*10
    box(0,2.11,a+s*.07,20,2.08,.14,0xe5e5e1)
    box(0,.535,a+s*.07,20,1.07,.14,charcoal)
    box(0,1.05,a-s*.006,20,.058,.012,amber,'black')
    box(0,.095,a-s*.027,20,.19,.054,rubber,'black')
    box(b+s*.07,2.11,0,.14,2.08,16,0xe5e5e1)
    box(b+s*.07,.535,0,.14,1.07,16,charcoal)
    box(b-s*.006,1.05,0,.012,.058,16,amber,'black')
    box(b-s*.027,.095,0,.054,.19,16,rubber,'black')
    for (let x=-9;x<=9;x+=2) box(x,2.11,a-s*.006,.016,2.08,.012,0x8b8d89)
    for (let z=-7;z<=7;z+=2) box(b-s*.006,2.11,z,.012,2.08,.018,0x919390)
  }
  sign(2,4.52,1.8,7.968,3.76,.9,Math.PI)
  for (const [i,x] of bays.entries()) {
    // Numbered plaques above the car roofs, with slim downward wall wash.
    box(x,1.89,-7.948,.92,.51,.102,iron,'black')
    sign(3+i,x,1.89,-7.893,.87,.46)
    box(x,2.57,-7.904,1.82,.087,.192,iron,'metal')
    box(x,2.53,-7.842,1.69,.037,.116,0xffefd4,'lamp')
    for(const dx of [-.59,.59]) box(x+dx,2.62,-7.948,.044,.104,.104,zinc,'metal')
    // Low rubber stops behind the rear wheels.
    box(x,.073,-4.97,1.74,.146,.21,rubber,'black')
    for(const dx of [-.62,0,.62]) box(x+dx,.077,-4.968,.28,.158,.222,amber,'black')
    obstacles.push({x,z:-4.97,w:1.74,d:.22})
  }
  // Ribbed service shutter on the drive aisle.
  box(9.922,1.31,3.15,.155,2.62,4.83,0x4c545c,'metal')
  for(let i=0;i<18;i++) box(9.818,.13+.14*i,3.15,.055,.039,4.73,0x868d90,'metal')
  for(const z of [.66,5.64]) box(9.79,1.3,z,.24,2.6,.16,iron,'metal')
  box(9.81,2.69,3.15,.38,.35,5.24,iron,'black')
  box(8.66,2.61,3.15,.13,.38,1.27,iron,'black')
  for (const z of [2.67,3.63]) cylinder(8.66,2.965,z,.022,.34,zinc)
  sign(1,8.59,2.61,3.15,1.19,.33,-half)
  obstacles.push({x:9.86,z:3.15,w:.28,d:5.2})
  // Protected hose cabinet, standpipe, glazed inspection panel and valve.
  box(-9.88,1.34,2.84,.24,1.17,.87,0xe33325,'black')
  for(const d of [-1,1]) {
    box(-9.718,1.34+d*.478,2.84,.055,.049,.73,fire,'metal')
    box(-9.718,1.34,2.84+d*.341,.055,.92,.048,fire,'metal')
  }
  box(-9.733,1.34,3.229,.083,.129,.042,zinc,'metal')
  box(-9.724,1.34,2.594,.037,.467,.057,0xd3b076,'metal')
  box(-9.69,1.34,2.84,.008,.894,.624,ivory,'glass')
  box(-9.747,1.34,2.84,.026,.94,.68,0x30363c,'metal')
  cylinder(-9.71,1.35,2.84,.301,.031,ivory,'black','x')
  cylinder(-9.697,1.35,2.84,.12,.012,fire,'metal','x')
  cylinder(-9.69,1.575,3.57,.073,3.15,fire)
  cylinder(-9.565,2.533,3.57,.062,.25,fire,'metal','x')
  for (const y of [.3,1.28,2.51]) cylinder(-9.69,y,3.57,.089,.122,zinc)
  cylinder(-9.598,1.31,3.57,.058,.22,fire,'metal','x')
  cylinder(-9.48,1.31,3.57,.127,.06,fire,'metal','x')
  obstacles.push({x:-9.74,z:3.18,w:.52,d:1.26})
}

function structure({box,cylinder,sign},obstacles) {
  for (const x of dividers.slice(1,-1)) {
    for (const z of [.19,-6.62]) {
      const base=.68
      box(x,.53,z,base,1.06,base,charcoal)
      box(x,2.105,z,base,2.09,base,ivory)
      box(x,.096,z,.708,.192,.708,rubber,'black')
      box(x,1.053,z,.691,.076,.691,amber,'black')
      box(x,2.98,z,.892,.34,.892,0xe0dfdb)
      for (const s of [-1,1]) {
        // Paired L sections wrap all four corners of the crash plinth.
        for (const side of [-1,1]) {
          box(x+s*.299,.59,z+side*.348,.114,.804,.016,0xffc325,'black')
          box(x+s*.348,.59,z+side*.29,.016,.804,.1,0xffc325,'black')
        }
        if (z>0 || s<0) sign(0,x,1.755,z+s*.344,.475,.339,s===1 ? 0 : Math.PI)
      }
      obstacles.push({x,z,w:.71,d:.71})
      if (z<0) continue
      const d=z+.83
      cylinder(x,.041,d,.173,.082,iron)
      cylinder(x,.565,d,.112,.966,0xf7bb27,'black')
      for(const y of [.294,.86]) cylinder(x,y,d,.115,.104,0xfff1c4,'black')
      cylinder(x,1.066,d,.117,.036,0xf8cd4a,'black')
      for(const side of [-1,1]) cylinder(x+side*.136,.095,d,.017,.027,zinc)
      obstacles.push({x,z:d,w:.33,d:.33})
    }
  }
}

function overhead({box,cylinder}) {
  // Distribution trunks are suspended between light rows, with smaller
  // section seams, drop rods and dark return-air grilles.
  for (const z of [-3.35,1.7]) {
    box(0,2.92,z,20,.33,.66,0x30363b,'black')
    for(let x=-9;x<=9;x+=2) {
      box(x,2.916,z,.056,.362,.698,0x535c63,'metal')
      for(const s of [-1,1]) box(x,2.927,z+s*.379,.026,.435,.026,zinc,'metal')
      box(x,2.715,z,.07,.051,.836,zinc,'metal')
    }
    for (const x of [-7.6,-3.8,0,3.8,7.6]) {
      box(x,2.741,z,1.06,.026,.492,iron,'metal')
      for(let i=0;i<5;i++) box(x,2.72,z-.188+.094*i,1,.04,.028,0x636b6f,'metal')
    }
  }
  for (const z of [-4.38,-.514,4.39]) {
    cylinder(0,2.937,z,.052,20,fire,'metal','x')
    cylinder(0,2.99,z+.258,.077,20,0xe5e8e9,'metal','x')
    for (const x of [-8,-4,0,4,8]) {
      cylinder(x,2.936,z,.064,.122,0x782e23,'metal','x')
      cylinder(x,2.811,z,.023,.145,0xaa8958)
      cylinder(x,2.737,z,.054,.014,0xc99e69)
      box(x,3.057,z+.258,.035,.185,.03,zinc,'metal')
      cylinder(x,2.99,z+.258,.088,.075,0x71787c,'metal','x')
    }
  }
  for (const s of [-1,1]) {
    const x=9.44*s
    cylinder(x,2.533,0,.08,16,fire,'metal','z')
    cylinder(x-s*.34,2.596,0,.066,16,zinc,'metal','z')
  }
  // The narrow supply pipe has brass gate valves and a suspension clip
  // at the same station as the adjacent insulated steel line.
  for (const z of [-2.16,5.32]) {
    cylinder(0,2.91,z,.111,20,0xe1e6e9,'metal','x')
    cylinder(0,2.84,z+.244,.037,20,0xffcc32,'black','x')
    for (const x of [-8,-4,0,4,8]) {
      cylinder(x,2.91,z,.129,.074,0x919ba1,'metal','x')
      for(const side of [-1,1]) box(x,2.968,z+.117+.217*side,.026,.364,.026,zinc,'metal')
      box(x,2.774,z+.117,.05,.031,.49,0xc0cbcd,'metal')
    }
    for (const x of [-5.75,1.05,6.4]) {
      const brass=0xd6a356
      cylinder(x,2.84,z+.244,.057,.171,brass,'metal','x')
      cylinder(x,2.756,z+.244,.038,.126,brass)
      cylinder(x,2.69,z+.244,.086,.02,fire)
      cylinder(x,2.677,z+.244,.021,.015,brass)
    }
  }
  for (const x of lightsX) for (const z of lightsZ) {
    for(const s of [-1,1]) box(x+s*1.17,3.094,z,.085,.113,.127,zinc,'metal')
    box(x,2.994,z,3.08,.09,.256,0xd7dfe1,'metal')
    box(x,2.925,z,2.974,.048,.194,0xfaffff,'lamp')
  }
}

export function buildGarage(scene) {
  const grain = aggregate()
  const build = workshop(scene,grain)
  const obstacles = []
  enclosure(build,obstacles)
  structure(build,obstacles)
  vestibule(build,obstacles)
  overhead(build)
  build.bake()
  const floor = new T.Mesh(new T.PlaneGeometry(20,16).rotateX(-half),epoxy(grain,obstacles))
  floor.name = 'B1 epoxy'
  floor.receiveShadow = true
  floor.matrixAutoUpdate = false
  scene.add(floor)
  for(const s of [-1,1]) {
    obstacles.push({x:0,z:s*8.07,w:20.28,d:.14},{x:s*10.07,z:0,w:.14,d:16})
  }
  return {obstacles,floor}
}
