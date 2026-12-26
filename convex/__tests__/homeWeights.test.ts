/**
 * Weights a home athlete owns: the rule on its own, then saved and read through
 * the preview, Today, Start and the connector (docs/RELATED_LIFT_WEIGHTS.md).
 */
import { api, internal } from '../_generated/api'
import { weightKindsFor } from '../equipmentCatalog'
import { changeHomeWeights, fitToOwned, type HomeWeights } from '../homeWeights'
import { RELATED_LIFTS, keepsPlan } from '../relatedLoads'
import type { EquipmentSetup } from '../../lib/trainingEquipment'
import { athlete, finish, ownAndKeep, start, train, type Athlete } from '../../jest/athleteFixture'

const pair = (...weights: number[]) => ({
  fixed: weights.map((lb) => ({ lb, count: 2 as const })),
})
const one = (...weights: number[]) => ({
  fixed: weights.map((lb) => ({ lb, count: 1 as const })),
})
const homeWith = (...gear: string[]): EquipmentSetup => ({ mode: 'home', gear })
const both = homeWith('dumbbell', 'bench', 'kettlebell')

/** Goblet squat: one weight, a dumbbell or a kettlebell. */
const goblet = (suggested: number, homeWeights?: HomeWeights, setup = both) =>
  fitToOwned({ slug: 'goblet_squat', suggested, eachHand: false, setup, homeWeights })
/** Dumbbell bench press: one in each hand, dumbbells only. */
const benchPair = (suggested: number, homeWeights?: HomeWeights, setup = both) =>
  fitToOwned({ slug: 'db_bench_press', suggested, eachHand: true, setup, homeWeights })
/** Kickstand RDL: one in each hand, either kind. */
const kickstand = (suggested: number, homeWeights?: HomeWeights, setup = both) =>
  fitToOwned({ slug: 'kickstand_rdl', suggested, eachHand: true, setup, homeWeights })

