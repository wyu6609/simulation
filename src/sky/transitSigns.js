export function drawTransitSigns(canvas) {
  const ctx = canvas.getContext('2d')
  ctx.textBaseline = 'middle'
  const label = (row,bg,title,subtitle) => {
    const y = row*128
    ctx.fillStyle = bg
    ctx.fillRect(0,y,1024,128)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 109px sans-serif'
    ctx.save()
    ctx.scale(Math.max(1,440 / ctx.measureText(title).width),1)
    ctx.fillText(title,25,y+68,455)
    ctx.restore()
    ctx.font = 'bold 50px sans-serif'
    ctx.fillText(subtitle,505,y+66,492)
    for (const [i,c] of (row===1 ? ['#fd8033','#bd368d','#49acde'] : ['#5abce5']).entries()) {
      ctx.fillStyle = c
      ctx.fillRect(i*341,y+116,row===1 ? 342 : 1024,12)
    }
  }
  label(0,'#03447f','PATH','PORT AUTHORITY')
  label(1,'#172c49','NJ TRANSIT','Hudson-Bergen Light Rail')
  label(2,'#125889','↕  ADA','ELEVATOR')
  label(3,'#123f67','PATH','FARES  ↓')
}
