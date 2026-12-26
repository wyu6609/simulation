// Deterministic full-model garage ray workload. Only picker CPU time is
// measured; body generation, rendering and ray construction are excluded.
export async function profilePicking(page) {
  return page.evaluate(() => {
    const {basement, Raycaster, Vector3} = window.measure
    const ray = new Raycaster(), rays=[]
    for (let i=0;i<24;i++) {
      const angle=i*Math.PI/12, x=4.1*Math.sin(angle), z=-2.35+4.1*Math.cos(angle)
      for (let j=0;j<11;j++) for (let k=0;k<5;k++) {
        const origin=new Vector3(x,.85+k*.22,z)
        const direction=new Vector3((j-5)*.23,.25+k*.31,-2.35+Math.sin(j)*1.4).sub(origin).normalize()
        rays.push({origin,direction})
      }
    }
    function sweep() {
      const out=[]
      const start=performance.now()
      for (const r of rays) {
        ray.ray.origin.copy(r.origin);ray.ray.direction.copy(r.direction)
        out.push(basement.hit(ray)?.label??'')
      }
      return {ms:performance.now()-start,out}
    }
    const expected=sweep().out, samples=[]
    for (let i=0;i<5;i++) {
      const {ms,out}=sweep()
      if (out.some((label,j)=>label!==expected[j])) throw Error('Unstable garage picking result')
      samples.push(ms)
    }
    let hash=2166136261
    for (const c of expected.join('|')) hash=Math.imul(hash^c.charCodeAt(0),16777619)
    return {rays:rays.length,matched:expected.filter(Boolean).length,hash:hash>>>0,samples}
  })
}