describe('a suggestion fitted to the weights an athlete owns', () => {
  it('rule 1: is the heaviest at or under it, never over, not even by 5 lb', () => {
    const owned = { dumbbell: pair(25, 40, 50) }
    expect(benchPair(45, owned)).toEqual({
      weight: 40,
      fit: { suggested: 45, gear: 'dumbbell' },
      isHeaviest: false,
    })
    expect(benchPair(40, owned)?.weight).toBe(40)
    expect(benchPair(49.5, owned)?.weight).toBe(40)
    for (let suggested = 5; suggested <= 100; suggested += 2.5) {
      for (const lift of [goblet, benchPair, kickstand]) {
        const weight = lift(suggested, {
          dumbbell: pair(5, 12, 22.5, 50),
          kettlebell: one(35),
        })?.weight
        expect(weight).toBeLessThanOrEqual(suggested)
      }
    }
  })

  it('rule 2: needs a pair for one in each hand, and uses half a pair for one', () => {
    const owned = { dumbbell: { fixed: [...pair(25).fixed, ...one(40).fixed] } }
    expect(benchPair(45, owned)?.weight).toBe(25)
    expect(goblet(45, { ...owned, kettlebell: one(20) })?.weight).toBe(40)
    expect(goblet(45, { dumbbell: pair(40), kettlebell: one(20) })?.weight).toBe(40)
  })

  it('rule 2: never makes a pair of one dumbbell and one kettlebell', () => {
    expect(kickstand(45, { dumbbell: one(35), kettlebell: one(35) })).toEqual({
      fit: { suggested: 45, needsTwo: true },
    })
  })

  it('rule 3: looks at both kinds, and a tie goes to the dumbbell', () => {
    const heavier = { dumbbell: pair(25), kettlebell: one(35) }
    expect(goblet(45, heavier)).toEqual({
      weight: 35,
      fit: { suggested: 45, gear: 'kettlebell' },
      isHeaviest: true,
    })
    const tie = { dumbbell: pair(35), kettlebell: one(35) }
    expect(goblet(45, tie)?.fit.gear).toBe('dumbbell')
    // A kettlebell is no use to a dumbbell lift
    expect(benchPair(45, { dumbbell: pair(25), kettlebell: pair(45) })?.weight).toBe(25)
  })

  it('rule 4: is their heaviest when all are lighter, and says what was suggested', () => {
    expect(benchPair(45, { dumbbell: pair(10, 25) })).toEqual({
      weight: 25,
      fit: { suggested: 45, gear: 'dumbbell' },
      isHeaviest: true,
    })
  })

  it('knows when they own nothing heavier that the lift can use', () => {
    const half = { dumbbell: { fixed: [...pair(25).fixed, ...one(40).fixed] } }
    expect(benchPair(25, half)?.isHeaviest).toBe(true)
    expect(goblet(25, half)?.isHeaviest).toBe(false)
    // Kettlebells are no use to a dumbbell lift, and unpicked ones to none
    const kinds = { dumbbell: pair(25), kettlebell: pair(35) }
    expect(benchPair(25, kinds)?.isHeaviest).toBe(true)
    expect(goblet(25, kinds)?.isHeaviest).toBe(false)
    expect(goblet(25, kinds, homeWith('dumbbell'))?.isHeaviest).toBe(true)
    const adjustable = {
      dumbbell: { fixed: [], adjustable: { from: 5, to: 50, count: 2 as const } },
    }
    expect(benchPair(45, adjustable)?.isHeaviest).toBe(false)
    expect(benchPair(50, adjustable)?.isHeaviest).toBe(true)
  })

  it('rule 5: is no weight when all are heavier, or there is one and the lift needs two', () => {
    expect(benchPair(30, { dumbbell: pair(50) })).toEqual({ fit: { suggested: 30 } })
    expect(benchPair(45, { dumbbell: one(25) })).toEqual({
      fit: { suggested: 45, needsTwo: true },
    })
    expect(goblet(25, { dumbbell: pair(50), kettlebell: one(35) })).toEqual({
      fit: { suggested: 25 },
    })
    // Unless the caller says the lightest may be used
    const row = { slug: 'goblet_squat', suggested: 65, eachHand: false }
    const owned = { setup: homeWith('dumbbell'), homeWeights: { dumbbell: pair(70, 90) } }
    expect(fitToOwned({ ...row, ...owned, mayGoOver: (lb) => lb === 70 })).toEqual({
      weight: 70,
      fit: { suggested: 65, gear: 'dumbbell' },
    })
  })

  it('rule 7: is left alone when nothing is saved', () => {
    for (const nothing of [undefined, {}, { dumbbell: pair() }]) {
      for (const lift of [goblet, benchPair, kickstand]) expect(lift(45, nothing)).toBeNull()
    }
  })

  it('ignores a kind the athlete no longer picks, and uses it again once picked', () => {
    const owned = { dumbbell: pair(40), kettlebell: one(20) }
    expect(goblet(45, owned, homeWith('kettlebell'))?.weight).toBe(20)
    expect(goblet(45, owned, both)?.weight).toBe(40)
    // Neither picked: the lift is shown with its gear missing, as before
    expect(goblet(45, owned, homeWith('band'))).toBeNull()
  })

  it('keeps the suggestion when a kind picked but not filled in may have it', () => {
    expect(goblet(30, { dumbbell: pair(50) })).toBeNull()
    expect(goblet(30, { dumbbell: pair(50), kettlebell: pair() })).toBeNull()
    expect(goblet(30, { kettlebell: one(50) })).toBeNull()
    // One pair of hands, one dumbbell: the kettlebells may be a pair
    expect(kickstand(30, { dumbbell: one(25) })).toBeNull()
    // A dumbbell they own still wins over one we know nothing about
    expect(goblet(45, { dumbbell: pair(25) })?.weight).toBe(25)
    // Kettlebells can't help a dumbbell lift, and unpicked ones can't help any
    expect(benchPair(30, { dumbbell: pair(50) })).toEqual({ fit: { suggested: 30 } })
    expect(goblet(30, { dumbbell: pair(50) }, homeWith('dumbbell'))).toEqual({
      fit: { suggested: 30 },
    })
  })

  it('takes any weight inside an adjustable range, and its top above it', () => {
    const range = (count: 1 | 2) => ({
      dumbbell: { fixed: [], adjustable: { from: 10, to: 52.5, count } },
    })
    expect(benchPair(45, range(2))?.weight).toBe(45)
    expect(benchPair(10, range(2))?.weight).toBe(10)
    expect(benchPair(60, range(2))?.weight).toBe(52.5)
    expect(benchPair(5, range(2))).toEqual({ fit: { suggested: 5 } })
    expect(benchPair(45, range(1))?.weight).toBeUndefined()
    expect(goblet(45, range(1))?.weight).toBe(45)
    const withFixed = { dumbbell: { ...range(2).dumbbell, ...pair(55) } }
    expect(benchPair(60, withFixed)?.weight).toBe(55)
    expect(benchPair(50, withFixed)?.weight).toBe(50)
  })

  it('does nothing at the gym, or to a lift done with a bar', () => {
    const owned = { dumbbell: pair(25), kettlebell: one(20) }
    expect(goblet(45, owned, { mode: 'gym', gear: [] })).toBeNull()
    expect(goblet(45, owned, { mode: 'gym', gear: ['dumbbell'] })).toBeNull()
    const row = { slug: 'front_squat', suggested: 95, eachHand: false, setup: both }
    expect(fitToOwned({ ...row, homeWeights: owned })).toBeNull()
  })

  it('knows the gear of every lift that gets a dumbbell weight', () => {
    const without = Object.entries(RELATED_LIFTS)
      .filter(([slug, { gear }]) => gear !== 'barbell' && weightKindsFor(slug)[0] !== 'dumbbell')
      .map(([slug]) => slug)
    expect(without).toEqual([])
    expect(weightKindsFor('romanian_deadlift')).toEqual(['dumbbell'])
    expect(weightKindsFor('goblet_squat')).toEqual(['dumbbell', 'kettlebell'])
  })
})

