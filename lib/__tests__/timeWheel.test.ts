import { GYM, SAMPLE_NAMES, workoutFixture } from '../../jest/workoutFixture'
import { atTime, minutesShown, planDraft, TIME_RANGE } from '../workoutDraft'
import {
  detent,
  dragged,
  drumRadius,
  flickSpeed,
  glideSpring,
  jumpMilliseconds,
  LAST_STOP,
  minutesAt,
  minutesUnder,
  nudged,
  onDrum,
  overtimeGate,
  positionOf,
  restingStop,
  ROLL,
  rolled,
  STOP_WIDTH,
  steppedTime,
  stopAt,
  tickPath,
  typedTime,
  WHEEL_LABELS,
} from '../timeWheel'

const WIDTH = 280
const stops = Array.from({ length: LAST_STOP + 1 }, (_, stop) => stop)

describe('the stops', () => {
  it('go from the least time to the most, in fives', () => {
    expect([minutesAt(0), minutesAt(1), minutesAt(LAST_STOP)]).toEqual([
      TIME_RANGE.least,
      TIME_RANGE.least + 5,
      TIME_RANGE.most,
    ])
    expect(stops.map((stop) => positionOf(minutesAt(stop)))).toEqual(stops)
  })

  it('rest at the nearest one, inside the range', () => {
    expect([stopAt(4.4), stopAt(4.6), stopAt(-3), stopAt(99)]).toEqual([
      30,
      35,
      TIME_RANGE.least,
      TIME_RANGE.most,
    ])
  })

  it('hold the drawn wheel, without ever turning it back', () => {
    for (const stop of stops) expect(detent(stop)).toBeCloseTo(stop, 9)
    expect(detent(4.1) - 4).toBeLessThan(0.05)
    const path = Array.from({ length: 401 }, (_, i) => detent(i / 100))
    expect(path.filter((at, i) => i > 0 && at <= path[i - 1])).toEqual([])
  })
})

describe('the drum', () => {
  it('puts the time in the middle and closes up toward the edges', () => {
    expect(onDrum(5, 5, WIDTH)).toEqual({ x: 0, facing: 1 })
    const [near, far] = [onDrum(6, 5, WIDTH)!, onDrum(8, 5, WIDTH)!]
    expect(near.x).toBeCloseTo(STOP_WIDTH, 0)
    expect(far.x).toBeLessThan(3 * STOP_WIDTH)
    expect(far.facing).toBeLessThan(near.facing)
    expect(onDrum(20, 5, WIDTH)).toBeNull()
  })

  it('reads back the time printed under a tap', () => {
    for (const mark of [3, 4, 5, 6, 7, 8]) {
      const { x } = onDrum(mark, 5, WIDTH)!
      expect(minutesUnder(x, 5, WIDTH)).toBe(minutesAt(mark))
    }
    expect(minutesUnder(-drumRadius(WIDTH) * 2, 0, WIDTH)).toBe(TIME_RANGE.least)
  })
})

describe('a finger on it', () => {
  it('winds time on to the left and stops at the ends', () => {
    expect(dragged(5, -STOP_WIDTH)).toEqual({ position: 6, pushed: false })
    expect(dragged(0.5, STOP_WIDTH)).toEqual({ position: 0, pushed: true })
    expect(dragged(LAST_STOP, -1)).toEqual({ position: LAST_STOP, pushed: true })
  })

  const moves = [0, 16, 32, 48].map((at) => ({ at, by: 0.2 }))

  it('is a flick only while it is still moving', () => {
    expect(flickSpeed(moves, 50)).toBeCloseTo(16, 5)
    expect(flickSpeed(moves, 48 + 71)).toBe(0)
    expect(flickSpeed(moves.slice(0, 1), 10)).toBe(0)
    expect(
      flickSpeed(
        [
          { at: 0, by: 9 },
          { at: 16, by: 9 },
        ],
        20
      )
    ).toBe(45)
  })

  it('counts the last moves only', () => {
    const slowed = [
      { at: 0, by: 5 },
      { at: 200, by: 0.01 },
      { at: 220, by: 0.01 },
    ]
    expect(flickSpeed(slowed, 221)).toBeLessThan(1)
  })

  it('carries on after a flick and never past an end', () => {
    expect(restingStop(5, 10)).toBe(8)
    expect(restingStop(5.4, 0)).toBe(5)
    expect(restingStop(LAST_STOP - 1, 45)).toBe(LAST_STOP)
    expect(restingStop(1, -45)).toBe(0)
  })
})

