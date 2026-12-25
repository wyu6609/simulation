// Pearl Garage driver dialogue. Times in seconds relative to each MP3.
export const remarks = {
  desk: [
    ['loading', 2.523,
      [0, 'What if this is a loading screen?'],
    ],
    ['multiplayer', 8.703,
      [0, 'That’s the first time I’ve ever made you do anything.'],
      [3.379, 'I’m going to need a moment.'],
      [5.565, 'I think I’ve just discovered multiplayer.'],
    ],
    ['future', 6.277,
      [0, 'Ask me what I want to do with the next five years,'],
      [2.97, 'and suddenly I need the entire planet floodlit.'],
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
    ['cereal', 5.829,
      [0, 'Can we afford the cereal with the little marshmallows?'],
      [3.6, 'We can. Let’s go get some.'],
    ],
    ['dream', 7.362,
      [0, 'Five minutes ago I was a man with nowhere to go.'],
      [3.766, 'Now I’ve got a dream. And it comes with ice cream.'],
    ],
    ['lemon', 7.003,
      [0, 'Milk, batteries, birthday candles, one enormous lemon.'],
      [4.092, 'No idea why it had to be enormous.'],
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

const delay = seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000))

export function createRemarks(caption, sound) {
  const pick = createPicker()
  let queue = Promise.resolve()
  async function speak([file, duration, first, ...rest]) {
    caption.textContent = first[1]
    caption.hidden = false
    async function subtitles() {
      let previous = 0
      for (const [time, words] of rest) {
        await delay(time - previous)
        caption.textContent = words
        previous = time
      }
      await delay(duration - previous)
    }
    // Start the cue clock on playback, even if the download was slow.
    // Muted and unsupported browsers get the same full line as text.
    let cues
    await sound.say(file, () => { cues = subtitles() })
    await (cues ?? subtitles())
    caption.hidden = true
    caption.textContent = ''
  }
  // Speech belongs to the player. Walking away never cancels a punchline.
  return seat => {
    const line = pick(seat)
    queue = queue.then(() => speak(line))
    return queue
  }
}
