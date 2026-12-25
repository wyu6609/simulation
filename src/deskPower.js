import * as THREE from 'three'

const jacket = 0x181822, clip = 0x4c4b5e, frame = 0x282936

// The plate, raceway, receptacles and wires all bake into the existing
// desk mesh. Thin slot faces share its material instead of adding decals.
export function createDeskPower(b, powerPort, primary, left) {
  const rack = b.group(0,0,0)
  const box = (...args) => b.box(rack,...args)
  const front = (geometry, color, x,y,z) => b.put(rack,geometry,color,x,y,z)
  const inset = (x,y,z,w,h,c) => front(new THREE.PlaneGeometry(w,h),c,x,y,z)
  const disc = (x,y,z,r,c) => front(new THREE.CircleGeometry(r,10),c,x,y,z)
  function lead(points,r=.004) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
    const tube = new THREE.TubeGeometry(path, points.length*3, r, 5, false)
    b.put(rack,tube,jacket,0,0,0)
  }
  function socket(x,y,z,occupied,ivory=false) {
    disc(x,y,z,.020,ivory ? 0xa39c93 : 0x12111b)
    if (occupied) {
      box(x,y,z+.016,.032,.032,.031,jacket,.004)
      b.cyl(rack,x,y,z+.038,.009,.006,.014,clip,8).rotation.x = Math.PI/2
      return [x,y,z+.045]
    }
    disc(x,y,z+.0007,.0184,ivory ? 0xfff9eb : clip)
    const dark = 0x0b0a12
    inset(x-.0065,y+.005,z+.0014,.0035,.011,dark)
    inset(x+.0065,y+.005,z+.0014,.0035,.009,dark)
    disc(x,y-.007,z+.0014,.0036,dark)
  }

  // Two duplex receptacles on the 14 cm sill wall, clear of its lip.
  box(0,.07,.1,.145,.12,.01,0xe3dbc9,.0035)
  let mains
  for (const x of [-.032,.032]) {
    disc(x,.07,.1056,.003,0x8d857c)
    inset(x,.07,.106,.004,.001,frame)
    for (const y of [.046,.094]) {
      const plug = socket(x,y,.106,x>0 && y>.07,true)
      if (plug) mains = plug
    }
  }

  // Powder-coated tray with an open rear for the feed, hung below the
  // crossbar. Low folded edges leave the switch and sockets accessible.
  box(0,.545,.29,.64,.007,.107,frame)
  box(0,.554,.342,.64,.011,.005,clip)
  for (const x of [-.305,.305]) {
    box(x,.6205,.252,.023,.144,.007,frame)
    box(x,.688,.27,.033,.009,.044,clip)
    box(x,.556,.29,.023,.015,.101,frame)
  }
  box(.02,.580,.275,.464,.063,.049,frame,.005)
  const plugs = []
  for (let i=0;i<6;i++) {
    const plug = socket(-.167+.068*i,.58,.300,i===0 || i>=4)
    if (plug) plugs.push(plug)
  }
  box(.222,.58,.301,.027,.034,.005,0x16161f)
  box(.222,.58,.305,.02,.025,.004,0xd34b36).rotation.x = .15
  b.box(rack,.222,.6,.301,.01,.002,.002,0x7ff2ad,0,true)
  // One sleeved downlead exits the back of the strip. Its service bend
  // stays in front of the sill cap, clear of the data leads above.
  b.cyl(rack,.032,.573,.242,.011,.011,.018,clip,8).rotation.x = Math.PI/2
  lead([mains,[.032,.094,.173],[.032,.110,.199],[.032,.156,.207],
    [.032,.38,.212],[.032,.531,.207],[.032,.566,.22],[.032,.573,.233]],.006)

  // Keep mains on the opposite side of each VESA clamp from video.
  function monitor(display, elbow, guide, plug) {
    b.box(display,-.047,-.074,-.059,.025,.017,.028,jacket)
    b.box(display,-.047,-.074,-.078,.014,.013,.011,clip)
    const port = z => display.localToWorld(new THREE.Vector3(-.047,-.074,z)).toArray()
    const [x,y] = elbow
    const [px] = plug
    lead([port(-.083),port(-.122),[x-.024,y-.05,.269],
      [guide,.797,.208],[guide,.785,.161],[guide,.757,.137],
      [guide,.699,.139],[guide,.67,.164],[guide,.663,.246],
      [guide,.66,.31],[px,.649,.357],[px,.617,.367],[px,.589,.361],plug])
    box(guide,.731,.162,.018,.012,.036,frame)
    box(guide,.731,.138,.018,.015,.014,clip)
  }
  monitor(left,[-.651,.919],-.46,plugs[0])
  monitor(primary,[-.09,.887],.146,plugs[1])

  const psu = powerPort.toArray()
  lead([psu,[psu[0],psu[1],psu[2]-.043],[.586,.128,.337],[.55,.195,.324],
    [.53,.42,.318],[.49,.497,.316],[.403,.518,.314],
    [.269,.518,.314],[.207,.518,.351],[.174,.542,.367],[.173,.572,.361],plugs[2]],.005)
  box(.29,.532,.314,.016,.020,.012,frame)
  box(.29,.518,.314,.016,.014,.014,clip)
}
