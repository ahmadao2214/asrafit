import type { Pen } from '../boardInk'
import { hasBall } from '../streakPicture/ball'
import { boundsOf } from '../streakPicture/bounds'
import { flingOf, type Sample } from '../streakPicture/toy/fling'
import { STREAK_SOUNDS, type HitHeard } from '../streakPicture/toy/sounds'
import { ALL_SPORTS, type SportSlug } from '../sportTokens'
import { createMoveFigure } from '../streakPicture/figure'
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

const make = (
  sport: SportSlug,
  look: StreakLook,
  felt: (strong: boolean) => void = () => {},
  heard?: HitHeard
) => {
  const figure = moveOf(sport) && createMoveFigure(sport, 'standard')
  const toy = streakToy({ sport, look, box: BOX, colors: COLORS, figure, felt, heard })
  if (!toy) throw new Error(`nothing to play with in ${sport}`)
  toy.enter(ROOM)
  return toy
}

it('is in the middle before the first week, with no fire beside it to make room for', () => {
  for (const sport of [...BALLS, 'track-sprints-jumps'] as const) {
    const off = Math.abs(make(sport, LOOKS.first).reach.x - BOX.width / 2)
    expect([sport, off < 35]).toEqual([sport, true])
    expect(make(sport, LOOKS.burning).reach.x - BOX.width / 2).toBeGreaterThan(50)
  }
})

it('sounds like its sport from a tap and from a long hold, and not before', () => {
  const wrong = ALL_SPORTS.filter((sport) => {
    const heard = jest.fn()
    const toy = make(sport, LOOKS.burning, () => {}, heard)
    const { run, tap } = hand(toy)
    run(0.5)
    const before = heard.mock.calls.length
    tap()
    run(3)
    const speeds = heard.mock.calls.map(([, speed]) => speed)
    const own = heard.mock.calls.some(([sound]) => sound === STREAK_SOUNDS[sport][0])
    heard.mockClear()
    toy.down(toy.reach.x, toy.reach.y, 10)
    run(3)
    toy.up(13)
    run(3)
    return before || !own || !speeds.every((speed) => speed >= 0) || !heard.mock.calls.length
  })
  expect(wrong).toEqual([])
})

it('is heard when a thrown ball bounces, after the finger has lifted', () => {
  const silent = BALLS.filter((sport) => {
    const heard = jest.fn()
    const toy = make(sport, LOOKS.burning, () => {}, heard)
    const { run, drag } = hand(toy)
    drag(across(toy, -90, -60))
    // Letting go is heard too, as air. What follows is only what the ball hits
    heard.mockClear()
    run(4)
    return !heard.mock.calls.some(([sound]) => sound === STREAK_SOUNDS[sport][0])
  })
  expect(silent).toEqual([])
})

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

it('trails nothing in play before the first week', () => {
  // It was one line for each day trained. The spark is the same on every day
  const inked = (sport: SportSlug, marks: number) => {
    const toy = make(sport, { ...LOOKS.first, marks })
    const { run, tap } = hand(toy)
    const seen: number[] = []
    let fills = 0
    const pen = new Proxy({} as Pen, {
      get: (_, key) => () => {
        if (key === 'fill') fills++
        return {}
      },
      set: () => true,
    })
    const watch = (seconds: number) => {
      for (let left = seconds; left > 0; left -= 0.15) {
        run(0.15)
        fills = 0
        toy.back(pen)
        toy.over(pen)
        seen.push(fills)
      }
    }
    toy.down(toy.reach.x, toy.reach.y, 0)
    watch(0.6)
    toy.up(0.6)
    watch(1.2)
    tap()
    watch(4)
    return seen
  }
  for (const sport of ALL_SPORTS.filter((each) => each !== 'general-fitness')) {
    expect([sport, inked(sport, 3)]).toEqual([sport, inked(sport, 1)])
  }
})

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

  it('draws on past the picture', () => {
    const toy = make('basketball', LOOKS.burning)
    const { run } = hand(toy)
    toy.down(toy.reach.x, toy.reach.y, 0)
    toy.move(toy.reach.x, 500, 0.1)
    run(0.1)
    expect(drawn(toy).bottom).toBeGreaterThan(BOX.height + 100)
  })
})

