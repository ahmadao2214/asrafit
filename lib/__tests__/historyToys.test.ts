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
/** The slowest frame a scene keeps time with. It takes the same steps and draws a sixth as often. */
const SLOW_FRAME = 1 / 10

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
  /** Every mesh it has drawn. */
  const meshes = new Set<unknown>()
  /** Moves it on until it comes to rest, where the app stops asking for frames too. */
  const run = (seconds: number, until = () => false, frame = FRAME) => {
    for (let left = seconds; left > 1e-9 && !until() && !play.still; left -= frame) {
      play.advance(frame)
      if (broken()) throw new Error(`${sport} drew something wrong`)
      for (const { mesh } of play.drawings) meshes.add(mesh)
    }
  }
  const wait = (seconds: number, until?: () => boolean) => run(seconds, until, SLOW_FRAME)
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
  return { play, heard, meshes, run, wait, touch, land }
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

  it.each(ALL_SPORTS)(
    '%s lands its joke once, puts itself back, rests after about a minute, and wakes',
    (sport) => {
      const { play, heard, meshes, run, wait, touch, land } = playing(sport, false)
      run(0.5)
      expect(heard).toEqual([])
      expect(play.pace).toBe('waiting')
      land()
      expect(heard).toEqual(['payoff'])
      expect(play.pace).toBe('playing')
      wait(40, () => heard.length > 1)
      wait(4)
      const made = meshes.size
      land()
      wait(75)
      // It didn't go off again by itself, and playing it again made no new mesh
      expect(heard).toEqual(['payoff', 'rest', 'payoff', 'rest'])
      expect(meshes.size).toBe(made)
      expect(play.pace).toBe('still')
      touch(TAP)
      expect(play.pace).toBe('playing')
    }
  )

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

  it.each(ALL_SPORTS)('%s stands still under Reduce Motion but for a touch', (sport) => {
    const { play, heard, wait, land } = playing(sport, true)
    wait(14)
    expect(play.pace).toBe('still')
    land()
    expect(heard).toEqual(['payoff'])
    wait(60)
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

  it('has laundry that hangs the way the cloth settles', () => {
    const settled = settledLaundry(makeLaundry())
    for (const [name, points] of Object.entries(settled)) {
      const baked = LAUNDRY_AT_REST[name as keyof typeof LAUNDRY_AT_REST]
      const tenths = Int16Array.from(points, (metres) => Math.round(metres * 10_000))
      expect([name, baked === Buffer.from(tenths.buffer).toString('base64')]).toEqual([name, true])
    }
  })
})
