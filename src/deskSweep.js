import { Quaternion } from 'three'

const minTurn = .025, minSpeed = .55
const interval = minTurn / minSpeed

// At 60 or 120 Hz, one frame of a deliberate turn can be smaller than the
// jitter threshold. Measure net rotation over a short interval as well as
// the last frame. Opposing movements cancel, and fast swipes still start
// on the first frame. Both quaternion signs describe the same orientation.
function turning(from, to, dt) {
  const angle = Math.min(.3, Math.max(minTurn, minSpeed * dt))
  return Math.abs(from.dot(to)) < Math.cos(angle / 2)
}

export function deskSweep() {
  const previous = new Quaternion(), anchor = new Quaternion()
  let priorTime, anchorTime, lastTurn = -Infinity
  function reset() {
    priorTime = undefined
    lastTurn = -Infinity
  }
  function update(rotation, time, hold, prime = false) {
    if (priorTime === undefined || time < priorTime) {
      anchor.copy(rotation)
      anchorTime = time
      lastTurn = -Infinity
    } else if (time > priorTime) {
      const age = time - anchorTime
      const swipe = turning(previous, rotation, time - priorTime) ||
        (anchorTime !== priorTime && age < 2 * interval && turning(anchor, rotation, age))
      if (swipe) lastTurn = time
      if (swipe || age >= interval) {
        anchor.copy(rotation)
        anchorTime = time
      }
    }
    if (prime) lastTurn = time
    previous.copy(rotation)
    priorTime = time
    return time - lastTurn < hold
  }
  return { update, reset }
}