describe('saving them', () => {
  it('changes only the kind sent, puts it in order, and clears an empty one', () => {
    const saved = changeHomeWeights(undefined, { dumbbell: pair(40, 25) })
    expect(saved).toEqual({ dumbbell: pair(25, 40) })
    const added = changeHomeWeights(saved, { kettlebell: one(35) })
    expect(added).toEqual({ dumbbell: pair(25, 40), kettlebell: one(35) })
    const cleared = changeHomeWeights(added, { dumbbell: pair() })
    expect(cleared).toEqual({ kettlebell: one(35) })
    expect(changeHomeWeights(cleared, { kettlebell: pair() })).toBeUndefined()
  })

  it('takes 1 to 200 lb in halves, 40 of a kind, each once', () => {
    const upTo = (count: number) => pair(...Array.from({ length: count }, (_, i) => i + 1))
    const adjustable = (from: number, to: number) => ({
      fixed: [],
      adjustable: { from, to, count: 1 as const },
    })
    for (const dumbbell of [pair(1, 22.5, 200), upTo(40), adjustable(1, 200), adjustable(5, 52.5)])
      expect(changeHomeWeights(undefined, { dumbbell })).toEqual({ dumbbell })
    for (const refused of [
      pair(0.5),
      pair(0),
      pair(-5),
      pair(200.5),
      pair(22.25),
      pair(NaN),
      pair(Infinity),
      upTo(41),
      { fixed: [...pair(25).fixed, ...one(25).fixed] },
      adjustable(0, 50),
      adjustable(5, 205),
      adjustable(5.2, 50),
      adjustable(50, 5),
    ]) {
      expect(() => changeHomeWeights(undefined, { dumbbell: refused })).toThrow()
      expect(() => changeHomeWeights(undefined, { kettlebell: refused })).toThrow()
    }
  })
})

type Row = {
  exercise?: { slug: string }
  targetWeight?: number
  loadSource?: string
  estimatedFrom?: object
  maxNeeded?: object
  eachHand?: boolean
  rpeTarget?: object
  scaledReps?: string
  ownedFit?: object
}
const bySlug = (rows: readonly unknown[]) =>
  Object.fromEntries((rows as Row[]).map((row) => [row.exercise!.slug, row]))

const preview = async ({ me, ids }: Athlete, day = 0, equipmentSetup?: EquipmentSetup) =>
  bySlug(
    (await me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates[day],
      equipmentSetup,
    }))!.exercises
  )
const setMax = ({ me }: Athlete, exerciseSlug: string, oneRepMax: number) =>
  me.mutation(api.userMaxes.setMaxBySlug, { exerciseSlug, oneRepMax, source: 'user_input' })
const pick = ({ me }: Athlete, equipmentSetup: EquipmentSetup) =>
  me.mutation(api.userPrograms.setEquipmentSetup, { equipmentSetup })
/** Athletes who swap back to the bench press whatever their weights: to follow its weight. */
const pressers = new WeakSet<Athlete['t']>()
const own = (a: Athlete, homeWeights: HomeWeights) =>
  pressers.has(a.t)
    ? ownAndKeep(a, homeWeights, ['db_bench_press'])
    : a.me.mutation(api.userPrograms.setHomeWeights, { homeWeights })
const program = async ({ me }: Athlete) =>
  (await me.query(api.userPrograms.getCurrentUserProgram, {}))!

/** An athlete at home with every max, before they save any weights. */
async function atHome() {
  const a = await athlete()
  for (const lift of ['bench_press', 'back_squat', 'trap_bar_deadlift']) await setMax(a, lift, 250)
  await pick(a, both)
  return a
}

