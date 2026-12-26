import { ToyPlay, toyFor } from '../historyToys'
import { LAUNDRY_AT_REST } from '../historyToys/laundryAtRest'
import { TOYS, type MakeToy } from '../historyToys/scenes'
import { makeLaundry } from '../historyToys/scenes/generalFitness'
import { settledLaundry } from '../historyToys/settleLaundry'
import { VERTEX_FLOATS } from '../historyToys/shape'
import { apply, lengthOf, sub, unit, type Mat4 } from '../historyToys/space'
import { ALL_TOYS, TOY_WORDS, toyWords, type ToyId } from '../historyToys/words'
import { POSITION_SPORTS, positionQuestion } from '../positions'
import { ALL_SPORTS } from '../sportTokens'

/** About the room a scene has on a 390 x 844 phone, in points. */
const SIZE = { width: 358, height: 440 }
const FRAME = 1 / 60
/** The slowest frame a scene keeps time with. It takes the same steps and draws a sixth as often. */
const SLOW_FRAME = 1 / 10

/** The same made-up numbers every time, so a failure can be played again. */
const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}

/** A finger's way across the scene, in shares of its width and height. One place is a tap. */
type Way = readonly (readonly [number, number])[]
const TAP: Way = [[0.35, 0.38]]
/** What gets the joke out of a scene, done in turn until it lands. Any other takes taps. */
const WAYS: Partial<Record<ToyId, readonly Way[]>> = {
  // Mowing: across and back, a little lower each time
  soccer: [0.45, 0.52, 0.59, 0.66, 0.73, 0.8].map((y) => [
    [0.05, y],
    [0.95, y],
    [0.05, y + 0.03],
  ]),
  // Past the cup, which only hops
  cricket: [[[0.2, 0.6]]],
  weightlifting: [
    [
      [0.8, 0.38],
      [0.8, 0.03],
    ],
  ],
  'general-fitness': [
    [
      [0.65, 0.38],
      [0.65, 0.73],
    ],
  ],
}

/**
 * Drawing costs far more than moving the scene on, so where no test looks at each frame only one
 * in this many is drawn: while it is played, and while it waits a minute to come to rest.
 */
const SOME = 3
const FEW = 5

function playing(id: ToyId, calm: boolean, drawOneIn = 1, size = SIZE) {
  const heard: string[] = []
  /** How many of its hits have made a sound. */
  const sounds = { count: 0 }
  let oneIn = drawOneIn
  let frames = 0
  /** The last frame was drawn, not skipped. */
  let drawn = true
  const make: MakeToy = (stage, host) => {
    const toy = TOYS[id](stage, host)
    let last = stage.drawings
    return {
      ...toy,
      draw(now) {
        drawn = frames++ % oneIn === 0
        if (drawn) toy.draw(now)
        else stage.drawings = last
        last = stage.drawings
      },
    }
  }
  const play = new ToyPlay(make, size, 'chalkboard', calm, {
    onPayoff: () => heard.push('payoff'),
    onRest: () => heard.push('rest'),
    onSound: () => sounds.count++,
  })
  /** Something is nowhere, or its shape changed again after it was drawn, so both would look alike. */
  const broken = () =>
    play.drawings.some(
      ({ move, mesh, version }) => !move.every(Number.isFinite) || version !== mesh.version
    )
  /** Every mesh it has drawn. */
  const meshes = new Set<unknown>()
  /** Moves it on until it comes to rest, where the app stops asking for frames too. */
  const run = (seconds: number, until = () => false, frame = FRAME) => {
    for (let left = seconds; left > 1e-9 && !until() && !play.still; left -= frame) {
      play.advance(frame)
      if (broken()) throw new Error(`${id} drew something wrong`)
      for (const { mesh } of play.drawings) meshes.add(mesh)
    }
  }
  const wait = (seconds: number, until?: () => boolean) => run(seconds, until, SLOW_FRAME)
  /** Until nothing moves: the same steps as `wait`, with few of its frames drawn. */
  const settle = (seconds: number) => {
    oneIn = FEW
    wait(seconds)
    oneIn = drawOneIn
  }
  const touch = (way: Way) => {
    const [[x, y], ...rest] = way
    play.down(1, x * SIZE.width, y * SIZE.height)
    run(0.07)
    let [fromX, fromY] = [x, y]
    for (const [toX, toY] of rest) {
      for (let i = 1; i <= 24; i++) {
        const t = i / 24
        play.move(
          1,
          (fromX + (toX - fromX) * t) * SIZE.width,
          (fromY + (toY - fromY) * t) * SIZE.height
        )
        run(FRAME)
      }
      ;[fromX, fromY] = [toX, toY]
    }
    play.up(1)
  }
  /** Plays until the joke lands. */
  const land = () => {
    const ways = WAYS[id] ?? [TAP]
    const before = heard.length
    for (let i = 0; i < 14 && heard.length === before; i++) {
      touch(ways[i % ways.length])
      run(1.4, () => heard.length > before)
    }
  }
  return { play, heard, sounds, meshes, run, wait, settle, touch, land, seen: () => drawn }
}

