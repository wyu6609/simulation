// Plan coordinates, in metres. The face of the memorial looks inland.
// Join its geometry to the plaza batch so it shares the same culling,
// weather, indirect light and draw call as the surrounding paving.
const granite = 11, bronze = 8, cast = 0x453832, patina = 0x34403b
const depth = 92
const plinth = 7.14

export function buildKatyn({ batch, falloff, lamps }) {
  const { top, wall, face } = batch
  // The treads are hollow rings, with no hidden slabs inside the shaft.
  function course(r, inner, y, h, stone, tread, finish = granite) {
    wall(stone,finish,-r,depth-r,r,depth-r,y,y+h)
    for (const side of [-r,r]) wall(stone,finish,side,depth-r,side,depth+r,y,y+h)
    if (!inner) top(tread,finish,-r,r,depth-r,depth+r,y+h)
    else {
      top(tread,finish,-r,r,depth-r,depth-inner,y+h)
      top(tread,finish,-r,r,depth+inner,depth+r,y+h)
      top(tread,finish,-r,-inner,depth-inner,depth+inner,y+h)
      top(tread,finish,inner,r,depth-inner,depth+inner,y+h)
    }
  }
  course(3.15,2.73,0,.23,0x887a68,0xc8baa4)
  course(2.73,2.32,.23,.23,0x978b79,0xd7cdb8)
  course(2.32,1.6,.46,.23,0x998c77,0xc5b8a0)
  course(1.6,1.3,.69,.42,0x978570,0xb3a68c)
  course(1.3,1.20,1.11,5.88,0xd7c7a6,0xf2dfbe)
  course(1.20,0,6.99,plinth-6.99,0x433f38,0x544c40,bronze)
  relief(batch)
  soldier(face)

  // Recessed uplights and soft contact along the lower step. Follow
  // the same projected sun direction as the adjacent trees and kiosks.
  for (let s=-3; s<=3; s+=1.5) {
    for (const r of [-3,3]) {
      falloff(r,depth+s,1.46,1.46,.62)
      falloff(s,depth+r,1.46,1.46,.62)
    }
  }
  for (let h=0; h<=7; h++) falloff(.74*h,depth+.41*h,2.65,2.65,.52)
  for (let h=8; h<=13; h++) falloff(.74*h-.36,depth+.41*h,1.54,1.36,.39)
  for (const x of [-1.9,1.9]) {
    top(0xffdda8,6,x-.15,x+.15,depth-2.1,depth-1.88,.709)
    falloff(x,depth-2,4,4,.82,1)
    lamps.push([x,.76,2-depth,0,2.8])
  }
}

function relief({ face, box }) {
  const front = depth-1.31
  const panel = (color,points,offset=0) =>
    face(color,bronze,...points.map(([x,y]) => [x,front-offset,y]))
  // Eagle with outstretched wings above a circular bronze medallion.
  for (const s of [-1,1]) {
    panel(cast,[[0,5.58],[s*.49,5.68],[s*.74,6.64],[s*.24,6.28]])
    for (let j=0; j<3; j++) {
      const y = 6.02 - .14*j
      panel(0x6d5340,[[s*.29,y],[s*.71,y+.43],[s*.57,y+.18]],.012)
    }
  }
  const rim = i => [.5*Math.cos(i*Math.PI/6),5.55+.34*Math.sin(i*Math.PI/6)]
  for (let i=0;i<12;i++) panel(0x473529,[[0,5.55],rim(i),rim(i+1)],.024)
  panel(0x715642,[[-.09,5.64],[.18,5.65],[.08,6.29],[-.15,6.37]],.036)
  panel(0x5b4436,[[-.17,6.27],[.1,6.28],[.05,6.49],[-.27,6.38]],.049)
  panel(0x79654d,[[-.09,6.46],[.04,6.46],[.09,6.58],[-.12,6.57]],.059)
  for (const s of [-1,1]) {
    panel(0x7e6246,[[s*.02,5.72],[s*.09,5.88],[s*.38,5.61],[s*.19,5.54]],.063)
    panel(0x403025,[[0,5.61],[s*.13,5.57],[s*.19,5.77]],.074)
  }
  box(0x46382c,0,front,1.3,1.29,.10,1.66,bronze)
  panel(patina,[[-.53,1.41],[.53,1.41],[.53,2.85],[-.53,2.85]],.06)
  for (let i=-1;i<=1;i++) {
    const x = i*.3
    const y = 2.36-.13*i
    panel(0x745c46,[[x-.13,1.63],[x+.10,1.56],[x+.08,y],[x-.13,y-.09]],.073)
    panel(0x996e4b,[[x-.13,y-.09],[x-.06,y-.22],[x+.08,y]],.087)
    panel(0x71523a,[[x-.1,y+.04],[x+.04,y],[x+.07,y+.18],[x-.07,y+.19]],.084)
  }

  // Thin incised strokes on the front face. No extra text atlas.
  function inscription(word,y) {
    const strokes = {
      K: '06 32 38', A: '618 35', T: '02 17', Y: '042 47', Ń: '6082 19',
      1: '317 68', 9: '430258 45', 4: '035 28', 0: '02860',
    }
    // Rows are numbered from the top. 9 is the acute accent.
    const point = i => i==='9' ? [1.83,-.67] : [i%3,Math.floor(i/3)]
    for (let i=0; i<word.length; i++) {
      const origin = (i-(word.length-1)/2)*.41-.135
      for (const stroke of strokes[word[i]].split(' ')) {
        for (let j=1; j<stroke.length; j++) {
          const [a,b] = point(stroke[j-1]), [c,d] = point(stroke[j])
          const theta = Math.atan2((b-d)*.19,(c-a)*.135)
          const dx = .026*Math.sin(theta), dy = .026*Math.cos(theta)
          const end = (u,v,s) => [origin+.135*u+s*dx,y-.19*v-s*dy]
          panel(0xffeabd,[end(a,b,1),end(c,d,1),end(c,d,-1),end(a,b,-1)])
        }
      }
    }
  }
  inscription('KATYŃ',4.76)
  inscription('1940',3.88)
}