describe('weights an athlete owns, in their workouts', () => {
  it('changes nothing until they save some, and nothing again once cleared', async () => {
    const a = await atHome()
    const before = await preview(a)
    // What main gives these maxes at home
    const weights = Object.values(before).flatMap((row) =>
      row.targetWeight ? [[row.exercise!.slug, row.targetWeight]] : []
    )
    expect(Object.fromEntries(weights)).toEqual({
      db_bench_press: 80,
      goblet_squat: 50,
      romanian_deadlift: 50,
      reverse_lunge: 35,
      sa_db_floor_press: 60,
    })
    expect(Object.values(before).filter((row) => 'ownedFit' in row)).toEqual([])
    await own(a, { dumbbell: pair(25) })
    expect(await preview(a)).not.toEqual(before)
    expect(await own(a, { dumbbell: pair() })).toBeNull()
    expect(await program(a)).not.toHaveProperty('homeWeights')
    expect(await preview(a)).toEqual(before)
  })

  it('is the same on the workout, Today, the started session and the connector', async () => {
    const a = await atHome()
    const before = await preview(a)
    await own(a, { dumbbell: pair(25, 50), kettlebell: one(35) })
    const rows = await preview(a)
    expect(rows.db_bench_press).toEqual({
      ...before.db_bench_press,
      targetWeight: 50,
      repsTo: 20,
      ownedFit: { suggested: before.db_bench_press.targetWeight, gear: 'dumbbell' },
      unfitted: {
        weight: before.db_bench_press.targetWeight,
        reps: before.db_bench_press.scaledReps,
        rpe: before.db_bench_press.rpeTarget,
        from: before.db_bench_press.estimatedFrom,
      },
    })
    // One in each hand for want of a bar
    expect(rows.romanian_deadlift).toMatchObject({ targetWeight: 50, eachHand: true })

    const today = await a.me.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(bySlug(today!.exercises).db_bench_press).toMatchObject({
      targetWeight: 50,
      ownedFit: rows.db_bench_press.ownedFit,
    })
    const tool = await a.t.query(internal.chatHands.readToday, { clerkId: 'clerk_load' })
    expect(tool.main.find((row) => row.name === 'Dumbbell Bench Press')).toMatchObject({
      targetWeightLb: 50,
      weightIsEachHand: true,
    })
    // A weight they own is no guess; one with nothing saved for it still is
    const isEstimate = async () =>
      (await a.t.query(internal.chatHands.readToday, { clerkId: 'clerk_load' })).main.find(
        (row) => row.name === 'Dumbbell Bench Press'
      )!.targetWeightIsEstimate
    expect(await isEstimate()).toBe(false)
    await own(a, { dumbbell: pair(), kettlebell: pair() })
    expect(await isEstimate()).toBe(true)
    await own(a, { dumbbell: pair(25, 50), kettlebell: one(35) })

    // A started workout keeps the weight, whatever they buy next
    const sessionId = await start(a, 0)
    await own(a, { dumbbell: pair(5) })
    const session = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
    const isBench = (row: { exerciseId: string }) =>
      row.exerciseId === a.ids.exerciseIds.db_bench_press
    expect(session.rows!.find(isBench)?.targetWeight).toBe(50)
    expect(session.scalingSnapshot!.prescriptions!.find(isBench)?.suggested?.weight).toBe(50)
    const open = await a.me.query(api.gppWorkoutSessions.getById, { sessionId })
    expect(bySlug(open!.template!.exercises).db_bench_press).toMatchObject({
      targetWeight: 50,
      ownedFit: rows.db_bench_press.ownedFit,
    })
    expect(await isEstimate()).toBe(false)
  })

  it('goes back to effort when nothing they own can be used and they want that lift', async () => {
    const a = await atHome()
    pressers.add(a.t)
    const before = (await preview(a)).db_bench_press
    await own(a, { dumbbell: one(25) })
    const row = (await preview(a)).db_bench_press
    expect(row.ownedFit).toEqual({ suggested: before.targetWeight, needsTwo: true })
    for (const gone of ['targetWeight', 'loadSource', 'estimatedFrom', 'maxNeeded'])
      expect(row).not.toHaveProperty(gone)
    // The dose stays as the coach wrote it
    expect(row.rpeTarget).toEqual(before.rpeTarget)
    expect(row.scaledReps).toBe(before.scaledReps)
    // It starts and saves as a lift with no weight does
    const sessionId = await start(a, 0)
    const session = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
    const saved = session.rows!.find((r) => r.exerciseId === a.ids.exerciseIds.db_bench_press)!
    expect(saved.targetWeight).toBeUndefined()
    expect(saved).not.toHaveProperty('estimatedFrom')
    expect(
      session.scalingSnapshot!.prescriptions!.find((r) => r.exerciseId === saved.exerciseId)
    ).toMatchObject({ unfitted: { weight: before.targetWeight, from: before.estimatedFrom } })
  })

  it('rule 6: starts from the last weight they lifted once that one is gone', async () => {
    const a = await atHome()
    await own(a, { dumbbell: pair(25, 40, 50, 55) })
    // Their own choice, under the 55 shown
    await train(a, 0, { db_bench_press: [[50, 20]] })
    expect((await preview(a, 1)).db_bench_press).toMatchObject({
      targetWeight: 50,
      loadSource: 'logged',
    })
    await own(a, { dumbbell: pair(25, 40, 60) })
    expect((await preview(a, 1)).db_bench_press).toMatchObject({
      targetWeight: 40,
      loadSource: 'logged',
      ownedFit: { suggested: 50, gear: 'dumbbell' },
    })
  })

  it('leaves the gym alone, and fits one workout switched to Home', async () => {
    const a = await atHome()
    await pick(a, { mode: 'gym', gear: [] })
    const gym = await preview(a)
    await own(a, { dumbbell: pair(40) })
    expect(await preview(a)).toEqual(gym)
    expect((await preview(a, 0, both)).db_bench_press.targetWeight).toBe(40)
  })

  it('outlives an older app saving its equipment, a switch to the gym and a new intake', async () => {
    const a = await atHome()
    const owned = { dumbbell: pair(40), kettlebell: one(35) }
    expect(await own(a, owned)).toEqual(owned)
    // Installed apps save the whole of `equipmentSetup`, and know no `homeWeights`
    for (const setup of [homeWith('band'), { mode: 'gym' as const, gear: [] }, both]) {
      await pick(a, setup)
      expect((await program(a)).homeWeights).toEqual(owned)
    }
    expect((await preview(a)).db_bench_press.targetWeight).toBe(40)
    const sportId = (await a.t.run((ctx) => ctx.db.query('sports').first()))!._id
    await a.me.mutation(api.userPrograms.completeIntake, {
      sportId,
      yearsOfExperience: 2,
      preferredTrainingDaysPerWeek: 2,
      ageGroup: '18-35',
      intakeType: 'reassessment',
      equipmentSetup: both,
    })
    expect((await program(a)).homeWeights).toEqual(owned)
  })

  it('keeps what another phone saved while this one changed them (regression)', async () => {
    const a = await atHome()
    await own(a, { dumbbell: pair(15) })
    await own(a, { dumbbell: pair(15, 35), kettlebell: one(35) })
    const fromPhone = { homeWeights: { dumbbell: pair(15, 40) }, from: { dumbbell: pair(15) } }
    await a.me.mutation(api.userPrograms.setHomeWeights, fromPhone)
    const both = { dumbbell: pair(15, 35, 40), kettlebell: one(35) }
    expect((await program(a)).homeWeights).toEqual(both)
    // The limits hold for the two together, and nothing is lost when they are passed
    const many = Array.from({ length: 38 }, (_, i) => 100 + i)
    await expect(
      a.me.mutation(api.userPrograms.setHomeWeights, {
        homeWeights: { dumbbell: pair(15, ...many) },
        from: { dumbbell: pair(15) },
      })
    ).rejects.toThrow('up to 40')
    expect((await program(a)).homeWeights).toEqual(both)
    // Without `from`, a kind that is sent replaces the saved one
    await own(a, { dumbbell: pair(25) })
    expect((await program(a)).homeWeights).toEqual({ dumbbell: pair(25), kettlebell: one(35) })
  })

  it('takes back the exercises they had gone back to, those that exist (regression)', async () => {
    const a = await atHome()
    const change = (weights: HomeWeights, from: HomeWeights, keep?: string[]) =>
      a.me.mutation(api.userPrograms.setHomeWeights, { homeWeights: weights, from, keep })
    const [before, after] = [{ dumbbell: pair(25) }, { dumbbell: pair(25, 30) }]
    await ownAndKeep(a, before, ['goblet_squat'])
    await change(after, before)
    expect((await program(a)).homeWeights).toEqual(after)
    await change(before, after, ['goblet_squat', 'goblet_squat', 'nothing_like_it'])
    expect((await program(a)).homeWeights).toEqual({ ...before, keep: ['goblet_squat'] })
    // Another phone added weights of either kind meanwhile: they went with other weights
    for (const other of [{ dumbbell: pair(25, 30, 50, 60) }, { kettlebell: one(35) }]) {
      await ownAndKeep(a, before, ['goblet_squat'])
      await change(after, before)
      await own(a, other)
      await change(before, after, ['goblet_squat'])
      expect((await program(a)).homeWeights?.keep).toBeUndefined()
      await own(a, { dumbbell: pair(), kettlebell: one() })
    }
    const many = Array.from({ length: 51 }, (_, i) => `slug_${i}`)
    await expect(change(after, before, many)).rejects.toThrow('up to 50')
  })

  it('checks the limits on the server and keeps what was saved', async () => {
    const a = await atHome()
    await own(a, { dumbbell: pair(25) })
    await expect(own(a, { dumbbell: pair(205) })).rejects.toThrow('1 to 200 lb')
    await expect(own(a, { kettlebell: one(16.2) })).rejects.toThrow('half pounds')
    expect((await program(a)).homeWeights).toEqual({ dumbbell: pair(25) })
    await expect(
      a.t.mutation(api.userPrograms.setHomeWeights, { homeWeights: {} })
    ).rejects.toThrow('Not authenticated')
  })
})

