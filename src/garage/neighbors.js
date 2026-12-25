import * as THREE from 'three'

// Local metres, nose toward +Z. Independent wheelbase, overhang, roof
// shoulders and glass rake keep the cars distinct from the next stall.
const cars = [
  { name:'Graphite SUV', x:-7.4, paint:0x4e545e, w:.963, half:2.36, axle:1.37, tire:.371,
    sill:.201, nose:.986, cowl:1.087, tail:1.127, start:1.21, end:-2.19,
    roof:[[.61,1.60,.742],[.38,1.67,.718],[.11,1.693,.722],[-1.35,1.673,.717],[-1.85,1.61,.73]] },
  { name:'Pearl electric sedan', x:-4, paint:0xf1f4f4, w:.937, half:2.32, axle:1.414, tire:.337,
    sill:.142, nose:.701, cowl:.892, tail:.964, start:1.26, end:-1.973,
    roof:[[.427,1.322,.673],[.2,1.384,.653],[-.124,1.423,.647],[-.591,1.406,.647],[-.902,1.337,.653]] },
  { name:'Obsidian sport sedan', x:4, paint:0x171b23, w:.932, half:2.386, axle:1.42, tire:.335,
    sill:.143, nose:.767, cowl:.922, tail:.983, start:1.132, end:-1.653,
    roof:[[.493,1.342,.686],[.287,1.399,.665],[-.102,1.427,.649],[-.677,1.408,.65],[-.916,1.343,.669]] },
  { name:'Silver hatchback', x:7.4, paint:0xb6bec6, w:.902, half:2.149, axle:1.306, tire:.32,
    sill:.156, nose:.741, cowl:.926, tail:.989, start:1.141, end:-2.018,
    roof:[[.488,1.375,.671],[.273,1.433,.662],[-.105,1.454,.646],[-1.028,1.435,.658],[-1.592,1.385,.657]] },
]

const sides = [-1,1]
const steps = (n,fn) => Array.from({length:n+1},(_,i)=>fn(i/n,i))
const mix = (a,b,u) => a+(b-a)*u
const between = (a,b,u) => a.map((v,k)=>mix(v,b[k],u))
const offset = ([x,y,z],dx,dy,dz) => [x+dx,y+dy,z+dz]
const black = [0x10141b,.59,.12], rubber = [0x232529,.87,.03], dark = [0x31383f,.34,.62]
const bright = [0xdce1e5,.25,.78], alloy = [0x9da9b3,.29,.76], lens = [0xe4f7ff,.12,.27]
const red = [0xab1d27,.22,.43], ruby = [0x5f101b,.25,.38], amber = [0xf79b32,.23,.17]
const leather = [0x303038,.7,0], tint = [0x243547,.135,.19]

// Share vertices across a curved panel. Split only at seams, creases and
// material changes. Each car has one opaque batch and one glazing batch.
function panels() {
  const coords = [], colors = [], finish = [], indices = []
  const color = new THREE.Color()
  function grid([rgb,rough,metal],rows) {
    color.set(rgb)
    const n = rows[0].length
    const same = (a,b)=>a[0]===b[0] && a[1]===b[1] && a[2]===b[2]
    for (let i=0;i<rows.length;i++) {
      for (let j=0;j<n;j++) {
        const k = coords.length/3
        coords.push(...rows[i][j])
        colors.push(Math.round(color.r*65535),Math.round(color.g*65535),Math.round(color.b*65535))
        finish.push(Math.round(rough*255),Math.round(metal*255))
        if (!i || !j) continue
        // Clipped wheel openings and converging trim strips collapse
        // to a triangle. Omit the empty half of each clipped quad.
        const a=rows[i-1][j-1], b=rows[i-1][j], c=rows[i][j-1], d=rows[i][j]
        if (same(b,c)) continue
        if (!same(a,b) && !same(a,c)) indices.push(k-n-1,k-n,k-1)
        if (!same(b,d) && !same(c,d)) indices.push(k-1,k-n,k)

      }
    }
  }
  function strip(surface,a,b) { grid(surface,[a,b]) }
  function solid(surface,x,y,z,w,h,d,bevel=.012,lean=0) {
    const s = w/2, l = d/2, r = Math.min(bevel,s*.8,l*.8)
    const row = dy => [
      [-s+r,-l],[s-r,-l],[s,-l+r],[s,l-r],[s-r,l],[-s+r,l],[-s,l-r],[-s,-l+r],[-s+r,-l],
    ].map(([a,b])=>[x+a,y+dy,z+b-dy*lean])
    const lower=row(-h/2), upper=row(h/2)
    strip(surface,lower,upper)
    strip(surface,[upper[0],upper[7],upper[6],upper[5]],[upper[1],upper[2],upper[3],upper[4]])
  }
  function geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(coords,3))
    g.setAttribute('color',new THREE.Uint16BufferAttribute(colors,3,true))
    g.setAttribute('surface',new THREE.Uint8BufferAttribute(finish,2,true))
    g.setIndex(indices)
    g.computeVertexNormals()
    const normals = g.attributes.normal.array
    g.setAttribute('normal',new THREE.Int16BufferAttribute(Int16Array.from(normals,n=>Math.round(n*32767)),3,true))
    return g
  }
  return {grid,strip,solid,geometry}
}

