const jerseyTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

// Drive every clock from wall time, including after a background tab resumes.
export function createClock() {
  const faces = []
  let minute, time
  function update(now = Date.now()) {
    const next = Math.floor(now / 60000)
    if (minute === next) return
    minute = next
    time = jerseyTime.format(now)
    for (const draw of faces) draw(time)
  }
  update()
  return {
    update,
    onMinute(draw) {
      faces.push(draw)
      draw(time)
    },
  }
}
