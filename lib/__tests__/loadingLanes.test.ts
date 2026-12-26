import { distance, flattenPath } from '../boardInk'
import {
  LANES_LOOP_MS,
  LANES_PASSES,
  laneSpan,
  lanesFill,
  lanesPlan,
  speckAt,
  type LanesPlan,
} from '../loadingLanes'
import { SPORT_MARKS } from '../sportMarks'
import { ALL_SPORTS, type SportSlug } from '../sportTokens'

const MARKS: (SportSlug | null)[] = [...ALL_SPORTS, null]
const LAST_PASS = LANES_PASSES.length - 1

/** How much of the plan's lines a pass shows, from 0 to 1. */
function shown(plan: LanesPlan, pass: number, ms: number): number {
  const total = plan.strokes.reduce((sum, s) => sum + s.length, 0)
  const drawn = plan.strokes.reduce((sum, s) => {
    const [from, to] = laneSpan(s, plan.travel, pass, ms)
    return sum + to - from
  }, 0)
  return drawn / total
}

describe('lanesPlan', () => {
  it.each(MARKS)('draws every line of the %s mark, and only finite ones', (sport) => {
    const plan = lanesPlan(sport)
    const numbers = plan.strokes.flatMap((s) => [s.length, s.from, s.rate])
    expect(numbers.filter((n) => !Number.isFinite(n))).toEqual([])
    expect(plan.strokes.filter((s) => s.d.includes('NaN') || s.length <= 0)).toEqual([])
    if (!sport) return
    const lines = SPORT_MARKS[sport].filter((layer) => layer.kind !== 'patch')
    const art = lines.flatMap((layer) => flattenPath(layer.d, 1))
    const length = (all: readonly { length: number }[]) => all.reduce((sum, l) => sum + l.length, 0)
    const own = plan.strokes.filter((s) => s.lane === 0)
    expect(length(own) / length(art)).toBeCloseTo(1, 1)
    const patches = SPORT_MARKS[sport].filter((layer) => layer.kind === 'patch')
    expect(plan.fills.length).toBe(patches.flatMap((layer) => flattenPath(layer.d)).length)
  })

  it('draws a ball as three lanes and its seams as one line each', () => {
    const { strokes } = lanesPlan('basketball')
    expect(strokes.filter((s) => s.from === 0).map((s) => s.lane)).toEqual([0, 1, 2])
    expect(strokes.filter((s) => s.from > 0).map((s) => s.lane)).toEqual([0, 0, 0, 0])
  })

  it('keeps the lanes around the fist apart in the gaps between its fingers', () => {
    const [own, ...lanes] = lanesPlan('martial-arts')
      .strokes.filter((s) => s.from === 0)
      .map((s) => flattenPath(s.d, 1)[0].points)
    const nearest = lanes.map((lane) =>
      Math.min(...lane.map((at) => Math.min(...own.map((point) => distance(at, point)))))
    )
    expect(nearest[0]).toBeGreaterThan(2.6)
    expect(nearest[1]).toBeGreaterThan(5.4)
  })

  it('draws the big letters of the AF as three lanes', () => {
    const lanes = lanesPlan(null).strokes.filter((s) => s.lane === 2)
    expect(lanes).toHaveLength(2)
  })
})

describe('the timing of one loop', () => {
  it.each(MARKS)('%s goes from a clean board, to the whole mark, to a clean board', (sport) => {
    const plan = lanesPlan(sport)
    expect(LANES_PASSES.map((_, pass) => shown(plan, pass, 0))).toEqual([0, 0, 0])
    // The last pass has drawn nearly everything before it starts to rub out
    expect(shown(plan, LAST_PASS, 1400)).toBeGreaterThan(0.97)
    const left = LANES_PASSES.map((_, pass) => shown(plan, pass, LANES_LOOP_MS - 1))
    expect(Math.max(...left)).toBeLessThan(0.01)
  })

  it('draws the passes one behind the other, and the lanes beside the pen', () => {
    const plan = lanesPlan('basketball')
    const at = LANES_PASSES.map((_, pass) => shown(plan, pass, 500))
    expect(at[0]).toBeGreaterThan(at[1])
    expect(at[1]).toBeGreaterThan(at[2])
    const [own, second, third] = plan.strokes
    const ends = [own, second, third].map((s) => laneSpan(s, plan.travel, 0, 400)[1] / s.length)
    expect(ends[0]).toBeGreaterThan(ends[1])
    expect(ends[1]).toBeGreaterThan(ends[2])
  })

  it('never draws outside a line or backwards', () => {
    const plan = lanesPlan('soccer')
    const bad: unknown[] = []
    for (let ms = 0; ms < LANES_LOOP_MS; ms += 20) {
      for (const s of plan.strokes) {
        for (const pass of [0, 1, 2]) {
          const [from, to] = laneSpan(s, plan.travel, pass, ms)
          if (from < 0 || to > s.length || from > to) bad.push([ms, pass, from, to])
        }
      }
    }
    expect(bad).toEqual([])
  })

  it('fills solid details after the lines and clears them before the end', () => {
    expect([lanesFill(1000), lanesFill(1500), lanesFill(LANES_LOOP_MS)]).toEqual([0, 1, 0])
  })
})

describe('chalk dust', () => {
  it('falls, fades, and lands the same way every loop', () => {
    const [speck] = lanesPlan('tennis').dust
    expect(speckAt(speck, speck.at - 1)).toBeNull()
    expect(speckAt(speck, speck.at + speck.life + 1)).toBeNull()
    const early = speckAt(speck, speck.at + speck.life * 0.3)!
    const late = speckAt(speck, speck.at + speck.life * 0.9)!
    expect(late.y).toBeGreaterThan(early.y)
    expect(late.alpha).toBeLessThan(early.alpha)
    expect(lanesPlan('tennis').dust[0]).toBe(speck)
  })

  it('has settled by the end of the loop for nearly every crumb', () => {
    const { dust } = lanesPlan('basketball')
    const alive = dust.filter((speck) => speckAt(speck, LANES_LOOP_MS - 1) !== null)
    expect(alive.length / dust.length).toBeLessThan(0.35)
  })
})