// One standard lighting program for lacquer, brushed trim, tire rubber
// and lens covers. Three's environment map provides the reflected garage.
function paintFinish() {
  const m = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide})
  m.onBeforeCompile = shader=>{
    shader.vertexShader = 'attribute vec2 surface; varying vec2 finish;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nfinish = surface;')
    shader.fragmentShader = 'varying vec2 finish;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','float roughnessFactor = finish.x;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor = finish.y;')
  }
  return m
}

function bodywork(spec,index,body,glass) {
  const {w,half,axle,start,end,sill,cowl,nose,tail,tire,roof} = spec
  const {grid,strip,solid} = body
  const suv = index===0, ev = index===1, hatch = index===3
  const paint = [spec.paint,.236,ev ? .29 : .54]
  const belt = z => z>start ? mix(nose,cowl,((half-z)/(half-start))**.69)
    : mix(cowl,tail,Math.min(1,(start-z)/(start-end)))
  const arch = tire+.037
  const corner = z => Math.max(0,1-(half-Math.abs(z))/(half-axle-arch-.025))**1.35
  const curve = (x,y,z) => {
    const u=x/w
    const wrap=.232*u**4+.23*(y-.58)**2+(ev && z>0 ? .091*u*u : .029*u*u)
    return [x,y,z-Math.sign(z)*corner(z)*wrap]
  }
  const shape = [[0,-.05],[.093,-.014],[.173,-.002],[.33,-.024],[.618,-.015],[.805,0],[.904,-.006],[1,-.071]]
  function side(s,z,y,add=0) {
    const q = (y-sill)/(belt(z)-sill)
    let j=1
    while (j<shape.length-1 && shape[j][0]<q) j++
    const [lo,left]=shape[j-1], [hi,right]=shape[j]
    const taper = mix(left,right,(q-lo)/(hi-lo))
    const bulge = .017*Math.max(0,1-((Math.abs(z)-axle)/.694)**2)
    return curve(s*(w+taper+bulge+add-.024*corner(z)),y,z)
  }

  // The sill steps up into the wheel openings. The arch returns inward
  // to a dark liner, with a painted lip or wider moulded SUV cladding.
  const stations = [-half,-half+.12,end,-.75,0,.75,start,half-.12,half]
  for (const dir of sides) {
    stations.push(dir*axle-arch-.005,dir*axle+arch+.005,
      ...steps(16,t=>dir*axle-arch*Math.cos(t*Math.PI)))
  }
  stations.sort((a,b)=>a-b)
  for (const s of sides) {
    const shoulder = shape.map(([q])=>stations.map(z=>{
      const dx = Math.abs(z)-axle
      const bottom = Math.abs(dx)<arch+.00001 ? tire+Math.sqrt(Math.max(0,arch*arch-dx*dx)) : sill
      return side(s,z,Math.max(bottom,mix(sill,belt(z),q)))
    }))
    strip(suv ? rubber : dark,shoulder[0],shoulder[1])
    grid(paint,shoulder.slice(1))
    for (const dir of sides) {
      const trim = (radius,d) => {
        const along = (a,y) => side(s,dir*axle-radius*Math.cos(a),y,d)
        return [along(0,sill),...steps(16,t=>along(Math.PI*t,tire+radius*Math.sin(t*Math.PI))),along(Math.PI,sill)]
      }
      const well = trim(arch,-.32)
      strip(black,well,trim(arch,.014))
      strip(black,well,well.map(([x,,z])=>[x,sill,z]))
      strip(suv ? rubber : paint,trim(arch,.014),trim(arch+(suv ? .047 : .021),.008))
      wheel(body,s,dir,spec,index)
    }
    // Body-coloured rocker, shut lines and recessed handles.
    const seam = (z,rake) => {
      const edge = dx => shape.slice(1).map(([q])=>{
        const u = z+dx+rake*Math.max(0,1.2-2*q)
        return side(s,u,mix(sill,belt(u),q),.003)
      })
      strip(black,edge(-.0024),edge(.0024))
    }
    seam(start-.228,-.141)
    seam(-.073,.038)
    seam(-1.098,.282)
    for (const z of [.066,-.934]) {
      const y = belt(z)-.11
      solid(dark,s*(w+.005),y,z,.021,.034,.175)
      solid(ev ? dark : paint,s*(w+.019),y+.004,z,.024,.026,.153)
    }
    const y=sill+.059
    solid(suv ? alloy : dark,s*(w-.007),y,0,.037,.03,2*(axle-arch-.069))
  }
  solid(black,0,sill+.028,0,2*w-.25,.055,half*2-.4)
  const top = (z,t) => {
    const y=belt(z), x=side(1,z,y)[0]*t
    const line = Math.exp(-(((Math.abs(t)-.796)/.102)**2))
    return curve(x,y+.041*(1-t**4)+.017*line*(1-t**8),z)
  }
  for (const run of [stations.filter(z=>z>=start),stations.filter(z=>z<=end)]) {
    grid(paint,run.map(z=>steps(24,t=>top(z,2*t-1))))
    for (const s of sides) {
      const seam=du=>run.map(z=>offset(top(z,s*(.895+du)),0,.003,0))
      strip(dark,seam(-.003),seam(.003))
    }
  }

  // The roof, windscreen, rear glass and pillars meet at common rails.
  // The panoramic roof is inset on the EV. Roof racks sit on the SUV.
  const crown = ([z,y,r],t) => [t*r,y-.049*t**4,z]
  const rails = [t=>top(start,t), ...roof.map(row=>t=>crown(row,t)), t=>top(end,t)]
  const ridge = (a,b,left,right,surface,mesh) => {
    const n = right-left>1 ? 14 : 1
    const lane = rail => steps(n,t=>rail(mix(left,right,t)))
    const front=a===rails[0]
    if (front && mesh===glass) {
      mesh.grid(surface,steps(4,f=>steps(n,t=>{
        const u=mix(left,right,t)
        return offset(between(a(u),b(u),f),0,0,.026*Math.sin(t*Math.PI)*Math.sin(f*Math.PI))
      })))
    } else mesh.strip(surface,lane(a),lane(b))
  }
  for (let i=0;i<rails.length-1;i++) {
    const a=rails[i], b=rails[i+1]
    const outer=i===0 || i===5
    const panel=outer || ev
    const margin=i===5 ? .862 : .925
    const railColor=ev ? black : paint
    if (panel) {
      ridge(a,b,-margin,margin,tint,glass)
      for (const s of sides) ridge(a,b,s*margin,s,railColor,body)
    } else ridge(a,b,-1,1,paint,body)
    for (const s of sides) {
      const point = (f,v) => {
        const edge=between(a(s),b(s),f)
        return between(side(s,edge[2],belt(edge[2])),edge,v)
      }
      const line = f => [point(f,.052),point(f,.89)]
      const from = i===0 ? .134 : i===3 ? .057 : 0
      const to = i===5 ? (suv || hatch ? .15 : .47) : i===2 ? .81 : i===4 && (hatch || suv) ? .77 : 1
      glass.strip(tint,line(from),line(to))
      if (from) strip(i===3 ? black : railColor,line(0),line(from))
      if (to<1) strip(i===5 ? paint : black,line(to),line(1))
      const cap = u => [point(0,u),point(1,u)]
      strip(ev ? black : alloy,cap(0),cap(.052))
      strip(railColor,cap(.89),cap(1))
    }
  }
  if (suv) for (const s of sides) {
    const bar = h=>roof.slice(1).map(([z,y,w])=>[s*(w-.064),y+h,z])
    strip(dark,bar(-.026),bar(.032))
    strip(alloy,bar(.032),bar(.047))
    strip(alloy,bar(.047),bar(.047).map(([x,y,z])=>[x-s*.047,y,z]))
  }
  if (suv || hatch) {
    const [z,y] = roof.at(-1)
    solid(paint,0,y-.006,z-.067,1.36,.041,.195,.056)
    solid(ruby,0,y-.01,z-.17,.47,.025,.018)
  }

  for (const s of sides) {
    const z = start-.318, y = belt(z)+.102
    solid(black,s*(w-.036),y-.061,z,.197,.054,.093,.03)
    solid(black,s*(w+.061),y-.022,z,.217,.052,.143,.038)
    solid(paint,s*(w+.061),y+.024,z,.217,.059,.143,.047)
    solid(alloy,s*(w+.066),y,z-.076,.164,.068,.012,.004)
    solid(lens,s*(w+.086),y+.005,z+.076,.115,.01,.01)
  }
  // Rear-view mirror and a flush black frit along the cowl.
  const mirror = between(rails[0](0),rails[1](0),.841)
  solid(black,0,mirror[1],mirror[2]-.082,.051,.056,.136)
  solid(black,0,mirror[1]-.017,mirror[2]-.164,.239,.066,.035)
  const frit = f => steps(14,t=>{
    const u=(2*t-1)*.925
    return offset(between(rails[0](u),rails[1](u),f),0,.002,.004)
  })
  strip(black,frit(0),frit(.052))
  // Dark cabin under real smoked glass, with front and back seating.
  const cabin = end+.356
  solid(black,0,cowl-.145,(start+cabin)/2,2*w-.195,.201,start-cabin)
  solid(leather,0,cowl-.071,start-.227,2*w-.264,.117,.422,.095)
  for (const s of sides) {
    for (const z of [Math.max(-1.16,cabin+.261),-.161]) {
      const y = cowl+(suv ? .114 : .076)-(z<-.5 ? .038 : 0)
      solid(leather,s*.41,y-.128,z,.475,.388,.133,.045,.209)
      solid(black,s*.409,y+.069,z-.038,.14,.074,.051)
      solid(leather,s*.41,y+.146,z-.051,.243,.147,.116,.046)
    }
  }
  const steering = t => steps(16,u=>[.427+t*Math.cos(u*2*Math.PI),cowl+.036+t*Math.sin(u*2*Math.PI),start-.501-.052*Math.sin(u*2*Math.PI)])
  strip(rubber,steering(.148),steering(.177))
  solid(black,.427,cowl+.036,start-.499,.134,.103,.078,.024)
  solid(dark,.427,cowl+.043,start-.496,.31,.032,.023,.008)
  solid(black,.427,cowl-.044,start-.47,.045,.122,.022,.009,.36)
  solid(dark,0,cowl-.009,start-.455,ev ? .328 : .253,ev ? .226 : .132,.038)
  solid(black,0,cowl-.011,start-.479,ev ? .307 : .236,ev ? .208 : .117,.012)

  fascias({spec,index,body,paint,curve,side,top})
}

