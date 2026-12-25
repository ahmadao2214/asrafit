import type { Pen } from '../boardInk'
import { hasBall } from '../streakPicture/ball'
import { boundsOf } from '../streakPicture/bounds'
import { flingOf, type Sample } from '../streakPicture/toy/fling'
import { ALL_SPORTS, type SportSlug } from '../sportTokens'
import {
  Playable,
  StreakPlay,
  moveOf,
  streakColors,
  streakToy,
  type StreakLook,
  type Toy,
} from '../streakPicture'

const BOX = { width: 390, height: 300, small: false }
const ROOM = { top: -90, bottom: 560, number: { right: 110, top: 312, bottom: 360 } }
const COLORS = streakColors('chalkboard', '#110c08')
const LOOKS: Readonly<Record<string, StreakLook>> = {
  first: { fire: 'none', size: 0, marks: 1 },
  burning: { fire: 'burning', size: 0.5, marks: 0 },
  low: { fire: 'low', size: 0.5, marks: 0 },
  out: { fire: 'out', size: 0, marks: 0 },
}
const BALLS = ALL_SPORTS.filter(hasBall)

const make = (sport: SportSlug, look: StreakLook, felt: (strong: boolean) => void = () => {}) => {
  const toy = streakToy({ sport, look, box: BOX, colors: COLORS, felt })
  if (!toy) throw new Error(`nothing to play with in ${sport}`)
  toy.enter(ROOM)
  return toy
}

const FRAME = 1 / 60
/** A finger, on the same clock as the toy. */
function hand(toy: Toy) {
  let now = 0
  const run = (seconds: number, each?: () => void) => {
    for (let left = seconds; left > 1e-9; left -= FRAME) {
      toy.advance(FRAME)
      now += FRAME
      each?.()
    }
  }
  return {
    run,
    tap() {
      toy.down(toy.reach.x, toy.reach.y, now)
      run(0.05)
      toy.up(now)
    },
    drag(path: readonly (readonly [number, number])[], each?: () => void) {
      toy.down(...path[0], now)
      for (const point of path.slice(1)) {
        run(FRAME, each)
        toy.move(...point, now)
      }
      toy.up(now)
    },
    /** Seconds until it is back in its place. */
    rest() {
      let seconds = 0
      while (toy.on && seconds < 30) {
        run(FRAME)
        seconds += FRAME
      }
      return seconds
    },
  }
}
const across = (toy: Toy, dx: number, dy: number) =>
  Array.from({ length: 9 }, (_, i) => {
    const { x, y } = toy.reach
    return [x + (dx * i) / 8, y + (dy * i) / 8] as const
  })
const drawn = (toy: Toy) =>
  boundsOf((pen: Pen) => {
    toy.back(pen)
    toy.over(pen)
  }, COLORS.ground)

describe('a finger letting go', () => {
  const path = (count: number, at: (i: number) => [number, number]) =>
    Array.from({ length: count }, (_, i): Sample => [i * 0.01, ...at(i)])

  it('keeps the speed and the way it was going', () => {
    const [vx, vy] = flingOf(
      path(10, (i) => [i * 6, i * -8]),
      0.09
    )
    expect([Math.round(vx), Math.round(vy)]).toEqual([600, -800])
  })

  it('keeps its full speed out of a circle, along its edge', () => {
    const radius = 60
    const round = path(12, (i) => [radius * Math.cos(i * 0.4), radius * Math.sin(i * 0.4)])
    const [vx, vy] = flingOf(round, 0.11)
    expect(Math.abs(Math.hypot(vx, vy) - radius * 40)).toBeLessThan(100)
    const along = 11 * 0.4 + Math.PI / 2
    const off = Math.atan2(vy, vx) - along
    expect(Math.abs(Math.sin(off))).toBeLessThan(0.1)
  })

  it('throws nothing after a rest, or with nowhere to come from', () => {
    const line = path(10, (i) => [i * 6, 0])
    expect(flingOf(line, 0.09 + 0.1)).toEqual([0, 0])
    expect(flingOf(line.slice(0, 1), 0)).toEqual([0, 0])
    expect(flingOf([], 0)).toEqual([0, 0])
  })
})

