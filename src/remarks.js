// Pearl Garage driver dialogue. Times in seconds relative to each MP3.
export const remarks = {
  desk: [
    ['raise', 3.369,
      [0, 'I asked for a raise.'],
      [1.911, 'The desk went up.'],
    ],
    ['fiveyears', 5.872,
      [0, 'Where do I see myself in five years?'],
      [2.994, 'Probably still trying to center this button.'],
    ],
    ['senior', 5.83,
      [0, 'How do you know you’re a senior engineer?'],
      [3.028, 'You wrote the code you’re complaining about.'],
    ],
    ['promotion', 6.812,
      [0, 'I finally got promoted.'],
      [2.32, 'Now I get invited to meetings about why we have so many meetings.'],
    ],
    ['balance', 6.114,
      [0, 'I’ve got work life balance figured out.'],
      [2.859, 'Work on the left monitor. Life on the right.'],
    ],
    ['portfolio', 6.749,
      [0, 'I built a whole apartment to show you my résumé.'],
      [3.647, 'Apparently, a single page would have been fine.'],
    ],
  ],
  couch: [
    ['minute', 3.572,
      [0, 'Anyway, I’m going to sit here for another minute.'],
    ],
    ['score', 5.532,
      [0, 'I’ve stopped keeping score.'],
      [1.99, 'Best decision I’ve made all year. Solid nine.'],
    ],
    ['adult', 6.629,
      [0, 'I wonder when I stopped playing at being an adult'],
      [2.966, 'and started taking the part so terribly seriously.'],
    ],
  ],
  stool: [
    ['focusgroup', 6.594,
      [0, 'Babe, your focus group loves the new packaging.'],
      [3.603, 'All four of them are trying to sit in the box.'],
    ],
    ['feedback', 6.172,
      [0, 'Hey, your client wants the logo bigger.'],
      [2.89, 'Sorry, that was the cat stepping on the zoom key.'],
    ],
    ['finalfile', 6.629,
      [0, 'Babe, is that the final design?'],
      [2.685, 'Or is it the one called final, final, actually final?'],
    ],
    ['deadline', 6.39,
      [0, 'Hey, can I get you a coffee?'],
      [2.218, 'Just tell me which of these twelve shades of beige you want it to be.'],
    ],
    ['swatch', 6.814,
      [0, 'Babe, I finally found the perfect name for that lipstick.'],
      [3.726, 'Kiss me. No, seriously. I need a sample.'],
    ],
    ['kerning', 5.614,
      [0, 'Babe, you’ve been staring at those two letters for ten minutes.'],
      [3.734, 'Do they need some space?'],
    ],
  ],
  bed: [
    ['tab', 5.647,
      [0, 'When you close this tab, do I sleep?'],
      [2.803, 'I’ve been trying to catch myself disappearing.'],
    ],
    ['midnight', 7.728,
      [0, 'Why does the man I am at midnight'],
      [2.671, 'get to make laws for the man I am at seven?'],
      [5.867, 'They’ve never even met.'],
    ],
    ['sleep', 5.522,
      [0, 'You go to bed, lose several hours,'],
      [2.497, 'and trust the person who wakes up to be you.'],
    ],
  ],
  toilet: [
    ['descartes', 4.561,
      [0, 'I think, therefore I am.'],
      [2.359, 'I poop, therefore I was full.'],
    ],
    ['plunger', 5.136,
      [0, 'If you love something, let it go.'],
      [2.693, 'If it comes back, get the plunger.'],
    ],
    ['identity', 5.4,
      [0, 'At what point does my poop stop being me?'],
      [2.859, 'I feel like there should be a ceremony.'],
    ],
    ['paradox', 4.118,
      [0, 'Why do we call it taking a dump,'],
      [2.203, 'when I’m clearly leaving one?'],
    ],
    ['enlightenment', 6.038,
      [0, 'I spent years trying to find my inner self.'],
      [3.28, 'Turns out I just needed more fiber.'],
    ],
    ['destiny', 5.575,
      [0, 'Do we really have free will?'],
      [2.355, 'Because I had other plans for the next twenty minutes.'],
    ],
  ],
}

export function createPicker(random = Math.random) {
  const bags = new Map()
  return (seat) => {
    const bag = bags.get(seat) ?? { remaining: [] }
    if (!bag.remaining.length) bag.remaining = remarks[seat].slice()
    const options = bag.remaining.filter(line => line !== bag.last)
    bag.last = options[Math.floor(random() * options.length)]
    bag.remaining.splice(bag.remaining.indexOf(bag.last), 1)
    bags.set(seat, bag)
    return bag.last
  }
}

export function createRemarks(caption, sound) {
  const pick = createPicker()
  let queue = Promise.resolve(), session = 0, cancelDelay

  function clear() {
    caption.hidden = true
    caption.textContent = ''
  }
  function delay(seconds) {
    return new Promise(resolve => {
      const timer = setTimeout(resolve, seconds * 1000)
      cancelDelay = () => {
        clearTimeout(timer)
        resolve()
      }
    })
  }

  async function speak([file, duration, first, ...rest], ticket) {
    if (ticket !== session) return
    caption.textContent = first[1]
    caption.hidden = false
    async function subtitles() {
      let previous = 0
      for (const [time, words] of rest) {
        await delay(time - previous)
        if (ticket !== session) return
        caption.textContent = words
        previous = time
      }
      await delay(duration - previous)
    }
    // Start the cue clock on playback, even if the download was slow.
    // Muted and unsupported browsers get the same full line as text.
    let cues
    await sound.say(file, () => {
      if (ticket === session) cues = subtitles()
    })
    if (ticket !== session) return
    await (cues ?? subtitles())
    if (ticket === session) {
      cancelDelay = null
      clear()
    }
  }
  function request(seat) {
    const ticket = session, line = pick(seat)
    queue = queue.then(() => speak(line, ticket))
    return queue
  }
  // A desk exit can interrupt a pending download, a spoken line or a
  // queued remark. Old callbacks must never overwrite a new visit.
  request.cancel = () => {
    session++
    queue = Promise.resolve()
    cancelDelay?.()
    cancelDelay = null
    clear()
    sound.stopRemark()
  }
  return request
}
