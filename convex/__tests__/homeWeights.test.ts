/**
 * Weights a home athlete owns: the rule on its own, then saved and read through
 * the preview, Today, Start and the connector (docs/RELATED_LIFT_WEIGHTS.md).
 */
import { api, internal } from '../_generated/api'
import { weightKindsFor } from '../equipmentCatalog'
import { changeHomeWeights, fitToOwned, type HomeWeights } from '../homeWeights'
import { RELATED_LIFTS } from '../relatedLoads'
import type { EquipmentSetup } from '../../lib/trainingEquipment'
import { athlete, start, train, type Athlete } from '../../jest/athleteFixture'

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
    expect(benchPair(45, owned)).toEqual({ weight: 40, fit: { suggested: 45, gear: 'dumbbell' } })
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
      fit: { suggested: 45 },
    })
  })

  it('rule 3: looks at both kinds, and a tie goes to the dumbbell', () => {
    const heavier = { dumbbell: pair(25), kettlebell: one(35) }
    expect(goblet(45, heavier)).toEqual({ weight: 35, fit: { suggested: 45, gear: 'kettlebell' } })
    const tie = { dumbbell: pair(35), kettlebell: one(35) }
    expect(goblet(45, tie)?.fit.gear).toBe('dumbbell')
    // A kettlebell is no use to a dumbbell lift
    expect(benchPair(45, { dumbbell: pair(25), kettlebell: pair(45) })?.weight).toBe(25)
  })

  it('rule 4: is their heaviest when all are lighter, and says what was suggested', () => {
    expect(benchPair(45, { dumbbell: pair(10, 25) })).toEqual({
      weight: 25,
      fit: { suggested: 45, gear: 'dumbbell' },
    })
  })

  it('rule 5: is no weight when all are heavier, or there is one and the lift needs two', () => {
    expect(benchPair(30, { dumbbell: pair(50) })).toEqual({ fit: { suggested: 30 } })
    expect(benchPair(45, { dumbbell: one(25) })).toEqual({ fit: { suggested: 45 } })
    expect(goblet(30, { dumbbell: pair(50), kettlebell: one(35) })).toEqual({
      fit: { suggested: 30 },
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
    expect(benchPair(45, range(1))).toEqual({ fit: { suggested: 45 } })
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
const own = ({ me }: Athlete, homeWeights: HomeWeights) =>
  me.mutation(api.userPrograms.setHomeWeights, { homeWeights })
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
      ownedFit: { suggested: before.db_bench_press.targetWeight, gear: 'dumbbell' },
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

    // A started workout keeps the weight, whatever they buy next
    const sessionId = await start(a, 0)
    await own(a, { dumbbell: pair(5) })
    const session = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
    const isBench = (row: { exerciseId: string }) =>
      row.exerciseId === a.ids.exerciseIds.db_bench_press
    expect(session.rows!.find(isBench)?.targetWeight).toBe(50)
    expect(session.scalingSnapshot!.prescriptions!.find(isBench)?.suggested?.weight).toBe(50)
    const open = await a.me.query(api.gppWorkoutSessions.getById, { sessionId })
    expect(bySlug(open!.template!.exercises).db_bench_press.targetWeight).toBe(50)
  })

  it('goes back to effort when nothing they own can be used', async () => {
    const a = await atHome()
    const before = (await preview(a)).db_bench_press
    await own(a, { dumbbell: one(25) })
    const row = (await preview(a)).db_bench_press
    expect(row.ownedFit).toEqual({ suggested: before.targetWeight })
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
  })

  it('rule 6: starts from the last weight they lifted once that one is gone', async () => {
    const a = await atHome()
    await own(a, { dumbbell: pair(25, 40, 50) })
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
    await own(a, { dumbbell: pair(25) })
    expect(await preview(a)).toEqual(gym)
    expect((await preview(a, 0, both)).db_bench_press.targetWeight).toBe(25)
  })

  it('outlives an older app saving its equipment, a switch to the gym and a new intake', async () => {
    const a = await atHome()
    const owned = { dumbbell: pair(25), kettlebell: one(35) }
    expect(await own(a, owned)).toEqual(owned)
    // Installed apps save the whole of `equipmentSetup`, and know no `homeWeights`
    for (const setup of [homeWith('band'), { mode: 'gym' as const, gear: [] }, both]) {
      await pick(a, setup)
      expect((await program(a)).homeWeights).toEqual(owned)
    }
    expect((await preview(a)).db_bench_press.targetWeight).toBe(25)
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
