import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { vestibule, lobbyFinishes } from './vestibule.js'
import { aggregate, bays, concrete, dividers, epoxy, lightsX, lightsZ, signs } from './architecturalSurfaces.js'

const ivory = 0xe3e1d9, charcoal = 0x343b43, amber = 0xeab239
const iron = 0x222934, zinc = 0xadb7bd, rubber = 0x171a1f, fire = 0xad392e
const half = Math.PI/2

// Boxes face the standing viewer. Flip the open side toward the floor
// on stops, trim and column guards, and toward the slab on ceiling work.
function openBox() {
  const g = new T.BoxGeometry()
  const top = g.groups[2], index = Array.from(g.index.array)
  index.splice(top.start,top.count)
  g.clearGroups()
  g.setIndex(index)
  return g
}

// The unit collar is shared by pipe fittings, sprinkler heads and bollards.
// A ring fan needs neither duplicated centres nor seams on its two caps.
function collar() {
  const sides = 8
  const g = new T.CylinderGeometry(1,1,1,sides)
  const index = Array.from(g.index.array.slice(0,g.groups[0].count))
  for (const group of g.groups.slice(1)) {
    const first = g.index.getX(group.start)
    const bottom = g.attributes.normal.getY(first)<0
    const base = bottom ? first-1 : first
    for (let i=1;i<sides-1;i++) {
      if (bottom) index.push(base,base+i+1,base+i)
      else index.push(base,base+i,base+i+1)
    }
  }
  g.clearGroups()
  g.setIndex(index)
  g.deleteAttribute('uv')
  return g
}

