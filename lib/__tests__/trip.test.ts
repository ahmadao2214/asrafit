import { ALL_SPORTS } from '../sportTokens'
import { boardSpecFor } from '../sportBoards'
import {
  TRIP_RUN_OUT,
  tripGeometry,
  tripLabel,
  tripMoveMs,
  tripPointAt,
  tripTarget,
  type TripStep,
} from '../sportBoards/trip'

const DATE = '2027-03-06'

describe('tripTarget', () => {
  it('starts the route only once a date is chosen', () => {
    expect(tripTarget('basketball', { step: 2 })).toMatchObject({ pen: 0, runner: 0 })
    expect(tripTarget('basketball', { step: 2, seasonStart: null })).toMatchObject({ pen: 0 })
    expect(tripTarget('basketball', { step: 2, seasonStart: DATE })).toMatchObject({
      pen: 1,
      runner: 1,
    })
  })

  it('never takes the pen back as the questions go on', () => {
    for (const seasonStart of [DATE, null]) {
      const pens = ([1, 2, 3, 4, 5, 6] as TripStep[]).map(
        (step) => tripTarget('soccer', { step, seasonStart }).pen
      )
      expect(pens).toEqual([...pens].sort((a, b) => a - b))
    }
  })

  it('leaves the drawing as it is on the equipment step', () => {
    const answers = { seasonStart: DATE }
    expect(tripTarget('soccer', { step: 4, ...answers })).toEqual(
      tripTarget('soccer', { step: 3, ...answers })
    )
  })

  it('moves the athlete further along with each sport experience answer, short of the finish', () => {
    const at = ([undefined, 'new', '1-2', '3+'] as const).map(
      (years) => tripTarget('tennis', { step: 5, seasonStart: DATE, years }).runner
    )
    expect(at[0]).toBe(2)
    expect(at).toEqual([...new Set(at)].sort((a, b) => a - b))
    expect(at[3]).toBeLessThan(3)
  })

  it('finishes at a first game only when there is one', () => {
    expect(tripTarget('basketball', { step: 6, seasonStart: DATE })).toMatchObject({
      finished: true,
      scores: true,
      runner: 3,
    })
    expect(tripTarget('basketball', { step: 6, seasonStart: null })).toMatchObject({
      finished: true,
      scores: false,
      runner: 3,
    })
  })

  it('runs a line-sport athlete out past the finish, but not without a date', () => {
    const line = ALL_SPORTS.find((sport) => boardSpecFor(sport).runOut)!
    expect(tripTarget(line, { step: 6, seasonStart: DATE }).runner).toBe(TRIP_RUN_OUT)
    expect(tripTarget(line, { step: 6, seasonStart: null }).runner).toBe(3)
  })
})

describe('tripGeometry', () => {
  it.each(ALL_SPORTS)('%s joins one unbroken route with a place for all seven days', (sport) => {
    const g = tripGeometry(sport)
    expect(g.legs).toHaveLength(3)
    expect(g.phases).toHaveLength(3)
    expect(g.finish).toBeTruthy()
    for (let i = 1; i < g.paths.length; i++) {
      const before = g.paths[i - 1][g.paths[i - 1].length - 1]
      expect(Math.hypot(g.paths[i][0].x - before.x, g.paths[i][0].y - before.y)).toBeLessThan(3)
    }
    // Every stamp sits where the athlete passes at that distance.
    expect(g.days.map((d) => d.day).sort()).toEqual([0, 1, 2, 3, 4, 5, 6])
    for (const { at, node } of g.days) {
      expect(at).toBeGreaterThan(0)
      expect(at).toBeLessThan(2)
      const [, x, y] = /^M([\d.-]+) ([\d.-]+)/.exec(node.d)!
      const p = tripPointAt(g.paths, at)
      expect(Math.hypot(p.x - (Number(x) + 5), p.y - (Number(y) + 5))).toBeLessThan(5)
    }
  })
})

describe('tripPointAt', () => {
  const paths = [
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    [
      { x: 10, y: 0 },
      { x: 10, y: 20 },
    ],
  ]
  it('reads a distance in legs, and stays on the route past either end', () => {
    expect(tripPointAt(paths, 0.5)).toEqual({ x: 5, y: 0 })
    expect(tripPointAt(paths, 1.5)).toEqual({ x: 10, y: 10 })
    expect(tripPointAt(paths, -1)).toEqual({ x: 0, y: 0 })
    expect(tripPointAt(paths, 9)).toEqual({ x: 10, y: 20 })
  })
})

describe('tripMoveMs', () => {
  it('takes longer for more of the route, wipes back quickly, and rests at rest', () => {
    expect(tripMoveMs(1, 1)).toBe(0)
    expect(tripMoveMs(0, 1)).toBe(480)
    expect(tripMoveMs(0, 2)).toBeGreaterThan(tripMoveMs(0, 1))
    expect(tripMoveMs(2.2, 2.5)).toBeLessThan(tripMoveMs(2, 3))
    expect(tripMoveMs(3, 0)).toBeLessThan(300)
  })
})

describe('tripLabel', () => {
  it('names a first game only when there is one', () => {
    const label = (seasonStart: string | null) =>
      tripLabel('basketball', tripTarget('basketball', { step: 6, seasonStart }))
    expect(label(DATE)).toBe('Basketball play finished at your first game.')
    expect(label(null)).toBe('Basketball play finished.')
  })

  it('stays the same while the experience answer changes, so it is announced once', () => {
    const label = (years: 'new' | '3+') =>
      tripLabel('soccer', tripTarget('soccer', { step: 5, seasonStart: DATE, years }))
    expect(label('new')).toBe(label('3+'))
  })
})
