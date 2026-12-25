// One reusable query. Poll only on sampling frames and never request a
// result until the driver says it is ready. A context restore needs a new
// extension handle as well as a new query object.
export function timer(gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let query, active = false, pending = false, ms
  function stop() {
    if (active) {
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      active = false
      pending = true
    }
    return ms
  }
  function dispose() {
    if (query && !gl.isContextLost()) {
      stop()
      gl.deleteQuery(query)
    }
    query = null
    ms = undefined
    pending = active = false
  }
  function start() {
    if (!ext || active || gl.isContextLost()) return
    let fresh
    if (pending) {
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        dispose()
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
  }
  return {start,stop,dispose}
}