// The grille, lenses, diffuser and license plates follow the same curved
// bumper. Separate inlays catch very different reflections in the garage.
function fascias({spec,index,body,paint,curve,side,top}) {
  const {half,sill,nose,tail} = spec
  const {grid,strip,solid} = body
  const suv = index===0, ev = index===1, sport = index===2
  for (const dir of sides) {
    const front = dir===1, h=front ? nose : tail, z=dir*half
    const point=(u,y,d=0)=>{
      const p=curve(side(1,z,y)[0]*u,y,z)
      p[2]+=d*dir
      return p
    }
    const cross = u=>steps(24,t=>point(t*2-1,mix(sill,h,u)))
    strip(dark,cross(0),cross(.093))
    grid(paint,[.093,.173,.33,.618,.805,.904].map(cross).concat([steps(24,t=>top(z,t*2-1))]))
    for (const s of sides) {
      const band = (surface,keys,d=.012) => {
        const samples=[keys[0]]
        for (let j=1;j<keys.length;j++) {
          const a=keys[j-1], b=keys[j], n=Math.ceil((b[0]-a[0])*13)
          for (let k=1;k<=n;k++) samples.push(between(a,b,k/n))
        }
        const line = k=>samples.map(r=>point(s*r[0],r[k],d))
        strip(surface,line(1),line(2))
      }
      // Side marker blends the front and rear lights into the shoulder.
      const marker=(mat,height,thickness,dep)=>{
        const row=dy=>[point(.962*s,height+dy,dep),...steps(5,t=>
          side(s,z-dir*.24*t,height+dy*(1-t)+t*.024,dep-.008))]
        strip(mat,row(-thickness/2),row(thickness/2))
      }
      if (front) {
        // Flush smoked light bar with swept, segmented optics at the
        // corners. A body-coloured chin separates it from the air dam.
        if (ev) {
          band(black,[[0,.147,.209],[.723,.15,.191],[.936,.162,.178]])
          band(black,[[0,.181,.298],[.515,.178,.284],[.688,.165,.258],[.832,.192,.219]])
          for (const y of [.214,.248]) {
            band(dark,[[0,y,y+.009],[.504,y-.009,y],[.684,y-.024,y-.017]],.025)
          }
          band(dark,[[.655,.228,.261],[.759,.186,.405],[.833,.178,.459],[.906,.193,.433]])
          band(black,[[.709,.241,.253],[.826,.198,.415],[.883,.208,.422]],.024)
          band(alloy,[[.628,.26,.272],[.77,.305,.33],[.869,.417,.442]],.031)
          band(black,[[0,.593,.644],[.382,.587,.643],[.536,.548,.647],[.711,.554,.666],[.914,.626,.684],[.971,.664,.681]],.016)
          band(dark,[[0,.607,.633],[.38,.598,.633],[.557,.569,.636],[.827,.605,.666],[.916,.647,.67]],.025)
          band(lens,[[0,.626,.633],[.44,.622,.632],[.616,.629,.646],[.831,.65,.67],[.96,.669,.678]],.036)
          for (let i=0;i<5;i++) {
            const u=.506+i*.067, y=.578+i*.006
            band(alloy,[[u,y,y+.029],[u+.048,y+.004,y+.033]],.038)
            band(lens,[[u+.005,y+.006,y+.018],[u+.038,y+.008,y+.02]],.041)
          }
          band(amber,[[.83,.616,.625],[.936,.644,.657]],.039)
          marker(black,.666,.034,.016)
          marker(lens,.67,.009,.023)
          continue
        } else {
          const lower=suv ? .571 : sport ? .483 : .513
          const start=sport ? .018 : 0
          const end=sport ? .433 : .531
          const high=h-(suv ? .071 : .052)
          band(suv ? dark : bright,[[start,lower,high],[.293,lower-.018,high-.01],[end,lower+.107,high-.021]])
          band(black,[[start+.009,lower+.014,high-.015],[.298,lower+.003,high-.022],[end-.01,lower+.122,high-.035]],.021)
          if (sport) {
            for (let i=0;i<9;i++) {
              const u=.041+i*.044, y=lower+Math.max(0,u-.29)*.78
              band(dark,[[u,y+.008,high-.024],[u+.013,y+.018,high-.027]],.028)
            }
          } else {
            for (let i=0;i<(suv ? 6 : 3);i++) {
              const y=lower+.036+i*.047
              band(dark,[[0,y,y+.012],[.28,y,y+.012],[.32+Math.min(.174,i*.068),y+.01,y+.022]],.029)
            }
          }
          band(black,[[0,sill+.071,sill+.196],[.471,sill+.068,sill+.183],[.636,sill+.063,sill+.085]])
          band(suv ? alloy : dark,[[0,sill+.008,sill+.059],[.453,sill+.018,sill+.054],[.725,sill+.032,sill+.052]],.019)
          const y=sill+.092
          band(black,[[.627,y,y+.021],[.744,y-.01,lower-.047],[.91,y+.042,lower-.06]])
          band(alloy,[[.726,y+.037,y+.056],[.871,y+.071,y+.084]],.027)
        }
        const inner=sport ? .447 : .491
        const y=h-.087
        band(black,[[inner,y-.06,y+.014],[.689,y-.073,y+.033],[.881,y-.035,y+.06],[.97,y+.016,y+.058]],.016)
        band(alloy,[[inner+.027,y-.027,y+.003],[.705,y-.045,y+.022],[.899,y-.005,y+.049]],.024)
        for (const u of [.722,.812]) {
          const v=y+(u-.73)*.21
          band(dark,[[u-.032,v-.021,v+.013],[u+.029,v-.019,v+.022]],.032)
          band(lens,[[u-.017,v-.014,v+.004],[u+.015,v-.013,v+.009]],.038)
        }
        band(lens,[[inner+.012,y-.04,y-.024],[.69,y-.061,y-.041],[.84,y-.033,y-.014],[.946,y+.027,y+.043]],.034)
        band(amber,[[.902,y+.001,y+.029],[.957,y+.029,y+.046]],.037)
        marker(black,y+.032,.039,.012)
        marker(amber,y+.029,.012,.018)
      } else {
        const y=tail-.101, start=ev ? 0 : suv ? .58 : .35
        band(ruby,[[start,y-.054,y+.043],[.685,y-.078,y+.054],[.93,y-.036,y+.04],[.978,y+.012,y+.035]])
        band(red,[[start+.007,y+.004,y+.022],[.667,y-.006,y+.033],[.902,y+.012,y+.029]],.024)
        band(red,[[.612,y-.058,y-.032],[.724,y-.067,y+.028],[.869,y-.038,y+.016]],.023)
        band(alloy,[[.482,y-.034,y-.018],[.606,y-.036,y-.018]],.028)
        marker(ruby,y+.008,.065,.017)
        marker(red,y+.01,.024,.024)
        band(rubber,[[0,sill+.024,sill+.169],[.731,sill+.021,sill+.174],[.926,sill+.031,sill+.061]])
        band(red,[[.694,sill+.205,sill+.222],[.885,sill+.24,sill+.26]],.018)
        if (sport || suv) {
          band(alloy,[[.497,sill+.04,sill+.122],[.713,sill+.039,sill+.115]],.023)
          band(black,[[.518,sill+.051,sill+.111],[.69,sill+.049,sill+.104]],.035)
        }
      }
    }
    // Unbranded emblems and two-tone state plates. The short specimen
    // numbers follow the bays, without reproducing real registrations.
    const y=front ? (ev ? .514 : nose-.139) : tail-.086
    const emblem = (r,d) => steps(14,t=>point(.055*r*Math.cos(t*2*Math.PI),
      y+.039*r*Math.sin(t*2*Math.PI),d))
    strip(bright,emblem(1,.038),emblem(.725,.046))
    strip(dark,emblem(.725,.046),emblem(0,.046))
    strip(bright,[point(-.026,y+.016,.048),point(0,y-.018,.048),point(.026,y+.016,.048)],
      [point(-.028,y+.005,.048),point(0,y-.024,.048),point(.028,y+.005,.048)])
    const level=plateHeight(index,dir)
    solid(black,0,level,dir*(half+.041),.335,.177,.034)
    solid([0xffefbc,.35,.24],0,level,dir*(half+.062),.307,.152,.012,.004)
  }
}