type Phase = 'GPP' | 'SPP' | 'SSP'
type Lifted = [weight: number, reps: number][]
const REACHED = 20
const MISSED = 1

/**
 * An athlete with a 225 lb bench press who trains one phase after another.
 * `next` opens a workout in a phase and gives its dumbbell bench press; `lift`
 * then does it, at the weight shown unless told otherwise.
 */
async function overPhases(homeWeights?: HomeWeights, benchMax = 225) {
  const a = await athlete()
  pressers.add(a.t)
  if (benchMax) await setMax(a, 'bench_press', benchMax)
  await pick(a, both)
  if (homeWeights) await own(a, homeWeights)
  let step = 0
  let template = a.ids.templates[0]
  const next = async (phase: Phase): Promise<Row> => {
    step += 1
    template = await a.t.run(async (ctx) => {
      const { _id, _creationTime, ...first } = (await ctx.db.get(a.ids.templates[0]))!
      const mine = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(mine._id, {
        currentPhase: phase,
        sppUnlockedAt: 1,
        sspUnlockedAt: 1,
      })
      return await ctx.db.insert('program_templates', { ...first, phase, day: 10 + step })
    })
    const workout = await a.me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: template,
    })
    return bySlug(workout!.exercises).db_bench_press
  }
  const lift = async (sets: Lifted) => {
    const sessionId = await start({ ...a, ids: { ...a.ids, templates: [template] } }, 0)
    await finish(a, sessionId, { db_bench_press: sets })
    // Tests finish within one millisecond; workouts don't
    await a.t.run((ctx) => ctx.db.patch(sessionId, { completedAt: 1_000_000 + step }))
    return sessionId
  }
  /** The weight shown in each phase, every one of them lifted as asked. */
  const follow = async (phases: Phase[]) => {
    const shown: (number | undefined)[] = []
    for (const phase of phases) {
      const weight = (await next(phase)).targetWeight
      shown.push(weight)
      if (weight) await lift([[weight, REACHED]])
    }
    return shown
  }
  return { a, next, lift, follow }
}
const times = <T>(count: number, list: T[]) => Array.from({ length: count }, () => list).flat()

