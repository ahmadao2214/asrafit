import { GYM, HOME, SAMPLE_NAMES, workoutFixture } from '../../jest/workoutFixture'
import {
  bestPicks,
  findPicks,
  openChoices,
  PICK_GROUPS,
  pickCost,
  picksInGroup,
} from '../exercisePicks'
import {
  edit,
  mainRows,
  planDraft,
  rowsOf,
  type Draft,
  type Edit,
  type Workout,
} from '../workoutDraft'

const lower = workoutFixture('lower')
const upper = workoutFixture('upper')
const teen = workoutFixture('teen')
const plan = planDraft(GYM)

const after = (workout: Workout, draft: Draft, change: Edit): Draft => {
  const result = edit(workout, draft, change)
  if ('refused' in result) throw new Error(result.refused)
  return result.draft
}
const rowNamed = (workout: Workout, draft: Draft, name: string) =>
  mainRows(rowsOf(workout, draft)).find((row) => row.name === name)!

describe('what can go in', () => {
  it('is never in today already, and never needs gear this place lacks', () => {
    for (const name of SAMPLE_NAMES) {
      const workout = workoutFixture(name)
      for (const draft of [plan, planDraft(HOME)]) {
        const today = mainRows(rowsOf(workout, draft)).map((row) => row.slug)
        const can = openChoices(workout, draft)
        expect(can.filter((c) => today.includes(c.slug) || c.needs.length > 0)).toEqual([])
      }
    }
  })

  it('has every exercise in exactly one group', () => {
    const can = openChoices(lower, plan)
    const grouped = PICK_GROUPS.flatMap((_, i) => picksInGroup(can, i))
    expect(grouped.map((c) => c.slug).sort()).toEqual(can.map((c) => c.slug).sort())
  })

  it('leads with beginner exercises on a first plan', () => {
    const can = openChoices(teen, plan)
    const firstHard = can.findIndex((choice) => !choice.recommended)
    expect(can.slice(firstHard).filter((choice) => choice.recommended)).toEqual([])
  })
})

describe('the first page', () => {
  it('offers up to six to add, none of them heavy, the shortest side first', () => {
    for (const name of SAMPLE_NAMES) {
      const workout = workoutFixture(name)
      const picks = bestPicks(workout, plan)
      expect({ name, n: picks.length > 2 && picks.length <= 6 }).toEqual({ name, n: true })
      expect(picks.filter((pick) => pick.longRest)).toEqual([])
      expect(new Set(picks.map((pick) => pick.slug)).size).toBe(picks.length)
    }
    // Upper: 8 sets of push, 12 of pull
    expect(bestPicks(upper, plan)[0].side).toBe('push')
  })

  it('offers the same movement to swap, and all of them can be put in', () => {
    for (const name of SAMPLE_NAMES) {
      const workout = workoutFixture(name)
      for (const row of mainRows(rowsOf(workout, plan)).filter((r) => r.kind !== 'cooldown')) {
        const picks = bestPicks(workout, plan, row)
        expect(picks.filter((pick) => pick.slug === row.slug)).toEqual([])
        const refused = picks.filter((pick) => 'refused' in pickCost(workout, plan, pick.slug, row))
        expect(refused.map((pick) => pick.slug)).toEqual([])
      }
    }
  })

  it('puts the plan’s own exercise first once it was swapped away', () => {
    const squat = rowNamed(lower, plan, 'Back Squat')
    const [pick] = bestPicks(lower, plan, squat)
    const swapped = after(lower, plan, { type: 'SWAP', id: squat.id, slug: pick.slug })
    const row = rowNamed(lower, swapped, pick.name)
    expect(bestPicks(lower, swapped, row)[0].slug).toBe(squat.slug)
  })

  it('puts what the app replaced first, not the plan’s own when they lack the gear for it', () => {
    const squat = rowNamed(lower, plan, 'Back Squat')
    const [was] = bestPicks(lower, plan, squat)
    const changed = {
      ...lower,
      places: Object.fromEntries(
        Object.entries(lower.places).map(([key, place]) => [
          key,
          { ...place, rows: place.rows.map((r) => (r.id === squat.id ? { ...r, was } : r)) },
        ])
      ),
    }
    const picks = bestPicks(changed, plan, { ...squat, slug: 'bulgarian_split_squat' })
    const slugs = picks.map((pick) => pick.slug)
    expect(slugs.indexOf(was.slug)).toBe(0)
    expect(slugs.lastIndexOf(was.slug)).toBe(0)
    expect(slugs).not.toContain('back_squat')
  })
})

describe('the search', () => {
  const can = openChoices(lower, plan)

  it('needs every word, in any order', () => {
    const found = findPicks(can, ' press  BENCH ')
    expect(found.length).toBeGreaterThan(0)
    expect(found.filter((c) => !/press/i.test(c.name) || !/bench/i.test(c.name))).toEqual([])
  })

  it('finds nothing for nothing', () => {
    expect([findPicks(can, '  '), findPicks(can, 'zzz')]).toEqual([[], []])
  })
})

describe('what a pick costs', () => {
  it('is the minutes the workout really gains', () => {
    const [pick] = bestPicks(lower, plan)
    const cost = pickCost(lower, plan, pick.slug)
    expect('minutes' in cost && cost.minutes).toBeGreaterThan(1)
  })

  it('says why when a day is full', () => {
    let draft = plan
    for (let i = 0; i < 6; i++) {
      const open = openChoices(teen, draft).find((c) => 'minutes' in pickCost(teen, draft, c.slug))
      if (!open) break
      draft = after(teen, draft, { type: 'ADD', slug: open.slug })
    }
    const next = openChoices(teen, draft)[0]
    expect(pickCost(teen, draft, next.slug)).toEqual({ refused: 'day is full' })
  })
})
