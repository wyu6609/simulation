// GPU timing is optional. Some mobile drivers advertise a timer extension
// but reject queries (especially after a restore). Disable this sampler
// for the current context rather than interrupting the render loop.
export function timer(gl) {
  let ext
  try { ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') } catch {}
  let query, active = false, pending = false, ms
  function abandon() {
    const old = query, wasActive = active
    query = null
    ms = undefined
    pending = active = false
    try {
      if (old && !gl.isContextLost()) {
        if (wasActive) { try { gl.endQuery(ext.TIME_ELAPSED_EXT) } catch {} }
        gl.deleteQuery(old)
      }
    } catch {}
  }
  function disable() {
    abandon()
    ext = null
  }
  function stop() {
    try {
      if (active) {
        gl.endQuery(ext.TIME_ELAPSED_EXT)
        active = false
        pending = true
      }
      return ms
    } catch { disable() }
  }
  function start() {
    try {
      if (!ext || active || gl.isContextLost()) return
      let fresh
      if (pending) {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
          abandon()
        } else if (!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)) {
          return
        } else {
          const result = gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6
          if (Number.isFinite(result) && result > 0) fresh = ms = result
          pending = false
        }
      }
      query ??= gl.createQuery()
      if (query) {
        gl.beginQuery(ext.TIME_ELAPSED_EXT,query)
        active = true
      }
      return fresh
    } catch { disable() }
  }
  return {start,stop,dispose:abandon}
}