describe('an athlete in a finger’s hand', () => {
  const ATHLETES = ALL_SPORTS.filter((sport) => !hasBall(sport))
  const calm = { x: 0, y: 0, scaleX: 1, scaleY: 1, turn: 0 }

  it('is there for all nine sports with no ball', () => {
    expect(ATHLETES).toHaveLength(9)
  })

  it('does the move again on a tap, and ends as it rests', () => {
    const wrong = ATHLETES.flatMap((sport) =>
      Object.entries(LOOKS).flatMap(([name, look]) => {
        const toy = make(sport, look)
        const move = new StreakPlay(moveOf(sport), false).moment
        const { tap, run, rest } = hand(toy)
        tap()
        const before = { ...toy.moment }
        run(0.35)
        const moved = toy.moment?.frame !== before.frame || toy.moment?.distance !== before.distance
        // The last moment before it is put down has to be the resting picture, or it would jump
        let last = toy.moment
        run(12, () => {
          if (toy.on) last = toy.moment
        })
        rest()
        const frame = name === 'out' ? 0 : move.frame
        const same =
          last?.frame === frame &&
          last.distance === 0 &&
          !last.ahead &&
          last.lit &&
          Math.abs(last.power - 1) < 0.02 &&
          Math.abs(last.t - move.t) < 0.05
        return moved && !toy.on && same ? [] : [`${sport} ${name}`]
      })
    )
    expect(wrong).toEqual([])
  })

  it('takes a tap whose finger slips a little for a tap', () => {
    const wrong = ATHLETES.filter((sport) => {
      const felt = jest.fn()
      const toy = make(sport, LOOKS.burning, felt)
      const { run } = hand(toy)
      const { x, y } = toy.reach
      toy.down(x, y, 0)
      run(0.06)
      toy.move(x + 7, y, 0.06)
      run(0.06)
      const { frame, distance } = toy.moment!
      toy.up(0.12)
      run(0.2)
      const moved = toy.moment!.frame !== frame || toy.moment!.distance !== distance
      return !moved || !felt.mock.calls.length
    })
    expect(wrong).toEqual([])
  })

  it('takes a press just too long for a tap for one', () => {
    const wrong = ATHLETES.flatMap((sport) =>
      [0.2, 0.23, 0.25, 0.27, 0.3].flatMap((seconds) => {
        const felt = jest.fn()
        const toy = make(sport, LOOKS.burning, felt)
        const { run } = hand(toy)
        toy.down(toy.reach.x, toy.reach.y, 0)
        run(seconds)
        felt.mockClear()
        toy.up(seconds)
        return felt.mock.calls.length ? [] : [[sport, seconds]]
      })
    )
    expect(wrong).toEqual([])
  })

  it('winds up as slowly after a tap as without one', () => {
    const wrong = ATHLETES.filter((sport) => {
      const pressed = (tapped: boolean) => {
        const toy = make(sport, LOOKS.burning)
        const { run, rest } = hand(toy)
        if (tapped) {
          toy.down(toy.reach.x, toy.reach.y, 0)
          run(0.2)
          toy.up(0.2)
          rest()
        }
        toy.down(toy.reach.x, toy.reach.y, 20)
        run(0.15)
        return toy.moment!.frame
      }
      return pressed(true) !== pressed(false)
    })
    expect(wrong).toEqual([])
  })

  it('winds up while it is held, and lets more go for longer', () => {
    const wrong = ATHLETES.filter((sport) => {
      const after = (seconds: number) => {
        const toy = make(sport, LOOKS.burning)
        const { run } = hand(toy)
        toy.down(toy.reach.x, toy.reach.y, 0)
        run(seconds)
        toy.up(seconds)
        let most = 0
        let shaken = 0
        run(3, () => {
          most = Math.max(most, toy.moment?.power ?? 0)
          shaken = Math.max(shaken, Math.hypot(...toy.shake))
        })
        return { most, shaken }
      }
      const [short, long] = [after(0.6), after(4)]
      return !(long.most > short.most + 0.3 && long.shaken > short.shaken + 3)
    })
    expect(wrong).toEqual([])
  })

  it('pulls a kick back along its way, and kicks when it is let go', () => {
    const toy = make('martial-arts', LOOKS.burning)
    const { run } = hand(toy)
    const [first, last] = [0, 12].map((frame) =>
      createMoveFigure('martial-arts', 'standard')!.pose(frame)
    )
    const { x, y } = toy.reach
    // As far as the foot went, the other way
    const scale = 90
    toy.down(x, y, 0)
    for (let i = 1; i <= 40; i++) {
      const share = i / 40
      toy.move(
        x + (first.foot_r[0] - last.foot_r[0]) * scale * share,
        y - (first.foot_r[1] - last.foot_r[1]) * scale * share,
        i * FRAME
      )
      run(FRAME)
    }
    run(0.3)
    expect(toy.moment?.frame).toBeLessThan(6)
    toy.up(1)
    run(0.6)
    expect(toy.moment?.frame).toBe(12)
  })

  it('faces the other way on every second tap, and stays so', () => {
    const toy = make('wrestling', LOOKS.burning)
    const { tap, rest } = hand(toy)
    tap()
    rest()
    expect(toy.flipped).toBe(false)
    tap()
    rest()
    expect(toy.flipped).toBe(true)
  })

  it('leaves one side of the screen and comes in at the other', () => {
    const wrong = (['running', 'swimming'] as const).filter((sport) => {
      const toy = make(sport, LOOKS.burning)
      const { run } = hand(toy)
      toy.down(toy.reach.x, toy.reach.y, 0)
      run(3.8)
      toy.up(3.8)
      let before = toy.body.x
      const jumps: [number, number][] = []
      run(8, () => {
        const { x } = toy.body
        if (x < before - 60) jumps.push([before, x])
        before = x
      })
      const { x } = toy.reach
      const hidden = jumps.every(([from, to]) => x + from > BOX.width + 40 && x + to < -40)
      return !(jumps.length === 2 && hidden)
    })
    expect(wrong).toEqual([])
  })

  it('winds up when it is held before the last one is over', () => {
    const wrong = ATHLETES.filter((sport) => {
      const toy = make(sport, LOOKS.burning)
      const { tap, run } = hand(toy)
      const power = () => toy.nudge.x || toy.nudge.y
      tap()
      run(0.3)
      toy.down(toy.reach.x, toy.reach.y, 1)
      // Wound up more than halfway, the number trembles
      run(5)
      return !power()
    })
    expect(wrong).toEqual([])
  })

  it('goes higher and turns more the longer a tuck is held, and lands on its feet', () => {
    const after = (seconds: number) => {
      const toy = make('gymnastics', LOOKS.burning)
      const { run } = hand(toy)
      toy.down(toy.reach.x, toy.reach.y, 0)
      run(seconds)
      toy.up(seconds)
      let up = 0
      let turned = 0
      run(5, () => {
        up = Math.min(up, toy.body.y)
        turned = Math.max(turned, Math.abs(toy.body.turn))
      })
      return { up, turned: Math.round(turned / (Math.PI * 2)), end: toy.body }
    }
    const [quick, half, full] = [after(0.3), after(2.2), after(4.5)]
    expect([quick.turned, half.turned, full.turned]).toEqual([0, 1, 2])
    expect(full.up).toBeLessThan(quick.up)
    expect(Math.abs(full.end.turn)).toBeLessThan(0.001)
  })

  it('throws chalk while no fire burns', () => {
    const colors = (look: StreakLook) => {
      const seen = new Set<string>()
      const toy = make('martial-arts', look)
      const { run } = hand(toy)
      toy.down(toy.reach.x, toy.reach.y, 0)
      run(2.5)
      const pen = new Proxy({} as Pen, {
        get: () => () => ({}),
        set: (_, key, value: string) => {
          if (key === 'fillStyle' || key === 'strokeStyle') {
            seen.add(value.replace(/^rgba?\(([^)]*?),[^,)]*\)$/, '$1').replace(/ /g, ''))
          }
          return true
        },
      })
      toy.over(pen)
      toy.up(2.5)
      run(0.6)
      toy.over(pen)
      return COLORS.fire.filter((color) => seen.has(color.replace(/ /g, '')))
    }
    // With nobody trained, so that the one spark where it ends isn't there either
    expect(colors({ ...LOOKS.first, marks: 0 })).toEqual([])
    expect(colors(LOOKS.out)).toEqual([])
  })

  it('goes on cleanly when the finger is taken away', () => {
    const stuck = ATHLETES.filter((sport) => {
      const toy = make(sport, LOOKS.burning)
      const { run, rest } = hand(toy)
      toy.down(toy.reach.x, toy.reach.y, 0)
      run(1)
      toy.cancel()
      rest()
      const { x, y, scaleX, scaleY, turn } = toy.body
      const off = [x - calm.x, y - calm.y, scaleX - 1, scaleY - 1, turn]
      return toy.on || off.some((by) => Math.abs(by) > 0.01)
    })
    expect(stuck).toEqual([])
  })
})

