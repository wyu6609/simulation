// A hidden actor can be built over several idle slots. If the camera
// reaches it early, finish exactly the remaining work before drawing.
// The pending generator belongs to the actor, so restarting the upload
// queue after a context loss never constructs a second copy.
export function stagedBuild(build) {
  let iterator, result
  function step() {
    if (!result?.done) result = (iterator ??= build()).next()
  }
  function finish() {
    while (!result?.done) step()
    return result.value
  }
  finish.idle = function* () {
    while (!result?.done) yield step
  }
  return finish
}