function plateHeight(index,dir) {
  return dir===1 ? (index===0 ? .506 : .401) : cars[index].tail-.284
}

// Eight plates fit in a single small atlas and one draw. All identifiers
// are illustrative and end with the corresponding painted bay number.
function plates() {
  const canvas=document.createElement('canvas')
  canvas.width=256
  canvas.height=512
  const ctx=canvas.getContext('2d')
  ctx.textAlign='center'
  const positions=[], uv=[], ids=[]
  const labels=['SUV 036','EVC 037','GTX 039','SLV 040']
  for (const [i,{x,half}] of cars.entries()) {
    const bg=ctx.createLinearGradient(0,0,0,128)
    bg.addColorStop(0,'#f8cb65')
    bg.addColorStop(.54,'#fff2b6')
    bg.addColorStop(1,'#fbf8e7')
    ctx.fillStyle=bg
    ctx.fillRect(0,0,256,128)
    ctx.fillStyle='#24201d'
    ctx.font='italic bold 22px serif'
    ctx.fillText('New Jersey',128,22)
    ctx.font='bold 13px sans-serif'
    ctx.fillText('GARDEN STATE',128,121)
    ctx.save()
    ctx.scale(1,1.26)
    ctx.font='bold 49px monospace'
    ctx.fillText(labels[i],128,72)
    ctx.restore()
    ctx.fillRect(124,55,8,14)
    for (const u of [55,201]) for (const v of [10,118]) {
      ctx.beginPath()
      ctx.arc(u,v,3.8,0,Math.PI*2)
      ctx.fill()
    }
    ctx.translate(0,128)
    for (const dir of sides) {
      const base=positions.length/3
      const y=plateHeight(i,dir)
      for (const v of [0,1]) for (const u of [0,1]) {
        positions.push(x+dir*(u-.5)*.298,y+(v-.5)*.142,-2.35+dir*(half+.07))
        uv.push(u*.992+.004,1-(i+1-v*.984-.008)/4)
      }
      ids.push(base,base+1,base+2,base+2,base+1,base+3)
    }
  }
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  g.setIndex(ids)
  const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,color:0xe9e9e9}))
  mesh.name='B1 specimen plates'
  return mesh
}

