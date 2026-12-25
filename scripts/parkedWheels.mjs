// Only the outer wheel and the visible face of each brake can be seen in
// the parked simulation. Specialize the pinned Pearl import before it
// builds any exploded-view internals. Fail loudly if an upstream boundary
// moves instead of accidentally replacing adjacent model code.
export function parkedWheels(code) {
  function replaceSection(from, until, replacement = '') {
    const start = code.indexOf(from), end = code.indexOf(until)
    if (start < 0 || end <= start || start !== code.lastIndexOf(from) || end !== code.lastIndexOf(until)) {
      throw Error('Unexpected Pearl wheel source near '+from)
    }
    code = code.slice(0,start)+replacement+code.slice(end)
  }

  // Reuse the donor's axle dimensions, brake colours, wheel casting,
  // lug heads and tread. The outboard surfaces use the existing shared
  // wheel part builder so only one brake pair is built per axle.
  replaceSection('const strutBlue =', 'const caliperGray =')
  replaceSection('// Front MacPherson strut', 'function brakeSet(front)', `// Parked SE disc and casting faces. Dimensions in millimetres, +Z outboard.
`)
  replaceSection('  const center = r - 28,', '  const steel = 0x888c91,', '  const center = r - 28;\n')
  replaceSection('  const pin = (x, y, z, rad, length, n = 16)', '  const band = (inner, outer, z, depth, gap, span)')
  replaceSection('  // Two shared draws per corner.', 'function buildWheel()', `  const brake = new T.Group();
  const assemble = partBuilder(brake);
  const finish = { vertexColors:true, side:T.DoubleSide };
  const parts = [];
  function add(color, ...surfaces) {
    const tint = new T.Color(color).toArray().map(v=>Math.round(v*255));
    for (const g of surfaces) {
      const rgb = new Uint8Array(3*g.attributes.position.count);
      for (let i=0; i<rgb.length; i+=3) rgb.set(tint,i);
      g.setAttribute('color',new T.BufferAttribute(rgb,3,true));
      parts.push(g);
    }
  }

  // Only the raised hub shoulder, outer edge and swept steel surface
  // are visible through the five spoke windows.
  add(iron, lathe([[53,30],[86,30],[86,27],[88,face+2],[92,face]],48));
  add(steel, lathe([
    [r,back],[r,face-1],[r-1,face],[r-5,face-.3],[r-6,face],
    [r-20,face],[r-20.5,face-.12],[r-21,face],[92,face],
  ],48));
  assemble('Brake rotor',0xffffff,.41,.64,parts,finish);
  parts.length = 0;

  // The shield lip follows the original carrier cutout. Retain just
  // the outboard pad, cast bridges, carrier ends and exposed bosses.
  const gap = .77, arc = front ? .49 : .42;
  add(dark,
    band(r-1,r+11,back-7,2,gap,turn-gap*2),
    band(r-(front ? 58 : 48),r-1,face+.25,14,-arc-.04,arc*2+.08),
  );
  const half = front ? 39 : 32, dy = front ? 69 : 56;
  add(casting,
    box(center-6,0,face+22,26,half*2,15,6),
    band(center-14,center+3,face+29,2,-.24,.48),
  );
  for (const dir of [-1,1]) {
    add(casting,
      box(r+9,dir*22,(face+back)/2,17,27,thickness+52,6),
      box(r-11,dir*22,face+22,54,28,16,6),
    );
    add(iron,
      box(r-6,dir*21,face+30,33,5,2),
      box(center+27,dir*dy,(face+back)/2,17,18,thickness+34,4),
      box(center,dir*dy,face+11,45,18,14,4),
    );
  }
  assemble('Caliper',0xffffff,.41,.4,parts,finish);
  const [rotor, caliper] = brake.children;
  return { caliper, rotor }
}

`)
  // Axles keep the original wheelbase, track, side rotations and caliper
  // orientations. Geometry and materials are still shared across corners.
  replaceSection('// Resolve the centre\'s world chord', 'function makeWheels()')
  replaceSection('  const strut = frontStrut();', '    for (const side of [-1, 1]) {\n      const hub = new T.Group();', `  for (const x of [-wheelbase / 2, wheelbase / 2]) {
    const { caliper, rotor } = brakeSet(x < 0);
`)
  replaceSection('      const corner = { rim, side, hub, straight: hub.rotation.y };', '      group.add(hub);\n    }\n  }\n  // Both corners')
  replaceSection('  // Both corners on each axle share their brake geometry.', '  return group\n}\n\n// As the car comes to rest')
  return code
}