function soldier(face) {
  // Sweep elliptical sections through the pose. Each section gives
  // x, depth offset, elevation, radii and tilt in the profile plane.
  function loft(color,sections,count=7) {
    let last
    for (const [x,d,y,rx,rd,angle=0,tone=color] of sections) {
      const a = angle * Math.PI/180
      const ring = Array.from({length:count},(_,i) => {
        const t = (i+.5)*Math.PI*2/count
        return [x+rx*Math.cos(t)*Math.cos(a),depth+d+rd*Math.sin(t),plinth+y+rx*Math.cos(t)*Math.sin(a)]
      })
      if (last) {
        for (let i=0; i<count; i++) {
          const j = (i+1)%count
          face(tone,bronze,last[i],last[j],ring[j],ring[i])
        }
      } else {
        for (let i=2;i<count;i++) face(color,bronze,ring[0],ring[i-1],ring[i])
      }
      last = ring
    }
    for (let i=2;i<count;i++) face(color,bronze,last[0],last[i-1],last[i])
  }

  // Planted boot and straight supporting leg, then the lifted boot and
  // flexed knee on the side facing the apartment.
  loft(patina,[
    [.69,.19,0,.5,.21],[.67,.19,.16,.5,.22],[.88,.19,.4,.22,.2],
    [.62,.19,1.18,.26,.23,24],[.42,.19,1.51,.27,.26,27],
    [.19,.19,1.95,.24,.24,28,cast],[-.22,.19,2.72,.35,.30,28,cast],
    [-.56,.19,3.17,.32,.30,26,cast],
  ])
  loft(cast,[
    [-.76,-.05,.87,.16,.2,-35],[-.56,-.06,1.04,.24,.22,-30,patina],
    [-.56,-.07,1.21,.39,.22,18,patina],[-.85,-.12,1.56,.22,.22,47,patina],
    [-1.3,-.2,1.98,.26,.24,47,patina],[-1.79,-.28,2.36,.28,.26,22],
    [-1.73,-.29,2.60,.34,.26,-22],[-1.16,-.33,2.92,.37,.32,-53],
    [-.56,-.29,3.17,.36,.31,-55],
  ])

  // The tunic arches backward at the chest. A narrow belt, lapels,
  // collar and cap break the highlights along its silhouette.
  loft(cast,[
    [-.51,0,2.94,.51,.59],[-.59,0,3.34,.48,.55],[-.72,0,3.62,.36,.48],
    [-.72,0,3.78,.37,.48,0,patina],[-.79,0,4.09,.48,.57,-8],
    [-.61,0,4.54,.59,.67,-20],[-.27,0,4.91,.49,.74,-32],
    [-.04,0,5.05,.35,.5,-34],[.25,0,5.31,.27,.31,-32,patina],
  ],9)
  loft(0x594532,[
    [.08,0,5.41,.38,.24,-48],[.25,0,5.64,.48,.38,-44],
    [.52,0,5.87,.39,.4,-35],[.73,0,6.00,.24,.25,-23],
  ])
  loft(patina,[
    [.49,0,5.83,.58,.49,-42],[.56,0,5.91,.51,.43,-42],
    [.66,0,6.07,.41,.38,-42],[.74,0,6.16,.22,.21,-40],
  ])
  loft(0x70503e,[[-.11,0,5.65,.12,.09],[-.13,0,5.84,.13,.11],[-.18,0,5.94,.052,.04]],5)
  for (const s of [-1,1]) {
    // Brow and cheekbone sit just below the rolled edge of the cap.
    loft(0x463529,[[-.015,s*.16,5.74,.13,.095,-39],[.07,s*.16,5.88,.14,.13,-39]],5)
    loft(cast,[
      [1.04,s*.11,3.30,.14,.10],[1.08,s*.19,3.69,.19,.18],
      [1.04,s*.37,4.08,.20,.21,21],[.54,s*.55,4.58,.23,.24,35],
      [.18,s*.59,4.89,.25,.26,37],[-.19,s*.58,4.93,.25,.24,18],
    ],6)
    loft(patina,[[-.03,s*.67,4.84,.29,.18,24],[-.08,s*.64,5.02,.23,.15,24]],6)
    loft(0x5c4636,[
      [1.21,s*.13,3.06,.14,.1],[1.17,s*.13,3.26,.20,.10],[1.04,s*.11,3.45,.12,.11],
    ],5)
    for (let i=0;i<4;i++) {
      const x = 1.03+i*.11
      loft(cast,[[x+.12*i-.1,s*.14,2.75+.045*i,.039,.043],[x,s*.13,3.14,.056,.058]],4)
    }
  }
  loft(patina,[[1.04,0,3.32,.17,.28],[1.06,0,3.49,.17,.29]],6)

  // The rifle angles up and away, with a flared wooden butt and a
  // distinct change in thickness at the receiver.
  loft(0x322f28,[
    [.1,.09,4.64,.105,.1,-66],[1.64,.30,5.31,.115,.11,-66],
    [1.74,.37,5.36,.18,.13,-66],[2.37,.49,5.64,.18,.13,-66],
    [2.51,.52,5.71,.12,.11,-66],[3.19,.64,6.02,.34,.14,-66,cast],
    [3.27,.66,6.06,.35,.15,-66,patina],
  ],6)
}
