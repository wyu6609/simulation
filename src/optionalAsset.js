// Give optional asset pipelines a single wall-clock deadline. On failure,
// keep startup moving with generated textures. Late results never replace
// materials already in use or retain their unused GPU resources.
export async function optionalAsset(load, timeout, discard = () => {}) {
  const controller = new AbortController()
  let clock
  const deadline = new Promise((_,reject) => {
    clock = setTimeout(() => {
      controller.abort()
      reject(Error('Optional graphics asset timed out'))
    },timeout)
  })
  const work = Promise.resolve().then(() => load(controller.signal)).then(value => {
    if (controller.signal.aborted) {
      discard(value)
      throw Error('Optional graphics asset cancelled')
    }
    return value
  })
  try {
    return await Promise.race([work,deadline])
  } finally {
    clearTimeout(clock)
    controller.abort()
  }
}