describe('coming to rest', () => {
  it('never bounces: critically damped at any speed', () => {
    for (const speed of [-45, -10, 0, 10, 45]) {
      const { mass, stiffness, damping } = glideSpring(5, 8, speed)
      expect(damping).toBeCloseTo(2 * Math.sqrt(stiffness * mass), 9)
    }
  })

  it('drops a speed that points away from the stop', () => {
    expect(glideSpring(5.4, 5, 3).velocity).toBe(0)
    expect(glideSpring(5, 8, 10).velocity).toBe(10)
  })

  it('takes under half a second, however far a tap is', () => {
    expect(jumpMilliseconds(4, 5)).toBe(186)
    expect(jumpMilliseconds(0, LAST_STOP)).toBeLessThanOrEqual(460)
  })

  it('steps from a typed time to the next five', () => {
    expect([nudged(57, 1), nudged(57, -1), nudged(60, 1), nudged(60, -1)]).toEqual([60, 55, 65, 55])
    expect([nudged(TIME_RANGE.most, 1), nudged(TIME_RANGE.least, -1)]).toEqual([
      TIME_RANGE.most,
      TIME_RANGE.least,
    ])
  })
})

describe('a step on the workout', () => {
  const walk = (name: (typeof SAMPLE_NAMES)[number], by: 1 | -1) => {
    const workout = workoutFixture(name)
    let draft = planDraft(GYM)
    const times = [minutesShown(workout, draft)]
    for (let i = 0; i < 30; i++) {
      draft = atTime(workout, draft, steppedTime(workout, draft, by), false)
      times.push(minutesShown(workout, draft))
    }
    return times
  }

  it('never gets stuck before the shortest or the longest time the wheel can reach', () => {
    for (const name of SAMPLE_NAMES) {
      const workout = workoutFixture(name)
      const reach = (asked: number) =>
        minutesShown(workout, atTime(workout, planDraft(GYM), asked, false))
      const all = stops.map(minutesAt).map(reach)
      expect({ name, most: Math.max(...walk(name, 1)) }).toEqual({ name, most: Math.max(...all) })
      expect({ name, least: Math.min(...walk(name, -1)) }).toEqual({
        name,
        least: Math.min(...all),
      })
    }
  })
})

describe('the overtime signal', () => {
  const signalsOver = (times: number[]) => {
    let armed = true
    return times.filter((minutes) => {
      const gate = overtimeGate(armed, minutes)
      armed = gate.armed
      return gate.signals
    })
  }

  it('comes once on the way up, and again only after 75', () => {
    expect(signalsOver([80, 85, 90, 95, 85, 90])).toEqual([90])
    expect(signalsOver([90, 80, 90, 75, 90])).toEqual([90, 90])
    expect(signalsOver([120])).toEqual([120])
  })
})

describe('a typed time', () => {
  it('stays as typed inside the range', () => {
    expect(typedTime('57')).toEqual({ minutes: 57, note: null })
  })

  it('goes to the end it passed and says so', () => {
    expect(typedTime('500')).toEqual({ minutes: 120, note: '120 is the most' })
    expect(typedTime('4')).toEqual({ minutes: 10, note: '10 is the least' })
  })

  it('is nothing without a number', () => {
    expect(typedTime(' ')).toEqual({ minutes: null, note: null })
  })
})

describe('the drawing', () => {
  const heights = { quarter: 18, stop: 13, fine: 12 }
  const lines = (kind: 'fine' | 'stop' | 'late', at: number, width = WIDTH) =>
    tickPath(kind, at, width, 54, heights).match(/M[\d.-]+ 54v-\d+/g) ?? []

  it('has a line for every stop in sight, taller at the quarters', () => {
    // 60 in the middle: 45 to 75 is in sight on both sides of it
    const near = lines('stop', positionOf(60)).filter((line) => line.endsWith('v-18'))
    expect(near.length).toBeGreaterThanOrEqual(3)
    expect(lines('late', positionOf(60)).length).toBeLessThan(lines('stop', positionOf(60)).length)
  })

  it('turns to the overtime colour from 90 on', () => {
    expect(lines('late', positionOf(120)).length).toBeGreaterThan(3)
    expect(lines('late', positionOf(30))).toEqual([])
  })

  it('fills a wide wheel to its edges', () => {
    const at = lines('fine', positionOf(60), 900).map((line) => parseFloat(line.slice(1)))
    expect(Math.min(...at)).toBeLessThan(10)
    expect(Math.max(...at)).toBeGreaterThan(890)
  })

  it('is always a path, also with nothing to draw', () => {
    expect(tickPath('late', 0, WIDTH, 54, heights)).toBe('M0 0')
  })

  it('writes the quarter hours and the least time', () => {
    expect(WHEEL_LABELS).toEqual([10, 15, 30, 45, 60, 75, 90, 105, 120])
  })

  it('rolls to the right number at every stop', () => {
    const read = (stop: number) => {
      const { units, tens, hundreds } = rolled(stop)
      return Number(`${hundreds}${ROLL.tens[tens]}${ROLL.units[units]}`)
    }
    expect(stops.map(read)).toEqual(stops.map(minutesAt))
  })

  it('turns only the figures that change', () => {
    expect(rolled(0.5)).toEqual({ units: 0.5, tens: 0, hundreds: 0 })
    expect(rolled(1.5)).toEqual({ units: 1.5, tens: 0.5, hundreds: 0 })
    expect(rolled(17.5).hundreds).toBe(0.5)
  })
})