// Store placements, not transformed copies of every fixture. Upper and
// lower columns share one concrete prototype. Box and round fixtures use
// the same brushed metal shader with one byte per instance for paint.
function workshop(scene,grain) {
  const materials = {
    stone: concrete(grain),
    metal: new T.MeshStandardMaterial({roughness:.34,metalness:.62}),
    lamp: new T.MeshBasicMaterial({color:0xfaffff,toneMapped:false}),
    glass: new T.MeshStandardMaterial({color:0x9cbbcb,metalness:.21,roughness:.17,transparent:true,opacity:.25,depthWrite:false}),
    sign: signs(),
  }
  lobbyFinishes(materials,grain)
  const stone = [], metal = [], pipes = [], lights = [], atlas = []
  const matrix = new T.Matrix4(), rotation = new T.Euler(), scale = new T.Vector3()
  const color = new T.Color()
  function place(list,x,y,z,w,h,d,c,k,rx=0,ry=0,rz=0) {
    matrix.makeRotationFromEuler(rotation.set(rx,ry,rz,'YXZ')).scale(scale.set(w,h,d)).setPosition(x,y,z)
    list.push({transform:matrix.clone(),color:c,painted:k==='black'})
  }
  function add(mesh,name) {
    mesh.name = 'B1 '+name
    mesh.matrixAutoUpdate = false
    scene.add(mesh)
  }
  function instances(list,name,g,m) {
    const mesh = new T.InstancedMesh(g,m,list.length)
    mesh.receiveShadow = m===materials.stone
    const paint = m===materials.metal ? new T.InstancedBufferAttribute(new Uint8Array(list.length),1) : null
    for (let i=0;i<list.length;i++) {
      const item = list[i]
      mesh.setMatrixAt(i,item.transform)
      if (list!==lights) mesh.setColorAt(i,color.set(item.color))
      if (paint) paint.setX(i,Number(item.painted))
    }
    if (paint) g.setAttribute('painted',paint)
    add(mesh,name)
    return mesh
  }

  // Small elevator indicators and wall lights share the unlit sign atlas.
  // The top-left white swatch lies outside all sign rectangles.
  function unlit(g,c) {
    g.deleteAttribute('normal')
    const uv = g.attributes.uv, rgb = new T.Uint16BufferAttribute(new Uint16Array(uv.count*3),3,true)
    color.set(c ?? 0xffffff)
    for (let i=0;i<uv.count;i++) {
      if (c!==undefined) uv.setXY(i,.0625,.875)
      rgb.setXYZ(i,color.r,color.g,color.b)
    }
    g.setAttribute('color',rgb)
    atlas.push(g)
  }
  function box(x,y,z,w,h,d,c,k='stone',ry=0) {
    if (k==='glass') {
      add(new T.Mesh(new T.BoxGeometry(w,h,d).translate(x,y,z),materials.glass),'glass')
    } else if (k==='lamp') {
      unlit(new T.BoxGeometry(w,h,d).rotateY(ry).translate(x,y,z),c)
    } else {
      place(k==='stone' ? stone : metal,x,y,z,w,h,d,c,k,y<1.62 ? Math.PI : 0,ry)
    }
  }
  function cylinder(x,y,z,r,l,c,k='metal',axis='y') {
    const rx = axis==='z' ? half : 0, rz = axis==='x' ? half : 0
    if (k==='lamp') unlit(new T.CylinderGeometry(r,r,l,8).rotateX(rx).rotateZ(rz).translate(x,y,z),c)
    else place(pipes,x,y,z,r,l,r,c,k,rx,0,rz)
  }
  function sign(index,x,y,z,w,h,yaw=0) {
    const g = new T.PlaneGeometry(w,h).rotateY(yaw).translate(x,y,z)
    const uv = g.attributes.uv, span = index===0 ? 107 : index>=3 ? 142 : 252
    for (let i=0;i<uv.count;i++) {
      const u = uv.getX(i), v = uv.getY(i)
      uv.setXY(i,(index%2*512+256+(2*u-1)*span)/1024,1-(Math.floor(index/2)*128+125-122*v)/512)
    }
    unlit(g)
  }
  function bake() {
    const slab = instances(stone,'stone',openBox(),materials.stone)
    const rails = instances(metal,'metal',openBox(),materials.metal)
    const pipework = instances(pipes,'pipes',collar(),materials.metal)
    for (const x of lightsX) for (const z of lightsZ) place(lights,x,2.925,z,2.974,.048,.194)
    instances(lights,'lamp',openBox(),materials.lamp)
    add(new T.Mesh(mergeGeometries(atlas),materials.sign),'sign')
    for (const part of atlas) part.dispose()
    return { slab, rails, pipework }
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
  const { slab, rails, pipework } = build.bake()
  const floor = new T.Mesh(new T.PlaneGeometry(20,16).rotateX(-half),epoxy(grain,obstacles))
  floor.name = 'B1 epoxy'
  floor.receiveShadow = true
  floor.matrixAutoUpdate = false
  scene.add(floor)
  for(const s of [-1,1]) {
    obstacles.push({x:0,z:s*8.07,w:20.28,d:.14},{x:s*10.07,z:0,w:.14,d:16})
  }
  // The shell materials are created first, so a material-sorted pass
  // would shade the polished floor and walls even behind Pearl. Let the
  // cars, signs and fixtures write depth first on the lowest tier. Keep
  // the glass in Three's transparent queue and avoid a depth prepass.
  function reduceOverdraw(enabled) {
    rails.renderOrder = pipework.renderOrder = enabled ? 1 : 0
    slab.renderOrder = floor.renderOrder = enabled ? 2 : 0
    if (!!floor.material.defines.B1_FLOOR !== enabled) {
      if (enabled) floor.material.defines.B1_FLOOR = 1
      else delete floor.material.defines.B1_FLOOR
      floor.material.needsUpdate = true
    }
    if (!!slab.material.defines.B1_STONE !== enabled) {
      if (enabled) slab.material.defines.B1_STONE = 1
      else delete slab.material.defines.B1_STONE
      slab.material.needsUpdate = true
    }
  }
  return {obstacles,floor,reduceOverdraw}
}