function wheel({grid,strip,solid},s,dir,{axle,tire:r,w},index) {
  const spokes=[6,9,5,5][index], count=28
  const point=(a,t,d)=>[s*(w-.021+d),r*(1+t*Math.sin(a)),dir*axle+r*t*Math.cos(a)]
  const ring=(t,d,n=count)=>steps(n,u=>point(2*Math.PI*u,t,d))
  grid(rubber,[ring(.885,-.237),ring(1,-.205),ring(1,-.046),ring(.953,-.007),ring(.843,.002),ring(.728,-.006)])
  strip(black,ring(.729,-.006),ring(.707,-.014))
  strip(alloy,ring(.71,-.013),ring(.66,-.012))
  strip(dark,ring(.66,-.012),ring(.615,-.04))
  strip(black,ring(.615,-.04),ring(0,-.04))
  strip(dark,ring(.54,-.038),ring(.255,-.037))
  solid(index===2 ? red : alloy,s*(w-.05),r,dir*axle+r*.495,.012,.184,.07)
  for (let i=0;i<spokes;i++) {
    const a=2*Math.PI*i/spokes
    const spoke=(t,da,h,d)=>[point(a+da-h,t,d),point(a+da+h,t,d)]
    strip(index===1 ? dark : alloy,spoke(.132,0,.393,-.008),spoke(.685,.139,index===1 ? .207 : .084,-.011))
    strip(bright,spoke(.171,0,.194,-.006),spoke(.692,-.104,.042,-.008))
  }
  strip(bright,ring(.18,-.003,12),ring(.13,.004,12))
  strip(dark,ring(.13,.004,12),ring(0,.004,12))
  strip(alloy,ring(.061,.006,8),ring(0,.006,8))
}