describe('the spark before the first week', () => {
  /** The times it burns in one play: when each began and how long it was, in seconds. */
  const sparks = (
    sport: SportSlug,
    look: StreakLook,
    play: 'taps' | 'hold' | 'taken away',
    gap = 0.1
  ) => {
    const toy = make(sport, look)
    const { run, tap } = hand(toy)
    let burns = false
    const pen = new Proxy({} as Pen, {
      get: () => () => ({}),
      set: (_, key, value) => {
        if (key !== 'fillStyle' && key !== 'strokeStyle') return true
        burns ||= COLORS.fire.some((fire) => String(value).replace(/ /g, '').includes(fire))
        return true
      },
    })
    const seen: boolean[] = []
    // Drawing is slow, and a spark is there for more than twenty frames: every third shows it
    const each = () => {
      if (seen.length % 3 === 0) {
        burns = false
        toy.back(pen)
        toy.over(pen)
      }
      seen.push(burns)
    }
    if (play === 'taps') {
      for (let i = 0; i < 6; i++) {
        tap()
        run(gap, each)
      }
    } else {
      toy.down(toy.reach.x, toy.reach.y, 0)
      run(1.5, each)
      if (play === 'hold') toy.up(1.5)
      else toy.cancel()
    }
    while (toy.on && seen.length < 1500) run(FRAME, each)
    const starts = seen.flatMap((now, i) => (now && !seen[i - 1] ? [i * FRAME] : []))
    return { starts, seconds: seen.filter(Boolean).length * FRAME }
  }

  it('is struck once where a play ends, however often it was tapped, and is gone at once', () => {
    const wrong = ALL_SPORTS.flatMap((sport) =>
      (['taps', 'hold', 'taken away'] as const).flatMap((play) => {
        const { starts, seconds } = sparks(sport, LOOKS.first, play)
        // Never while they are held, or while taps still come
        const once = starts.length === 1 && starts[0] > (play === 'taps' ? 0.6 : 1.5)
        return once && seconds > 0.2 && seconds < 0.6 ? [] : [[sport, play, starts, seconds]]
      })
    )
    expect(wrong).toEqual([])
  })

  it.each([0.15, 0.25, 0.35, 0.45])('is no stream under steady taps %f s apart', (gap) => {
    const many = ALL_SPORTS.flatMap((sport) => {
      // At most where the first one ends and where the last one does
      const { length } = sparks(sport, LOOKS.first, 'taps', gap).starts
      return length === 1 || length === 2 ? [] : [[sport, length]]
    })
    expect(many).toEqual([])
  })

  it.each(ALL_SPORTS)('is not there where a fire went out and nobody has trained: %s', (sport) => {
    expect(sparks(sport, LOOKS.out, 'taps').starts).toEqual([])
  })
})

describe('when it can be played with', () => {
  it('has nothing on hold or beside the words', () => {
    const common = { sport: 'basketball' as const, colors: COLORS, figure: null, felt: () => {} }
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
