// Metres from the window wall. Positive depth points across the Hudson.
export const jerseyBerth = { x: 68, depth: 165.35, tide: .052 }
export const manhattanBerth = { x: 212, depth: 1034.65 }
const dwell = 22, leg = 108
export const ferrySchedule = { dwell, leg, period: 2*(dwell+leg) }

// The two tracks are images of each other about mid-channel. Cubic
// Hermite knots [seconds, x, depth, vx, vDepth] give the vessel continuous
// velocity, a cruise of about 22 knots and a slow lateral final approach.
const {x,depth} = jerseyBerth
const {x:u,depth:v} = manhattanBerth
const track = [
  [0, x, depth, 0, 0],
  [9, x+15, depth+7, 3.4, 1.7],
  [18, 117, 218, 3.1, 8.5],
  [32, 148, 366, 1.8, 11.5],
  [82, 204, 921, 1.6, 10.3],
  [94, u-10, v-26, .56, 4.2],
  [101, u-5, v-7, .62, 1.85],
  [leg, u, v, 0, 0],
]

export function ferryPose(time, out) {
  const phase = time % ferrySchedule.period
  const returning = phase >= dwell+leg
  const t = phase - (returning ? dwell+leg : 0) - dwell
  const facing = returning ? Math.PI : 0
  if (t <= 0) {
    out.x = returning ? u : x
    out.depth = returning ? v : depth
    out.heading = facing
    out.speed = 0
    return out
  }
  let i = 1
  while (track[i][0] < t) i++
  const a = track[i-1], b = track[i]
  const dt = b[0]-a[0], s = (t-a[0])/dt
  const blend = s*s*(3-2*s), slope = 6*s*(1-s)/dt
  const m = s*(1-s)*(1-s), n = -s*s*(1-s)
  const dm = (1-s)*(1-3*s), dn = s*(3*s-2)
  const dx = b[1]-a[1], dd = b[2]-a[2]
  const east = a[1]+dx*blend+dt*(m*a[3]+n*b[3])
  const across = a[2]+dd*blend+dt*(m*a[4]+n*b[4])
  const vx = dx*slope+dm*a[3]+dn*b[3], vd = dd*slope+dm*a[4]+dn*b[4]
  // Thrusters hold the hull parallel to the fenders while casting off
  // and sliding alongside. In open water the bow follows the tangent.
  const heading = Math.atan2(vd,vx)
  const r = Math.min(1,t/20), q = Math.min(1,(leg-t)/28)
  const turn = heading*r*r*(3-2*r)
  out.heading = facing + Math.PI + (turn-Math.PI)*q*q*(3-2*q)
  out.x = returning ? x+u-east : east
  out.depth = returning ? depth+v-across : across
  out.speed = Math.hypot(vx,vd)
  return out
}
