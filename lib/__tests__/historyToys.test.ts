import { ToyPlay, toyFor } from '../historyToys'
import { LAUNDRY_AT_REST } from '../historyToys/laundryAtRest'
import { TOYS } from '../historyToys/scenes'
import { makeLaundry } from '../historyToys/scenes/generalFitness'
import { settledLaundry } from '../historyToys/settleLaundry'
import { TOY_WORDS, toyWords } from '../historyToys/words'
import { ALL_SPORTS, type SportSlug } from '../sportTokens'

/** About the room a scene has on a 390 x 844 phone, in points. */
const SIZE = { width: 358, height: 440 }
const FRAME = 1 / 60

/** A finger's way across the scene, in shares of its width and height. One place is a tap. */
type Way = readonly (readonly [number, number])[]
const TAP: Way = [[0.35, 0.38]]
/** What gets the joke out of a scene, done in turn until it lands. Any other sport takes taps. */
const WAYS: Partial<Record<SportSlug, readonly Way[]>> = {
  // Mowing: across and back, a little lower each time
  soccer: [0.45, 0.52, 0.59, 0.66, 0.73, 0.8].map((y) => [
    [0.05, y],
    [0.95, y],
    [0.05, y + 0.03],
  ]),
  // Past the cup, which only hops
  cricket: [[[0.2, 0.6]]],
  gymnastics: [[[0.2, 0.62]]],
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

function playing(sport: SportSlug, calm: boolean) {
  const heard: string[] = []
  const play = new ToyPlay(toyFor(sport), SIZE, 'chalkboard', calm, {
    onPayoff: () => heard.push('payoff'),
    onRest: () => heard.push('rest'),
  })
  /** Something is nowhere, or its shape changed again after it was drawn, so both would look alike. */
  const broken = () =>
    play.drawings.some(
      ({ move, mesh, version }) => !move.every(Number.isFinite) || version !== mesh.version
    )
  /** Moves it on until it comes to rest, where the app stops asking for frames too. */
  const run = (seconds: number, until = () => false) => {
    for (let left = seconds; left > 1e-9 && !until() && !play.still; left -= FRAME) {
      play.advance(FRAME)
      if (broken()) throw new Error(`${sport} drew something wrong`)
    }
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
    const ways = WAYS[sport] ?? [TAP]
    const before = heard.length
    for (let i = 0; i < 14 && heard.length === before; i++) {
      touch(ways[i % ways.length])
      run(1.4, () => heard.length > before)
    }
  }
  return { play, heard, run, touch, land }
}

describe('the scenes on History empty', () => {
  it('has a scene and its words for every sport', () => {
    expect(Object.keys(TOYS).sort()).toEqual([...ALL_SPORTS].sort())
    const wordless = ALL_SPORTS.filter((sport) => {
      const { opening, payoff, picture } = TOY_WORDS[sport]
      return !opening || !payoff || !picture
    })
    expect(wordless).toEqual([])
  })

  it('shows General Fitness for a sport it does not know', () => {
    expect(toyFor('quidditch')).toBe(TOYS['general-fitness'])
    expect(toyWords('quidditch')).toBe(TOY_WORDS['general-fitness'])
  })

  for (const calm of [false, true]) {
    describe(calm ? 'with Reduce Motion' : 'played', () => {
      it.each(ALL_SPORTS)('%s lands its joke once, then puts itself back', (sport) => {
        const { play, heard, run, land } = playing(sport, calm)
        run(0.5)
        expect(heard).toEqual([])
        land()
        expect(heard).toEqual(['payoff'])
        run(40, () => heard.length > 1)
        // And it doesn't go off again by itself
        run(8)
        expect(heard).toEqual(['payoff', 'rest'])
        if (calm) {
          run(20)
          expect(play.still).toBe(true)
        }
      })
    })
  }

  it('stands still under Reduce Motion until a touch', () => {
    const restless = ALL_SPORTS.filter((sport) => {
      const { play, run } = playing(sport, true)
      run(14)
      return !play.still
    })
    expect(restless).toEqual([])
  })

  it.each(ALL_SPORTS)('%s comes to rest about a minute after a touch, and wakes', (sport) => {
    const { play, heard, run, touch, land } = playing(sport, false)
    run(1)
    expect(play.pace).toBe('waiting')
    land()
    expect(play.pace).toBe('playing')
    run(75)
    expect(heard).toEqual(['payoff', 'rest'])
    expect(play.pace).toBe('still')
    touch(TAP)
    expect(play.pace).toBe('playing')
  })

  it.each(ALL_SPORTS)('%s makes no new meshes when it is played again', (sport) => {
    const { play, heard, run, land } = playing(sport, false)
    const meshes = new Set<unknown>()
    const note = () => {
      for (const { mesh } of play.drawings) meshes.add(mesh)
      return false
    }
    const round = () => {
      const before = heard.length
      land()
      run(40, () => note() || heard.length > before + 1)
      run(4, note)
    }
    round()
    const first = meshes.size
    round()
    round()
    expect(heard).toHaveLength(6)
    expect(meshes.size).toBe(first)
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

  it('has laundry that hangs the way the cloth settles', () => {
    const settled = settledLaundry(makeLaundry())
    for (const [name, points] of Object.entries(settled)) {
      const baked = LAUNDRY_AT_REST[name as keyof typeof LAUNDRY_AT_REST]
      const tenths = Int16Array.from(points, (metres) => Math.round(metres * 10_000))
      expect([name, baked === Buffer.from(tenths.buffer).toString('base64')]).toEqual([name, true])
    }
  })
})