describe('rule 8: a fitted weight, over the phases of a plan', () => {
  it('stays at 25 for someone with only 25s', async () => {
    const { follow } = await overPhases({ dumbbell: pair(25) })
    expect(await follow(['GPP', 'SPP', 'SSP', 'GPP'])).toEqual([25, 25, 25, 25])
  })

  it('goes up and down with the dose and not down for good', async () => {
    const { follow } = await overPhases({ dumbbell: pair(10, 25, 40, 55, 70) })
    expect(await follow(['SSP', 'GPP', 'SSP', 'GPP', 'SSP'])).toEqual([70, 70, 70, 70, 70])
  })

  it('has no drift after eight times through the plan, from rounding or fitting', async () => {
    const { next, follow } = await overPhases({ dumbbell: pair(10, 25, 40, 55, 70) })
    const phases: Phase[] = ['SSP', 'GPP', 'SPP']
    const suggested = async () => {
      const found: Row['ownedFit'][] = []
      for (const phase of phases) found.push((await next(phase)).ownedFit)
      return found
    }
    await follow(phases)
    const early = await suggested()
    const shown = await follow(times(8, phases))
    expect(shown).toEqual(times(8, shown.slice(0, 3)))
    expect(await suggested()).toEqual(early as object[])
  })

  it('has no drift with an adjustable pair, which gives the suggestion itself', async () => {
    const { follow } = await overPhases({
      dumbbell: { fixed: [], adjustable: { from: 5, to: 90, count: 2 } },
    })
    const phases: Phase[] = ['SSP', 'GPP', 'SPP']
    await follow(phases)
    const exact = await follow(times(8, phases))
    expect(exact).toEqual(times(8, exact.slice(0, 3)))
    expect(new Set(exact).size).toBeGreaterThan(1)
  })

  it('gives the first suggestion back once they buy it, neither higher nor lower', async () => {
    const { a, next, follow } = await overPhases()
    const unfitted = await next('GPP')
    const first = unfitted.targetWeight!
    await own(a, { dumbbell: pair(25) })
    expect(await follow(times(6, ['GPP']))).toEqual(times(6, [25]))
    // Still the estimate: they have not lifted it yet
    expect(await next('GPP')).toMatchObject({
      loadSource: 'estimate',
      estimatedFrom: unfitted.estimatedFrom,
      ownedFit: { suggested: first },
    })
    await own(a, { dumbbell: pair(25, first, first + 5) })
    expect((await next('GPP')).targetWeight).toBe(first)
    await follow(['GPP'])
    // Lifted now, so it is theirs
    const row = await next('GPP')
    expect(row).toMatchObject({ targetWeight: first, loadSource: 'logged' })
    expect(row).not.toHaveProperty('estimatedFrom')
  })

  it('starts again from a miss, and lighter completed sets do not undo it', async () => {
    const { a, next, lift, follow } = await overPhases({ dumbbell: pair(10, 25, 40) })
    expect((await next('GPP')).targetWeight).toBe(40)
    await lift([
      [40, REACHED],
      [40, MISSED],
    ])
    // 5 lb under the miss, fitted
    expect(await next('GPP')).toMatchObject({ targetWeight: 25, ownedFit: { suggested: 35 } })
    expect(await follow(times(4, ['GPP']))).toEqual([25, 25, 25, 25])
    await own(a, { dumbbell: pair(10, 25, 35, 40) })
    expect((await next('GPP')).targetWeight).toBe(35)
  })

  it('follows what they lifted when it was not the weight shown', async () => {
    for (const [sets, carried] of [
      [[[30, REACHED]], 30],
      [[[60, REACHED]], 60],
      // Shown 40 of a plan of 70, tried heavier and missed: 5 lb under the miss
      [
        [
          [40, REACHED],
          [50, MISSED],
        ],
        45,
      ],
    ] as [Lifted, number][]) {
      const { a, next, lift } = await overPhases({ dumbbell: pair(25, 40) })
      expect((await next('GPP')).targetWeight).toBe(40)
      await lift(sets)
      await own(a, { dumbbell: { fixed: [], adjustable: { from: 5, to: 100, count: 2 } } })
      expect(await next('GPP')).toMatchObject({ targetWeight: carried, loadSource: 'logged' })
    }
  })

  it('reads a session from before the suggestion was saved by the weight lifted', async () => {
    const { a, next, lift } = await overPhases({ dumbbell: pair(25) })
    await next('GPP')
    const sessionId = await lift([[25, REACHED]])
    await a.t.run(async (ctx) => {
      const { scalingSnapshot, rows } = (await ctx.db.get(sessionId))!
      const saved = scalingSnapshot!.prescriptions!.map(({ unfitted: _unfitted, ...row }) => row)
      await ctx.db.patch(sessionId, {
        scalingSnapshot: { ...scalingSnapshot!, prescriptions: saved },
        rows: rows!.map(({ ownedFit: _ownedFit, ...row }) => row),
      })
    })
    expect(await next('GPP')).toMatchObject({
      targetWeight: 25,
      loadSource: 'logged',
      ownedFit: { suggested: 25 },
    })
  })

  it('keeps the plan for the weight shown, or a heavier one under three quarters of it', () => {
    const set = (weight: number | undefined, repsCompleted?: number, skipped = false) => ({
      weight,
      repsCompleted,
      completed: !skipped,
      skipped,
    })
    // Shown 25, planned 60: three quarters is 45
    const cases: [Parameters<typeof keepsPlan>[0], boolean][] = [
      [[set(25, 8), set(25, 10)], true],
      [[set(25), set(undefined, 8), set(25, 0, true)], true],
      // A lighter set on the way up
      [[set(15, 8), set(25, 8)], true],
      [[set(25, 8), set(25, 7)], false],
      [[set(25, 8), set(30, 8)], true],
      [[set(44.5, 8)], true],
      [[set(45, 8)], false],
      [[set(70, 8)], false],
      // Tried heavier and missed
      [[set(25, 8), set(30, 7)], false],
      [[set(20, 8)], false],
      [[], false],
    ]
    for (const [sets, kept] of cases)
      expect([sets, keepsPlan(sets, '8', 25, 60)]).toEqual([sets, kept])
    // Shown what was planned: anything heavier counts
    expect(keepsPlan([set(60, 8)], '8', 55, 55)).toBe(false)
  })
})

