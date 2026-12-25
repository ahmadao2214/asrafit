/**
 * Suggested weights over whole plans, for someone who does what the app shows
 * (docs/RELATED_LIFT_WEIGHTS.md, rule 8). Every workout goes through the real
 * start and finish functions.
 */
import { api } from '../_generated/api'
import { RELATED_LIFTS } from '../relatedLoads'
import { athlete, finish, start } from '../../jest/athleteFixture'

type Phase = 'GPP' | 'SPP' | 'SSP'
type Sets = [weight: number, reps: number][]
type Weights = Record<string, number | undefined>
const PLAN: Phase[] = ['GPP', 'SPP', 'SSP']
const LIFTS = Object.keys(RELATED_LIFTS)
const REACHED = 20
const MISSED = 1
/** The athlete of the coach review */
const REVIEWED = { back_squat: 275, bench_press: 180, trap_bar_deadlift: 335 }

/** An athlete whose every workout is all the related lifts, in the phase asked for. */
async function everyLift(maxes = REVIEWED) {
  const a = await athlete()
  for (const [exerciseSlug, oneRepMax] of Object.entries(maxes))
    await a.me.mutation(api.userMaxes.setMaxBySlug, {
      exerciseSlug,
      oneRepMax,
      source: 'user_input',
    })
  const templates = await a.t.run(async (ctx) => {
    const { _id, _creationTime, ...first } = (await ctx.db.get(a.ids.templates[0]))!
    const exercises = LIFTS.map((slug, orderIndex) => ({
      ...first.exercises[1],
      exerciseId: a.ids.exerciseIds[slug],
      orderIndex,
    }))
    // Three of the lifts are for advanced athletes only
    const skillLevel = 'Advanced' as const
    const mine = (await ctx.db.query('user_programs').first())!
    await ctx.db.patch(mine._id, { skillLevel })
    const template = (phase: Phase, day: number) =>
      ctx.db.insert('program_templates', { ...first, exercises, skillLevel, phase, day })
    return {
      GPP: await template('GPP', 11),
      SPP: await template('SPP', 12),
      SSP: await template('SSP', 13),
    }
  })
  let step = 0
  /** Does one workout, at the weights shown unless `other` says so. Returns the weights shown. */
  return async (phase: Phase, other: Record<string, Sets> = {}): Promise<Weights> => {
    step += 1
    await a.t.run(async (ctx) => {
      const mine = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(mine._id, { currentPhase: phase, sppUnlockedAt: 1, sspUnlockedAt: 1 })
    })
    const sessionId = await start({ ...a, ids: { ...a.ids, templates: [templates[phase]] } }, 0)
    const { rows } = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
    const shown = Object.fromEntries(
      LIFTS.map((slug) => [
        slug,
        rows!.find((row) => row.exerciseId === a.ids.exerciseIds[slug])?.targetWeight,
      ])
    )
    const log: Record<string, Sets> = {}
    for (const [slug, weight] of Object.entries(shown)) if (weight) log[slug] = [[weight, REACHED]]
    await finish(a, sessionId, { ...log, ...other })
    // Tests finish within one millisecond; workouts don't
    await a.t.run((ctx) => ctx.db.patch(sessionId, { completedAt: 1_000_000 + step }))
    return shown
  }
}

type Workout = Awaited<ReturnType<typeof everyLift>>

/** Each plan's weights for one lift: Build, Strength, Sharpen. */
async function followPlans(workout: Workout, count: number) {
  const plans: Weights[][] = []
  for (let plan = 0; plan < count; plan++) {
    const shown: Weights[] = []
    for (const phase of PLAN) shown.push(await workout(phase))
    plans.push(shown)
  }
  return (slug: string) => plans.map((shown) => shown.map((weights) => weights[slug]))
}
const repeated = <T>(count: number, value: T): T[] => Array.from({ length: count }, () => value)

describe('eight plans, with every set done as shown', () => {
  it('never lowers the Build weight of any related lift', async () => {
    const weights = await followPlans(await everyLift(), 8)
    const build = (slug: string) => weights(slug).map(([first]) => first)
    expect(LIFTS.length).toBe(22)
    expect(LIFTS.filter((slug) => !build(slug)[0])).toEqual([])
    expect(LIFTS.map((slug) => [slug, build(slug)])).toEqual(
      LIFTS.map((slug) => [slug, repeated(8, build(slug)[0])])
    )
    // Nor do the other two phases move
    expect(LIFTS.map((slug) => [slug, weights(slug)])).toEqual(
      LIFTS.map((slug) => [slug, repeated(8, weights(slug)[0])])
    )
    expect(weights('db_bench_press')[7]).toEqual([55, 55, 60])
    expect(weights('goblet_squat')[7]).toEqual([55, 55, 60])
    // Capped at 10% over the first weight
    expect(weights('romanian_deadlift')[7]).toEqual([140, 150, 150])
  })

  it('holds for a lighter athlete, whose bar lifts can start on effort', async () => {
    const maxes = { back_squat: 115, bench_press: 65, trap_bar_deadlift: 95 }
    const weights = await followPlans(await everyLift(maxes), 8)
    const build = (slug: string) => weights(slug).map(([first]) => first)
    expect(LIFTS.map((slug) => [slug, build(slug)])).toEqual(
      LIFTS.map((slug) => [slug, repeated(8, build(slug)[0])])
    )
  })
})

describe('sets not done as shown', () => {
  it('start again from a heavier or a lighter weight, and hold there', async () => {
    const workout = await everyLift()
    expect(await workout('GPP')).toMatchObject({ db_bench_press: 55, goblet_squat: 55 })
    const changed = await workout('GPP', {
      db_bench_press: [[70, REACHED]],
      goblet_squat: [[40, REACHED]],
    })
    expect(changed).toMatchObject({ db_bench_press: 55, goblet_squat: 55 })
    const weights = await followPlans(workout, 3)
    expect(weights('db_bench_press')).toEqual(repeated(3, [70, 70, 75]))
    expect(weights('goblet_squat')).toEqual(repeated(3, [40, 40, 45]))
  })

  it('start again from 5 lb under a miss, or from what they completed', async () => {
    const workout = await everyLift()
    await workout('GPP', {
      db_bench_press: [[55, MISSED]],
      // The weight shown was done, and a heavier one was not
      goblet_squat: [
        [55, REACHED],
        [70, MISSED],
      ],
    })
    const weights = await followPlans(workout, 3)
    expect(weights('db_bench_press').map(([build]) => build)).toEqual([50, 50, 50])
    expect(weights('goblet_squat').map(([build]) => build)).toEqual([55, 55, 55])
  })

  it('never raise a weight by more than 10% at once, also from a weight chosen in Sharpen', async () => {
    const workout = await everyLift()
    await workout('SSP', {
      conventional_deadlift: [[300, REACHED]],
      goblet_squat: [[100, REACHED]],
    })
    const weights = await followPlans(workout, 3)
    for (const slug of ['conventional_deadlift', 'goblet_squat']) {
      const shown = weights(slug).flat() as number[]
      const raises = shown.slice(1).map((weight, i) => weight / shown[i])
      expect([slug, Math.max(...raises) <= 1.1]).toEqual([slug, true])
      expect([slug, weights(slug)]).toEqual([slug, repeated(3, weights(slug)[0])])
    }
  })
})
