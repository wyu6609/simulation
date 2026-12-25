import { LatheGeometry, RingGeometry, TorusGeometry, Vector2 } from 'three'

// Local +X faces the room. The foot, casing and recessed steel tray follow
// the same oval profile. Heights are measured from the top of the feeding mat.
export function addFountain({ box, cyl, ball, rod, shadow, add }, x, z, y) {
  const ivory = 0xfffaed, sage = 0x83a699, deep = 0x426660
  const steel = 0xacbcc1, bright = 0xe8f1ee, graphite = 0x30494c
  const pi = Math.PI, flat = [-pi / 2, 0, 0]
  function shell(color, ...profile) {
    const path = profile.map(([r, h]) => new Vector2(r, h))
    add(new LatheGeometry(path, 32), color, x, y, z, 1.045, 1, 1)
  }
  shadow(x, z, 0.235, 0.226, y + 0.001, 0.41, 0.048)
  shell(deep, [0.136, 0], [0.143, 0.004], [0.146, 0.012])
  shell(sage, [0.146, 0.012], [0.153, 0.016], [0.157, 0.023], [0.157, 0.032])
  shell(ivory, [0.157, 0.032], [0.16, 0.04], [0.16, 0.129], [0.158, 0.137])
  shell(deep, [0.158, 0.137], [0.158, 0.14])
  shell(sage, [0.158, 0.14], [0.161, 0.144], [0.161, 0.152], [0.157, 0.158], [0.147, 0.159])
  shell(bright, [0.147, 0.159], [0.144, 0.161], [0.139, 0.161], [0.136, 0.158])
  shell(steel, [0.136, 0.158], [0.133, 0.15], [0.132, 0.147])
  shell(0x53989b, [0.133, 0.15], [0.124, 0.15])
  shell(0x97e1e1, [0.124, 0.15], [0, 0.15])

  // A capsule-shaped sight glass with an illuminated fill level.
  function gauge(color, offset, bottom, top, radius, lit = false) {
    box(color, x + offset, y + (bottom + top) / 2, z, 0.002, top - bottom, radius * 2, 0, null, lit)
    for (const h of [bottom, top])
      cyl(color, x + offset, y + h, z, radius, 0.002, 1, [0, 0, pi / 2], lit)
  }
  gauge(steel, 0.1675, 0.054, 0.111, 0.015)
  gauge(graphite, 0.169, 0.054, 0.111, 0.012)
  gauge(0x64e9ed, 0.1705, 0.054, 0.093, 0.0075, true)
  for (let i = 0; i < 4; i++)
    box(bright, x + 0.172, y + 0.06 + i * 0.013, z + 0.007, 0.001, 0.0015, 0.007)

  // A removable pump cap carries the arched spout. The water falls at
  // x + 22 mm, leaving the front half of the basin open for drinking.
  const pump = x - 0.102, jet = x + 0.022
  cyl(deep, pump, y + 0.152, z, 0.033, 0.008, 1, null, false, 20)
  cyl(ivory, pump, y + 0.164, z, 0.032, 0.019, 0.74, null, false, 20)
  cyl(sage, pump, y + 0.176, z, 0.021, 0.008)
  cyl(steel, pump, y + 0.208, z, 0.014, 0.056)
  add(new TorusGeometry(0.062, 0.014, 10, 20, pi), steel, x - 0.04, y + 0.236, z, 1, 1, 1)
  add(new TorusGeometry(0.074, 0.0016, 5, 20, pi), bright, x - 0.04, y + 0.236, z + 0.007, 1, 1, 1)
  cyl(sage, jet, y + 0.23, z, 0.017, 0.014, 0.91)
  cyl(graphite, jet, y + 0.223, z, 0.012, 0.003)
  cyl(0x65ccd9, jet, y + 0.186, z, 0.005, 0.072, 1.42)
  rod(0xd4ffff, [jet + 0.004, y + 0.152, z + 0.002], [jet + 0.006, y + 0.222, z + 0.002], 0.0016)
  ball(0xcfefed, jet, y + 0.15, z, 0.013, 0.005, 0.012)

  // Broken specular crescents share the water surface's room lighting.
  for (const [r, start, arc] of [[0.022, 0.25, 4.9], [0.044, 2.25, 3.04], [0.068, 0.24, 2.6]]) {
    add(new RingGeometry(r - 0.0026, r, 24, 1, start, arc), 0xe0ffff, jet, y + 0.1507, z, 1, 1, 1, flat)
  }
}