describe('rules 9 and 10: 180 lb bench max, one pair of 25s', () => {
  /** What the workout shows, and the plan behind it. */
  const seen = ({ targetWeight, ownedFit }: Row) => [
    targetWeight,
    (ownedFit as { suggested: number } | undefined)?.suggested,
  ]
  const with25s = () => overPhases({ dumbbell: pair(25) }, 180)

  it('stays 25 of 55 after five workouts, and is 65 in Sharpen', async () => {
    const { next, follow } = await with25s()
    expect(seen(await next('GPP'))).toEqual([25, 55])
    await follow(times(5, ['GPP']))
    expect(seen(await next('GPP'))).toEqual([25, 55])
    expect(seen(await next('SPP'))).toEqual([25, 55])
    expect(seen(await next('SSP'))).toEqual([25, 65])
    // Months of it, and more reps than asked
    await follow(times(20, ['GPP']))
    expect(seen(await next('GPP'))).toEqual([25, 55])
  })

  it('follows a new max, up and down, while the plan is still an estimate', async () => {
    const { a, next, follow } = await with25s()
    await follow(['GPP', 'GPP'])
    await setMax(a, 'bench_press', 230)
    const row = await next('GPP')
    expect(seen(row)).toEqual([25, 70])
    expect(row).toMatchObject({ loadSource: 'estimate', estimatedFrom: { oneRepMax: 230 } })
    await follow(['GPP'])
    await own(a, { dumbbell: pair(25, 50) })
    expect(seen(await next('GPP'))).toEqual([50, 70])
    await own(a, { dumbbell: pair(25) })
    await setMax(a, 'bench_press', 180)
    expect(seen(await next('GPP'))).toEqual([25, 55])
  })

  it('never falls under what they did lift when the max goes down', async () => {
    const { a, next, lift } = await with25s()
    await next('GPP')
    await lift([[35, REACHED]])
    expect(seen(await next('GPP'))).toEqual([25, 55])
    // A max of 95 estimates less than the 35 they completed
    await setMax(a, 'bench_press', 95)
    expect(await next('GPP')).toMatchObject({ loadSource: 'logged', ownedFit: { suggested: 35 } })
    // Put right before they train again, nothing is lost
    await setMax(a, 'bench_press', 180)
    expect(seen(await next('GPP'))).toEqual([25, 55])
  })

  it('leaves a weight they really lifted alone when the max changes', async () => {
    const { a, next, lift, follow } = await with25s()
    await next('GPP')
    await lift([[60, REACHED]])
    await follow(['GPP'])
    await setMax(a, 'bench_press', 300)
    const row = await next('GPP')
    expect(seen(row)).toEqual([25, 60])
    expect(row.loadSource).toBe('logged')
    // The gym has 60s
    await pick(a, { mode: 'gym', gear: [] })
    expect((await next('GPP')).targetWeight).toBe(60)
  })

  it('converts the saved plan when there is no max any more', async () => {
    const { a, next, follow } = await with25s()
    await follow(['GPP'])
    await a.t.run(async (ctx) => {
      for (const max of await ctx.db.query('user_maxes').collect()) await ctx.db.delete(max._id)
    })
    const row = await next('GPP')
    expect(seen(row)).toEqual([25, 55])
    expect(row).toMatchObject({ loadSource: 'estimate', estimatedFrom: { oneRepMax: 180 } })
  })

  it('has only what they lifted to go on when there never was a max', async () => {
    const { next, lift } = await overPhases({ dumbbell: pair(25) }, 0)
    expect((await next('GPP')).targetWeight).toBeUndefined()
    await lift([[25, REACHED]])
    expect(await next('GPP')).toMatchObject({ targetWeight: 25, loadSource: 'logged' })
  })

  it('keeps the plan after a borrowed 30, for when they buy 50s', async () => {
    const { a, next, lift } = await with25s()
    await next('GPP')
    await lift([[30, REACHED]])
    expect(seen(await next('GPP'))).toEqual([25, 55])
    await own(a, { dumbbell: pair(25, 50) })
    expect(seen(await next('GPP'))).toEqual([50, 55])
  })

  it('goes by what they lifted from three quarters of the plan up', async () => {
    for (const [weight, planned] of [
      [40, 55],
      [42.5, 42.5],
      [45, 45],
      [60, 60],
    ]) {
      const { next, lift } = await with25s()
      await next('GPP')
      await lift([[weight, REACHED]])
      expect([weight, ...seen(await next('GPP'))]).toEqual([weight, 25, planned])
    }
  })

  it('keeps the plan for someone with one 25, whose workout can show no weight', async () => {
    for (const lifted of [25, 30]) {
      const { a, next, lift } = await overPhases({ dumbbell: one(25) }, 180)
      const first = await next('GPP')
      expect(seen(first)).toEqual([undefined, 55])
      await lift([[lifted, REACHED]])
      expect(await next('GPP')).toEqual(first)
      await setMax(a, 'bench_press', 230)
      expect(seen(await next('GPP'))).toEqual([undefined, 70])
      await lift([[lifted, REACHED]])
      expect(seen(await next('GPP'))).toEqual([undefined, 70])
      await own(a, { dumbbell: { fixed: [...one(25).fixed, ...pair(50).fixed] } })
      const row = await next('GPP')
      expect(seen(row)).toEqual([50, 70])
      expect(row).toMatchObject({ loadSource: 'estimate', estimatedFrom: { oneRepMax: 230 } })
    }
  })

  it('goes by what they lifted near the plan, or missed, with no weight shown', async () => {
    for (const [sets, planned] of [
      [[[45, REACHED]], 45],
      [[[25, 7]], 20],
      [
        [
          [25, REACHED],
          [45, 7],
        ],
        40,
      ],
    ] as [Lifted, number][]) {
      const { next, lift } = await overPhases({ dumbbell: one(25) }, 180)
      await next('GPP')
      await lift(sets)
      expect(seen(await next('GPP'))).toEqual([undefined, planned])
    }
  })

  it('takes a miss above the weight shown as 5 lb under it, or what they completed', async () => {
    for (const [sets, planned] of [
      [
        [
          [25, REACHED],
          [45, 7],
        ],
        40,
      ],
      [[[45, 7]], 40],
      [
        [
          [25, REACHED],
          [30, 7],
        ],
        25,
      ],
      [
        [
          [25, REACHED],
          [40, REACHED],
          [42.5, 7],
        ],
        40,
      ],
      // Only the weight shown, and missed
      [[[25, 7]], 20],
      // The weight shown was missed too
      [
        [
          [15, REACHED],
          [25, 7],
          [45, 7],
        ],
        15,
      ],
    ] as [Lifted, number][]) {
      const { next, lift } = await with25s()
      await next('GPP')
      await lift(sets)
      expect([sets, (await next('GPP')).ownedFit]).toMatchObject([sets, { suggested: planned }])
    }
    // With nothing saved it is the heaviest they completed, as before
    const { next, lift } = await overPhases(undefined, 180)
    await next('GPP')
    await lift([
      [25, REACHED],
      [45, 7],
    ])
    expect((await next('GPP')).targetWeight).toBe(25)
  })

  it('never plans more than before after a failed heavier set', async () => {
    for (const [owned, max, before, sets, after] of [
      [
        [50],
        100,
        [undefined, 30],
        [
          [25, REACHED],
          [55, 7],
        ],
        [undefined, 30],
      ],
      [
        [25, 60],
        100,
        [25, 30],
        [
          [25, REACHED],
          [65, 7],
        ],
        [25, 30],
      ],
      [
        [25],
        180,
        [25, 55],
        [
          [25, REACHED],
          [100, 1],
        ],
        [25, 55],
      ],
      // Nothing completed at all
      [[25, 90], 180, [25, 55], [[100, 1]], [25, 55]],
    ] as [number[], number, unknown[], Lifted, unknown[]][]) {
      const { next, lift } = await overPhases({ dumbbell: pair(...owned) }, max)
      expect(seen(await next('GPP'))).toEqual(before)
      await lift(sets)
      expect([owned, seen(await next('GPP'))]).toEqual([owned, after])
    }
  })

  it('treats someone who owns the planned weight like someone with nothing saved', async () => {
    /** The plan and where it came from, after each of three workouts. */
    const plans = async (max: number, sets: Lifted, homeWeights?: HomeWeights) => {
      const { next, lift } = await overPhases(homeWeights, max)
      const seenPlans: [number | undefined, string | undefined][] = []
      for (const lifted of [sets, sets, sets]) {
        await next('GPP')
        await lift(lifted)
        const { targetWeight, ownedFit, loadSource } = await next('GPP')
        const planned = (ownedFit as { suggested: number } | undefined)?.suggested
        seenPlans.push([planned ?? targetWeight, loadSource])
      }
      return seenPlans
    }
    const range = { dumbbell: { fixed: [], adjustable: { from: 5, to: 100, count: 2 as const } } }
    // Maxes that plan 55 and 40
    for (const [max, plan] of [
      [180, 55],
      [135, 40],
    ]) {
      for (const [sets, next] of [
        [[[plan, REACHED]], plan],
        [[[plan, 7]], plan - 5],
        [
          [
            [plan, REACHED],
            [plan + 10, 7],
          ],
          plan,
        ],
      ] as [Lifted, number][]) {
        const nothingSaved = await plans(max, sets)
        expect(nothingSaved[0]).toEqual([next, 'logged'])
        expect([plan, sets, await plans(max, sets, range)]).toEqual([plan, sets, nothingSaved])
        // Owning just that pair: the plan is the same, also where a miss leaves
        // it under the only weight they have and none shows
        const [[planned]] = await plans(max, sets, { dumbbell: pair(plan) })
        expect([plan, sets, planned]).toEqual([plan, sets, next])
      }
    }
  })

  it('still counts a miss and a lighter weight', async () => {
    const missed = await with25s()
    await missed.next('GPP')
    await missed.lift([
      [25, REACHED],
      [25, REACHED],
      [25, 7],
    ])
    // 25 is too much over the new plan for 5 reps with some left
    expect(seen(await missed.next('GPP'))).toEqual([undefined, 20])
    const lighter = await with25s()
    await lighter.next('GPP')
    await lighter.lift([[20, REACHED]])
    expect(seen(await lighter.next('GPP'))).toEqual([undefined, 20])
  })
})
