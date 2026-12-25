/**
 * Suggested weights over whole plans, for someone who does what the app shows
 * (docs/RELATED_LIFT_WEIGHTS.md, rule 8). Every workout goes through the real
 * start and finish functions.
 */
import { api } from '../_generated/api'
import { RELATED_LIFTS } from '../relatedLoads'
import type { EquipmentSetup } from '../../lib/trainingEquipment'
import { athlete, finish, start } from '../../jest/athleteFixture'

type Phase = 'GPP' | 'SPP' | 'SSP'
type Sets = [weight: number, reps: number][]
type Weights = Record<string, number | undefined>
const PLAN: Phase[] = ['GPP', 'SPP', 'SSP']
const LIFTS = Object.keys(RELATED_LIFTS)
const REACHED = 20
const MISSED = 1
type Setting = { equipmentSetup?: EquipmentSetup; skillLevel?: 'Moderate' | 'Advanced' }
const GYM: EquipmentSetup = { mode: 'gym', gear: [] }
const HOME: EquipmentSetup = { mode: 'home', gear: ['dumbbell', 'bench'] }
/** The athlete of the coach review */
const REVIEWED = { back_squat: 275, bench_press: 180, trap_bar_deadlift: 335 }

/** An athlete whose every workout is these lifts, in the phase asked for. */
async function everyLift(maxes = REVIEWED, lifts = LIFTS) {
  const a = await athlete()
  for (const [exerciseSlug, oneRepMax] of Object.entries(maxes))
    await a.me.mutation(api.userMaxes.setMaxBySlug, {
      exerciseSlug,
      oneRepMax,
      source: 'user_input',
    })
  const templates = await a.t.run(async (ctx) => {
    const { _id, _creationTime, ...first } = (await ctx.db.get(a.ids.templates[0]))!
    const exercises = lifts.map((slug, orderIndex) => ({
      ...first.exercises[1],
      exerciseId: a.ids.exerciseIds[slug],
      orderIndex,
    }))
    const template = (phase: Phase, day: number) =>
      ctx.db.insert('program_templates', { ...first, exercises, phase, day })
    return {
      GPP: await template('GPP', 11),
      SPP: await template('SPP', 12),
      SSP: await template('SSP', 13),
    }
  })
  const slugOf = new Map(Object.entries(a.ids.exerciseIds).map(([slug, id]) => [id, slug]))
  let step = 0
  /**
   * Does one workout, at the weights shown unless `other` says so. Returns the
   * weights shown, by the lift that was done.
   */
  return async (
    phase: Phase,
    other: Record<string, Sets> = {},
    // Three of the lifts are for advanced athletes only
    { equipmentSetup = GYM, skillLevel = 'Advanced' }: Setting = {}
  ): Promise<Weights> => {
    step += 1
    await a.t.run(async (ctx) => {
      const mine = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(templates[phase], { skillLevel })
      await ctx.db.patch(mine._id, {
        currentPhase: phase,
        sppUnlockedAt: 1,
        sspUnlockedAt: 1,
        equipmentSetup,
        skillLevel,
      })
    })
    const sessionId = await start({ ...a, ids: { ...a.ids, templates: [templates[phase]] } }, 0)
    const { rows } = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
    const shown: Weights = Object.fromEntries(
      rows!.map((row) => [slugOf.get(row.exerciseId)!, row.targetWeight])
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
    // Sharpen is over 10% more than Build, in two steps under it
    expect(weights('romanian_deadlift')[7]).toEqual([140, 150, 160])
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

describe('an exercise swapped away and back', () => {
  it('goes on from its own plan after workouts at home', async () => {
    const lifts = ['incline_bench_press', 'front_squat', 'romanian_deadlift']
    const steady = await followPlans(await everyLift(REVIEWED, lifts), 1)
    const workout = await everyLift(REVIEWED, lifts)
    const gym = await workout('GPP')
    const home = await workout('GPP', {}, { equipmentSetup: HOME })
    // Other lifts at home, and the Romanian deadlift with a dumbbell in each hand
    expect(home).toEqual({ db_bench_press: 55, goblet_squat: 55, romanian_deadlift: 70 })
    // A heavier weight on the lift done instead says nothing about this one
    await workout('GPP', { db_bench_press: [[80, REACHED]] }, { equipmentSetup: HOME })
    expect(await workout('GPP')).toEqual(gym)
    const back = await followPlans(workout, 3)
    for (const slug of lifts)
      expect([slug, back(slug)]).toEqual([slug, repeated(3, steady(slug)[0])])
    // The lift done instead kept its own
    expect(await workout('GPP', {}, { equipmentSetup: HOME })).toMatchObject({
      db_bench_press: 80,
      romanian_deadlift: 70,
    })
  })

  it('never passes a weight to a harder or an easier version', async () => {
    const lifts = ['sa_rotational_bench_press', 'single_leg_deadlift']
    const steady = await followPlans(await everyLift(REVIEWED, lifts), 1)
    const workout = await everyLift(REVIEWED, lifts)
    const easier = { skillLevel: 'Moderate' } as const
    const first = await workout('GPP', {}, easier)
    expect(first).toEqual({ sa_db_bench_press: 45, single_leg_rdl: 35 })
    // Far more than shown on the easier versions, and the harder ones start from the max
    const heavy: Record<string, Sets> = {
      sa_db_bench_press: [[80, REACHED]],
      single_leg_rdl: [[70, REACHED]],
    }
    await workout('GPP', heavy, easier)
    const harder = await followPlans(workout, 2)
    for (const slug of lifts)
      expect([slug, harder(slug)]).toEqual([slug, repeated(2, steady(slug)[0])])
    // And back to the easier ones, on the weights lifted there
    expect(await workout('GPP', {}, easier)).toEqual({ sa_db_bench_press: 80, single_leg_rdl: 70 })
  })
})