describe('the scenes on History empty', () => {
  it('has a scene and its words for every sport', () => {
    expect(Object.keys(TOYS).sort()).toEqual([...ALL_TOYS].sort())
    expect(ALL_TOYS).toEqual(expect.arrayContaining([...ALL_SPORTS]))
    const wordless = ALL_TOYS.filter((id) => {
      const { opening, payoff, picture } = TOY_WORDS[id]
      return !opening || !payoff || !picture
    })
    expect(wordless).toEqual([])
  })

  it('shows General Fitness for a sport it does not know', () => {
    expect(toyFor('quidditch')).toBe(TOYS['general-fitness'])
    expect(toyWords('quidditch')).toBe(TOY_WORDS['general-fitness'])
    expect(toyFor('quidditch', 'striking')).toBe(TOYS['general-fitness'])
  })

  it('gives each martial arts style its own scene', () => {
    for (const style of ['striking', 'grappling', 'mixed'] as const) {
      expect(toyFor('martial-arts', style)).toBe(TOYS[`martial-arts/${style}`])
      expect(toyWords('martial-arts', style)).toBe(TOY_WORDS[`martial-arts/${style}`])
    }
  })

  it('gives a jumper the high jump bar, and a sprinter the hurdle', () => {
    expect(toyFor('track-sprints-jumps', 'jumps')).toBe(TOYS['track-sprints-jumps/jumps'])
    expect(toyWords('track-sprints-jumps', 'jumps')).toBe(TOY_WORDS['track-sprints-jumps/jumps'])
    expect(toyFor('track-sprints-jumps', 'sprints')).toBe(TOYS['track-sprints-jumps'])
    expect(toyFor('track-sprints-jumps', null)).toBe(TOYS['track-sprints-jumps'])
  })

  it('keeps every position scene under a choice the athlete can still pick', () => {
    const choices = POSITION_SPORTS.flatMap((sport) =>
      positionQuestion(sport)!.choices.map(({ id }) => `${sport}/${id}`)
    )
    const own = ALL_TOYS.filter((id) => id.includes('/'))
    expect(own.filter((id) => !choices.includes(id))).toEqual([])
  })

  it.each([
    ['not sure yet', 'martial-arts', null],
    ['no answer', 'martial-arts', undefined],
    ['an id it does not know', 'martial-arts', 'fencing'],
    ['another sport’s position', 'soccer', 'striking'],
    ['a sport whose scene suits every position', 'soccer', 'goalkeeper'],
    ['a sport with no question', 'golf', 'mixed'],
  ] as const)('shows the sport’s own scene for %s', (_, sport, position) => {
    expect(toyFor(sport, position)).toBe(TOYS[sport])
    expect(toyWords(sport, position)).toBe(TOY_WORDS[sport])
  })

  it('takes only a tap to get the octopus to let go, however hard it is pulled', () => {
    const { heard, run, touch } = playing('martial-arts/grappling', false)
    const pull: Way = [
      [0.5, 0.5],
      [0.95, 0.1],
    ]
    for (let i = 0; i < 6; i++) {
      touch(pull)
      run(0.8)
    }
    expect(heard).toEqual([])
    for (let i = 0; i < 3; i++) touch(TAP)
    expect(heard).toEqual(['payoff'])
  })

  it('counts a heavy bag pulled back and let go as a hit', () => {
    const { heard, run, touch } = playing('martial-arts/striking', false)
    const swing: Way = [
      [0.5, 0.6],
      [0.95, 0.6],
    ]
    for (let i = 0; i < 3; i++) {
      touch(swing)
      run(1.4)
    }
    expect(heard).toEqual(['payoff'])
  })

  it('takes the hamster round when its wheel is spun with a finger, either way', () => {
    for (const way of [1, -1]) {
      const { play, heard, run } = playing('martial-arts/mixed', false)
      // Two turns, each in half a second
      const at = (i: number) => {
        const a = (way * i * Math.PI) / 15
        return [SIZE.width / 2 + Math.cos(a) * 55, 200 + Math.sin(a) * 55] as const
      }
      play.down(1, ...at(0))
      for (let i = 1; i <= 60; i++) {
        play.move(1, ...at(i))
        run(FRAME)
      }
      play.up(1)
      expect([way, heard]).toEqual([way, ['payoff']])
    }
  })

  it('throws the snail when the high jump bar is pulled down and let go, not when it is touched', () => {
    const { heard, run, touch } = playing('track-sprints-jumps/jumps', false)
    // The end of the bar, clear of the snail
    const pull = (to: number): Way => [
      [0.7, 0.37],
      [0.7, to],
    ]
    touch(pull(0.4))
    run(4)
    expect(heard).toEqual([])
    touch(pull(0.7))
    run(4)
    expect(heard).toEqual(['payoff'])
  })

  it('takes the snail off the high jump bar with a finger, onto the mat', () => {
    const { play, heard, run } = playing('track-sprints-jumps/jumps', false)
    const [x, y] = [0.42 * SIZE.width, 0.28 * SIZE.height]
    play.down(1, x, y)
    for (let i = 1; i <= 30; i++) {
      play.move(1, x + i * 2, y - i)
      run(FRAME)
    }
    expect(heard).toEqual([])
    play.up(1)
    run(5)
    expect(heard).toEqual(['payoff'])
  })

  it('takes the bat round the bar from a big swing either way, and lets it sleep on after a small one', () => {
    for (const way of [1, -1]) {
      const { heard, run, touch } = playing('gymnastics', false)
      const swing = (far: number): Way => [
        [0.5, 0.55],
        [0.5 + way * far, 0.55],
      ]
      touch(swing(0.06))
      run(3)
      expect([way, heard]).toEqual([way, []])
      touch(swing(0.35))
      run(3)
      expect([way, heard]).toEqual([way, ['payoff']])
    }
  })

  it.each(ALL_TOYS)(
    '%s lands its joke once, with sound, puts itself back, rests after about a minute, and wakes',
    (id) => {
      const { play, heard, sounds, meshes, run, wait, settle, touch, land } = playing(id, false)
      run(0.5)
      expect(heard).toEqual([])
      expect(sounds.count).toBe(0)
      expect(play.pace).toBe('waiting')
      land()
      expect(heard).toEqual(['payoff'])
      expect(sounds.count).toBeGreaterThan(0)
      expect(play.pace).toBe('playing')
      wait(40, () => heard.length > 1)
      wait(4)
      const made = meshes.size
      land()
      wait(40, () => heard.length > 3)
      // What moves by itself after that is silent
      wait(6)
      const { count } = sounds
      settle(75)
      expect(sounds.count).toBe(count)
      // It didn't go off again by itself, and playing it again made no new mesh
      expect(heard).toEqual(['payoff', 'rest', 'payoff', 'rest'])
      expect(meshes.size).toBe(made)
      expect(play.pace).toBe('still')
      touch(TAP)
      expect(play.pace).toBe('playing')
    }
  )

  // A throw in a frame leaves the athlete a frozen picture, so no order of touches may cause one
  it.each(
    ALL_TOYS.filter((id) => id.includes('/') || id === 'gymnastics').flatMap((id) => [
      [id, 'as usual', false] as const,
      [id, 'under Reduce Motion', true] as const,
    ])
  )('%s takes fast taps and wild drags %s, and still puts itself back', (id, _, calm) => {
    for (const seed of [1, 2, 3, 4]) {
      const { play, heard, run, wait, settle, land } = playing(id, calm, SOME)
      const random = mulberry32(seed)
      // Past the edges too: a finger can leave the canvas while it is down
      const x = () => (random() * 1.6 - 0.3) * SIZE.width
      const y = () => (random() * 1.6 - 0.3) * SIZE.height
      const middle = () => [random() * SIZE.width, (0.2 + random() * 0.5) * SIZE.height] as const
      const times = (most: number, act: () => void) => {
        for (let left = Math.ceil(random() * most); left > 0; left--) act()
      }
      /** Mostly the next frame, or none at all, and now and then a stall. */
      const frame = () => {
        const gap = random()
        if (gap < 0.7) run(FRAME)
        else if (gap < 0.75) run(0.5, undefined, 0.5)
      }
      const rounds = [
        // Taps as fast as they come, often with no frame inside one
        () =>
          times(12, () => {
            play.down(1, ...middle())
            if (random() < 0.3) frame()
            play.up(1)
            frame()
          }),
        // A long wild drag, held for a moment or let go at once
        () => {
          play.down(1, ...middle())
          times(60, () => {
            const [toX, toY] = [x(), y()]
            play.move(1, toX, toY)
            // A finger can say the same place twice
            if (random() < 0.3) play.move(1, toX, toY)
            frame()
          })
          if (random() < 0.3) run(1)
          play.up(1)
        },
        // Two fingers in no order at all, until both are up
        () => {
          times(40, () => {
            const finger = random() < 0.7 ? 1 : 2
            const what = random()
            if (what < 0.3) play.down(finger, ...middle())
            else if (what < 0.8) play.move(finger, x(), y())
            else play.up(finger)
            frame()
          })
          play.up(1)
          play.up(2)
        },
      ]
      for (let i = 0; i < 30; i++) {
        rounds[Math.floor(random() * rounds.length)]()
        // Sometimes long enough for it to put itself back, or to be caught doing it
        if (random() < 0.4) wait(random() * 12)
      }
      wait(12)
      settle(140)
      // At rest again, however it went, and as good as new
      expect([id, seed, play.pace]).toEqual([id, seed, 'still'])
      const before = heard.length
      land()
      wait(40, () => heard.length > before + 1)
      expect([id, seed, heard.slice(before)]).toEqual([id, seed, ['payoff', 'rest']])
      // Never a second payoff before it has put itself back
      expect(heard).toEqual(heard.map((_, i) => (i % 2 ? 'rest' : 'payoff')))
    }
  })

  it.each(ALL_TOYS)('%s takes three taps before its first frame', (id) => {
    const [[x, y]] = WAYS[id]?.[0] ?? TAP
    const { play, heard, wait, land } = playing(id, false, SOME)
    for (let i = 0; i < 3; i++) {
      play.down(1, x * SIZE.width, y * SIZE.height)
      play.up(1)
    }
    // If they landed the joke it is played and put away, so its line isn't left on the screen
    wait(4)
    if (heard.length) wait(40, () => heard.length > 1)
    expect([[], ['payoff', 'rest']]).toContainEqual(heard)
    heard.length = 0
    land()
    wait(40, () => heard.length > 1)
    expect(heard).toEqual(['payoff', 'rest'])
  })

  /** How far a scene is off the canvas, in points: past its sides, and its top and bottom too. */
  const offCanvas = (
    { stage, drawings }: ToyPlay,
    from: number,
    sidesOnly = false,
    size = SIZE
  ) => {
    let furthest = -Infinity
    for (const { mesh, move } of drawings.slice(from)) {
      for (let k = 0; k < mesh.vertices.length; k += VERTEX_FLOATS * 5) {
        const [x, y] = stage.toCanvas(
          apply(move, [mesh.vertices[k], mesh.vertices[k + 1], mesh.vertices[k + 2]])
        )
        furthest = Math.max(furthest, -x, x - size.width)
        if (!sidesOnly) furthest = Math.max(furthest, -y, y - size.height)
      }
    }
    return furthest
  }

  // `from` leaves out what runs off the canvas on purpose: a floor, and the beam the bag hangs from
  it.each([
    {
      id: 'martial-arts/striking',
      from: 2,
      places: [
        [0.35, 0.5],
        [0.65, 0.5],
      ],
    },
    {
      id: 'track-sprints-jumps/jumps',
      from: 1,
      places: [
        [0.5, 0.2],
        [0.35, 0.3],
      ],
    },
    {
      id: 'gymnastics',
      from: 1,
      places: [
        [0.5, 0.55],
        [0.5, 0.3],
      ],
    },
  ] as const)('keeps $id on the canvas however fast it is hit', ({ id, from, places }) => {
    const past: [number, number, number][] = []
    for (const rate of [5, 12]) {
      for (const [x, y] of places) {
        const { play, run, seen } = playing(id, false, SOME)
        let furthest = -Infinity
        for (let i = 0; i < rate * 4; i++) {
          play.down(1, x * SIZE.width, y * SIZE.height)
          play.up(1)
          run(1 / rate, () => {
            if (!seen()) return false
            // The bag's chain comes in at the top
            furthest = Math.max(furthest, offCanvas(play, from, id === 'martial-arts/striking'))
            return false
          })
        }
        if (furthest > 0) past.push([rate, x, Math.round(furthest)])
      }
    }
    expect(past).toEqual([])
  })

  /** How far the snail goes off a canvas this big, thrown this way: the finger's places, frame by frame. */
  const thrown = (size: typeof SIZE, calm: boolean, way: (from: Way[number]) => Way) => {
    const { play, run } = playing('track-sprints-jumps/jumps', calm, SOME, size)
    let furthest = -Infinity
    const look = () => {
      furthest = Math.max(furthest, offCanvas(play, 1, false, size))
      return false
    }
    const { move } = play.drawings.at(-1)!
    const [x, y] = play.stage.toCanvas([move[12], move[13], move[14]])
    play.down(1, x, y)
    for (const [toX, toY] of way([x / size.width, y / size.height])) {
      play.move(1, toX * size.width, toY * size.height)
      run(FRAME, look)
    }
    play.up(1)
    run(1.5, look)
    return Math.round(furthest)
  }

  it.each([SIZE, { width: 480, height: 500 }, { width: 280, height: 260 }])(
    'keeps a snail on a $width x $height canvas however hard it is thrown',
    (size) => {
      const past: [string, number][] = []
      for (const frames of [1, 3, 8]) {
        const off = thrown(size, false, ([x, y]) =>
          Array.from({ length: frames }, (_, i) => {
            const t = (i + 1) / frames
            return [x + 0.7 * t, y - 0.5 * t]
          })
        )
        past.push([`up in ${frames}`, off])
      }
      for (const calm of [false, true]) {
        // Lifted for half a second, then down to the mat in one frame
        const off = thrown(size, calm, ([x, y]) => [
          ...Array.from({ length: 30 }, (): Way[number] => [x, y - 0.2]),
          [x, 0.9],
        ])
        past.push([calm ? 'down, calm' : 'down', off])
      }
      expect(past.filter(([, off]) => off > 0)).toEqual([])
    }
  )

  it('lets the hamster settle without a jump', () => {
    for (const taps of [3, 4, 5, 6]) {
      const { play, run } = playing('martial-arts/mixed', false)
      for (let i = 0; i < taps; i++) {
        play.down(1, TAP[0][0] * SIZE.width, TAP[0][1] * SIZE.height)
        play.up(1)
        run(FRAME)
      }
      // From when it has fallen on its back until it gets up again
      run(3.5)
      const angles: number[] = []
      run(3.5, () => {
        // Its body: before the belt, four legs, the door's wire and the door
        const { move } = play.drawings.at(-8)!
        angles.push(Math.atan2(-move[2], move[0]))
        return false
      })
      const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
      const steps = angles.slice(1).map((angle, i) => turn(angle - angles[i]))
      const jolts = steps.slice(1).map((step, i) => Math.abs(step - steps[i]))
      expect([taps, Math.max(...jolts) < 0.02]).toEqual([taps, true])
    }
  })

  /** The most a shape's turning speeds up or slows down from one frame to the next, in radians. */
  const jolt = (moves: readonly Mat4[]) => {
    const ups = moves.map((m) => unit([m[8], m[9], m[10]]))
    const turns = ups.slice(1).map((up, i) => 2 * Math.asin(lengthOf(sub(up, ups[i])) / 2))
    return Math.max(...turns.slice(1).map((turn, i) => Math.abs(turn - turns[i])))
  }

  it('takes the bat round the bar and out of its turn without a jump', () => {
    // Its turn ends on a frame when it is tapped at once, and between two frames when it isn't
    for (const open of [0, 1.5]) {
      const { play, run, touch } = playing('gymnastics', false)
      run(open)
      touch(TAP)
      // From the end of its wind-up, which is quick on purpose
      run(0.27)
      const moves: Mat4[] = []
      run(3, () => {
        moves.push(play.drawings.at(-2)!.move)
        return false
      })
      expect([open, jolt(moves) < 0.02]).toEqual([open, true])
    }
  })

  it('takes the bat out of a second turn without a jump either, and its joke lands once', () => {
    for (const after of [5, 6, 7]) {
      const { play, heard, run, wait, touch } = playing('gymnastics', false)
      touch(TAP)
      wait(after)
      touch(TAP)
      run(0.27)
      const moves: Mat4[] = []
      run(1.6, () => {
        moves.push(play.drawings.at(-2)!.move)
        return false
      })
      expect([after, jolt(moves) < 0.02, heard]).toEqual([after, true, ['payoff']])
    }
  })

  it('lets the snail settle on the mat and climb back up without a jump', () => {
    const { play, heard, run, touch } = playing('track-sprints-jumps/jumps', false)
    // Pulled off sideways, it lands on its shell well short of upright
    touch([
      [0.42, 0.28],
      [0.56, 0.28],
    ])
    run(0.1)
    const moves: Mat4[] = []
    run(20, () => {
      moves.push(play.drawings.at(-1)!.move)
      return heard.length > 1
    })
    expect(heard).toEqual(['payoff', 'rest'])
    expect(jolt(moves)).toBeLessThan(0.12)
  })

  it.each([
    ['the wheel', 'martial-arts/mixed', TAP],
    ['the snail', 'track-sprints-jumps/jumps', TAP],
    ['the bat', 'gymnastics', TAP],
    ['the bat, when only its bar is knocked,', 'gymnastics', [[0.4, 0.3]]],
  ] as const)('stops %s soon after a tap under Reduce Motion', (_, id, way) => {
    const { play, touch, wait } = playing(id, true)
    touch(way)
    wait(30)
    expect(play.pace).toBe('still')
  })

  it('leaves the football plant alone while it goes back into the helmet', () => {
    const { play, heard, run, wait, touch, land } = playing('football', false)
    const pull: Way = [
      [0.5, 0.45],
      [0.5, 0.05],
    ]
    land()
    wait(40, () => heard.length > 1)
    touch(pull)
    expect(heard).toEqual(['payoff', 'rest'])
    run(1)
    touch(pull)
    expect(heard).toEqual(['payoff', 'rest', 'payoff'])
    expect(play.held).toBe(false)
  })

  it.each(ALL_TOYS)('%s stands still under Reduce Motion but for a touch', (id) => {
    const { play, heard, wait, settle, land } = playing(id, true, SOME)
    settle(15)
    expect(play.pace).toBe('still')
    land()
    expect(heard).toEqual(['payoff'])
    wait(40, () => heard.length > 1)
    settle(40)
    expect(heard).toEqual(['payoff', 'rest'])
    expect(play.pace).toBe('still')
  })

  it('goes on where it was when its room changes', () => {
    const { play, heard, run, touch } = playing('basketball', true)
    for (let i = 0; i < 14 && !heard.length; i++) {
      touch(TAP)
      run(1.4, () => heard.length > 0)
    }
    const before = play.stage.pointsPerMetre
    play.resize(SIZE.width / 2, SIZE.height / 2)
    run(1)
    expect(play.stage.pointsPerMetre).toBeLessThan(before)
    expect(heard).toEqual(['payoff'])
  })

  it('plays with one finger, and ignores a second', () => {
    const { play } = playing('basketball', false)
    play.down(1, 100, 100)
    play.down(2, 200, 200)
    play.up(2)
    expect(play.held).toBe(true)
    play.up(1)
    expect(play.held).toBe(false)
  })

  it('makes no sound when the system takes the finger away, until the next touch', () => {
    const { play, sounds, run, touch } = playing('martial-arts/striking', false)
    play.down(1, SIZE.width / 2, SIZE.height * 0.45)
    run(0.05)
    const { count } = sounds
    play.cancel()
    run(3)
    expect(sounds.count).toBe(count)
    touch([[0.5, 0.45]])
    run(1)
    expect(sounds.count).toBeGreaterThan(count)
  })

  it('has laundry that hangs the way the cloth settles', () => {
    const settled = settledLaundry(makeLaundry())
    for (const [name, points] of Object.entries(settled)) {
      const baked = LAUNDRY_AT_REST[name as keyof typeof LAUNDRY_AT_REST]
      const tenths = Int16Array.from(points, (metres) => Math.round(metres * 10_000))
      expect([name, baked === Buffer.from(tenths.buffer).toString('base64')]).toEqual([name, true])
    }
  })
})