function windshield() {
  const windows=new THREE.MeshStandardMaterial({
    color:0x142330, transparent:true, opacity:.76, roughness:.116, metalness:.36,
    depthWrite:false, side:THREE.DoubleSide,
  })
  windows.forceSinglePass=true
  // Reflect the fixed ceiling luminaires across each curved pane without
  // a second camera or a moving cube map. Fade the blur at the horizon.
  windows.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 windowPoint;\n'+shader.vertexShader.replace(
      '#include <project_vertex>','#include <project_vertex>\nwindowPoint=(modelMatrix*vec4(transformed,1.)).xyz;')
    shader.fragmentShader='varying vec3 windowPoint;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        vec2 hit=windowPoint.xz+ray.xz*(2.93-windowPoint.y)/max(.12,ray.y);
        float dx=abs(hit.x-clamp(round(hit.x/6.2),-1.,1.)*6.2);
        float dz=min(abs(hit.y-3.2),min(abs(hit.y+1.),abs(hit.y+5.4)));
        float radius=length(max(vec2(dx-1.45,dz-.072),0.));
        float sweep=.36*(1.-smoothstep(0.,.084,radius))+.063*(1.-smoothstep(0.,.42,radius));
        outgoingLight+=vec3(.85,.92,1.)*sweep*smoothstep(.12,.28,ray.y);
        #include <opaque_fragment>`)
  }
  return windows
}

export function buildNeighbors(scene) {
  const coating=paintFinish(), windows=windshield()
  const obstacles=[]
  for (const [index,spec] of cars.entries()) {
    const body=panels(), glass=panels()
    bodywork(spec,index,body,glass)
    const car=new THREE.Mesh(body.geometry(),coating)
    car.name=spec.name
    car.position.set(spec.x,0,-2.35)
    car.receiveShadow=true
    car.castShadow=true
    const panes=new THREE.Mesh(glass.geometry(),windows)
    panes.name=spec.name+' glazing'
    car.add(panes)
    scene.add(car)
    obstacles.push({x:spec.x,z:car.position.z,w:2*(spec.w+.17),d:2*spec.half+.145})
  }
  if (typeof document!=='undefined') scene.add(plates())
  return {obstacles}
}
