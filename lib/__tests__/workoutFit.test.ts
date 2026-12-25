import { GYM, SAMPLE_NAMES, workoutFixture, type SampleName } from '../../jest/workoutFixture'
import { placeKey } from '../workoutDraft'
import {
  addedId,
  fitWorkout,
  isTraining,
  mostSets,
  mostSetsInDay,
  trainingSets,
  type FitAthlete,
  type HeldValues,
} from '../workoutFit'
import { shownMinutes, workoutMinutes } from '../workoutMinutes'

const NOTHING_HELD: HeldValues = { rows: {}, added: [] }
const EVERY_MINUTE = Array.from({ length: 111 }, (_, i) => i + 10)

function setup(name: SampleName, over?: Partial<FitAthlete>) {
  const { athlete, places } = workoutFixture(name, over)
  const { rows: plan, choices } = places[placeKey(GYM)]
  const recommended = choices.filter((choice) => choice.recommended)
  return {
    athlete,
    plan,
    choices: recommended,
    fit: (target: number, held = NOTHING_HELD) =>
      fitWorkout(plan, target, athlete, held, recommended),
  }
}
const added = (rows: ReturnType<typeof fitWorkout>) => rows.filter((row) => row.from === 'dial')

describe.each(SAMPLE_NAMES)('fitWorkout: %s', (name) => {
  const { athlete, plan, choices, fit } = setup(name)
  const full = workoutMinutes(fitWorkout(plan, 999, athlete, NOTHING_HELD, []))

  it('keeps every rule at every minute from 10 to 120', () => {
    const broken: string[] = []
    let before: string[] = []
    for (const target of EVERY_MINUTE) {
      const rows = fit(target)
      const picks = added(rows)
      const check = (rule: string, holds: boolean) => {
        if (!holds) broken.push(`${rule} at ${target}`)
      }
      check('nothing added before the plan is full', target > full || picks.length === 0)
      check(
        'more time only adds to the end',
        before.every((id, i) => id === picks[i]?.id)
      )
      before = picks.map((row) => row.id)
      const main = rows.filter((row) => row.kind !== 'warmup').map((row) => row.slug)
      check('no exercise twice', new Set(main).size === main.length)
      check('no heavy or explosive exercise added', !picks.some((r) => r.buildUp || r.longRest))
      check(
        'never more than two steps of extra rest',
        picks.every((row) => {
          const own = choices.find((choice) => choice.slug === row.slug)!
          return row.restSeconds - own.restSeconds <= 30
        })
      )
      check(
        'sets of one exercise',
        rows.every(
          (row) => !isTraining(row) || row.sets <= Math.max(mostSets(athlete), row.plannedSets)
        )
      )
      check('the first lift stays', rows.find((row) => row.kind === 'lift')!.sets > 0)
      check('the cooldown is last', picks.length === 0 || rows.at(-1)!.kind === 'cooldown')
      const sets = (side: string) =>
        rows.reduce((sum, row) => sum + (row.side === side ? row.sets : 0), 0)
      const planApart = Math.abs(
        plan.reduce((n, r) => n + (r.side === 'push' ? r.sets : r.side === 'pull' ? -r.sets : 0), 0)
      )
      check(
        'push and pull stay close',
        Math.abs(sets('push') - sets('pull')) <= Math.max(3, planApart)
      )
      check(
        'the day limit under 18',
        athlete.ageGroup !== '14-17' || trainingSets(rows) <= mostSetsInDay(plan, athlete)
      )
    }
    expect(broken).toEqual([])
  })

  it('gives the same rows for the same time', () => {
    expect(fit(100)).toEqual(fit(100))
  })

  it('adds nothing in the easy week, or in the last week before a date', () => {
    expect(added(setup(name, { week: 4 }).fit(120))).toEqual([])
    expect(added(setup(name, { easeOff: true }).fit(120))).toEqual([])
  })

  it('adds nothing when it is given nothing to add', () => {
    expect(added(fitWorkout(plan, 120, athlete, NOTHING_HELD, []))).toEqual([])
  })

  it('works around what was set by hand', () => {
    const [first, second] = plan.filter((row) => row.kind === 'lift')
    const held: HeldValues = {
      rows: { [first.id]: { sets: 1, restSeconds: 135 }, [second.id]: { removed: true } },
      added: [],
    }
    for (const target of [15, 40, 60, 120]) {
      const rows = fit(target, held)
      expect(rows.find((row) => row.id === first.id)).toMatchObject({ sets: 1, restSeconds: 135 })
      expect(rows.find((row) => row.id === second.id)!.sets).toBe(0)
    }
  })

  it('does not add an exercise the athlete already added', () => {
    const pick = added(fit(120))[0]
    const { slug } = pick
    const mine = { ...choices.find((choice) => choice.slug === slug)!, id: addedId(slug) }
    const rows = fit(120, { rows: {}, added: [mine] })
    expect(rows.filter((row) => row.slug === slug)).toHaveLength(1)
  })
})

it.each(['lower', 'upper'] as const)('lands on every 5 minutes past the full plan: %s', (name) => {
  const { fit } = setup(name)
  const missed = [75, 80, 85, 90, 95, 100, 105, 110, 115, 120].filter(
    (target) => shownMinutes(workoutMinutes(fit(target))) !== target
  )
  expect(missed).toEqual([])
})