describe('the ball', () => {
  it('can be played with in every ball sport, from the first workout on, and comes back', () => {
    const problems: string[] = []
    for (const sport of BALLS) {
      for (const [name, look] of Object.entries(LOOKS)) {
        const toy = make(sport, look)
        const { x, y } = toy.reach
        const { run, tap, drag, rest } = hand(toy)
        const inside = () => {
          const at = toy.reach
          const out = at.x < 0 || at.x > BOX.width || at.y < ROOM.top || at.y > ROOM.bottom
          if (out || !Number.isFinite(at.x + at.y)) problems.push(`${sport} ${name} left the room`)
        }
        tap()
        run(0.4, inside)
        if (!(toy.reach.y < y - 20)) problems.push(`${sport} ${name} didn't go up`)
        drag(across(toy, -160, -120), inside)
        run(1, inside)
        if (rest() > 12) problems.push(`${sport} ${name} never came back`)
        if (toy.reach.x !== x || toy.reach.y !== y) problems.push(`${sport} ${name} is elsewhere`)
      }
    }
    expect([...new Set(problems)]).toEqual([])
  })

  it('follows a finger, and falls when the finger is taken away', () => {
    const toy = make('basketball', LOOKS.burning)
    const { run } = hand(toy)
    const { x, y } = toy.reach
    toy.down(x + 10, y, 0)
    toy.move(x - 90, y - 60, 0.1)
    run(0.1)
    expect([toy.reach.x, toy.reach.y]).toEqual([x - 100, y - 60])
    toy.cancel()
    // An up that comes after it says nothing
    toy.up(0.2)
    run(0.2)
    expect(toy.reach.x).toBe(x - 100)
    expect(toy.reach.y).toBeGreaterThan(y - 60)
  })

  it('bounces off the number, which is knocked and settles', () => {
    const toy = make('basketball', LOOKS.burning)
    const { run, rest } = hand(toy)
    toy.down(toy.reach.x, toy.reach.y, 0)
    toy.move(300, 340, 0.1)
    run(0.1)
    toy.move(200, 340, 0.15)
    run(FRAME)
    toy.move(150, 340, 0.17)
    toy.up(0.17)
    let most = 0
    run(0.3, () => {
      most = Math.max(most, Math.abs(toy.nudge.x))
      expect(toy.reach.x).toBeGreaterThan(ROOM.number.right)
    })
    expect(most).toBeGreaterThan(1)
    rest()
    expect(toy.nudge).toEqual({ x: 0, y: 0, turn: 0 })
    expect(toy.shake).toEqual([0, 0])
  })

  it('is felt more when it hits harder', () => {
    const felt = jest.fn()
    const toy = make('basketball', LOOKS.burning, felt)
    const { drag, run } = hand(toy)
    drag(across(toy, 0, 200))
    run(0.5)
    expect(felt.mock.calls.map(([strong]) => strong)).toContain(true)
  })

  it('burns only once there is a fire: before that all it throws is chalk', () => {
    const colors = (look: StreakLook) => {
      const seen = new Set<string>()
      const toy = make('basketball', look)
      const { drag, run } = hand(toy)
      const pen = new Proxy({} as Pen, {
        get: () => () => {},
        set: (_, key, value) => {
          if (key === 'fillStyle') seen.add(String(value).replace(/,[^,]*$/, ''))
          return true
        },
      })
      const look_ = () => {
        toy.back(pen)
        toy.over(pen)
      }
      drag(across(toy, -160, 150), look_)
      run(0.6, look_)
      return [...seen]
    }
    const chalk = [`rgba(${COLORS.words}`]
    expect(colors(LOOKS.first)).toEqual(chalk)
    expect(colors(LOOKS.out)).toEqual(chalk)
    expect(colors(LOOKS.burning).length).toBeGreaterThan(3)
  })

  it('strikes one spark when it is home, however often it was hit, and none where a fire went out', () => {
    const struck = (sport: SportSlug, look: StreakLook) => {
      const toy = make(sport, look)
      const { drag, run, tap } = hand(toy)
      let burns = false
      const pen = new Proxy({} as Pen, {
        get: () => () => {},
        set: (_, key, value) => {
          if (key !== 'fillStyle' && key !== 'strokeStyle') return true
          burns ||= COLORS.fire.some((fire) => String(value).replace(/ /g, '').includes(fire))
          return true
        },
      })
      const seen: boolean[] = []
      const each = () => {
        burns = false
        toy.back(pen)
        toy.over(pen)
        seen.push(burns)
      }
      for (let i = 0; i < 5; i++) {
        tap()
        run(0.12, each)
      }
      drag(across(toy, -160, -120), each)
      while (toy.on && seen.length < 1200) run(FRAME, each)
      const times = seen.filter((now, i) => now && !seen[i - 1]).length
      return [times, seen.filter(Boolean).length * FRAME < 0.45]
    }
    const wrong = BALLS.filter((sport) => {
      const [times, brief] = struck(sport, LOOKS.first)
      return times !== 1 || !brief
    })
    expect(wrong).toEqual([])
    expect(struck('basketball', LOOKS.out)).toEqual([0, true])
  })

  it('draws on past the picture', () => {
    const toy = make('basketball', LOOKS.burning)
    const { run } = hand(toy)
    toy.down(toy.reach.x, toy.reach.y, 0)
    toy.move(toy.reach.x, 500, 0.1)
    run(0.1)
    expect(drawn(toy).bottom).toBeGreaterThan(BOX.height + 100)
  })
})

describe('when it can be played with', () => {
  it('has nothing on hold or beside the words', () => {
    const common = { sport: 'basketball' as const, colors: COLORS, felt: () => {} }
    expect(streakToy({ ...common, look: { fire: 'held', size: 0, marks: 0 }, box: BOX })).toBeNull()
    expect(streakToy({ ...common, look: LOOKS.burning, box: { ...BOX, small: true } })).toBeNull()
  })

  it('waits until the move is over, not until its fire has died down', () => {
    const move = new StreakPlay(moveOf('basketball'), true)
    const play = new Playable(move, make('basketball', LOOKS.burning))
    expect(play.take()).toBeNull()
    while (move.moving) play.advance(FRAME)
    expect(play.still).toBe(false)
    expect(play.take()).toBe(play.toy)
    expect(play.still).toBe(true)
  })
})
