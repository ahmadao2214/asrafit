/**
 * What moves on when the weight can't: more reps, a raised plan, a harder
 * exercise, a slower way down, and the next weight up. Through finished
 * workouts, since that is where it is read back from. The rule in words:
 * docs/RELATED_LIFT_WEIGHTS.md.
 */
import { api, internal } from '../_generated/api'
import {
  harderPushUps,
  nextWeightUp,
  planToReach,
  provesPlan,
  rangedReps,
  repsAfterMiss,
  repsRange,
  repsShown,
  repsToOpen,
  slowTempo,
} from '../gearFit'
import type { HomeWeights } from '../homeWeights'
import type { Id } from '../_generated/dataModel'
import { missedInPlaceOf, type LoadBook } from '../suggestedLoads'
import { rowWeight } from '../../lib/rowWeight'
import { athlete, finish, start, type Athlete, type Log } from '../../jest/athleteFixture'

const pair = (...weights: number[]): HomeWeights => ({
  dumbbell: { fixed: weights.map((lb) => ({ lb, count: 2 as const })) },
})
const EIGHT = { reps: '8', rpe: { min: 7, max: 7 } }

describe('the numbers', () => {
  it('opens at last time’s reps, inside what the row asks for now', () => {
    expect(repsToOpen('8', { repsTo: 14 }, 11)).toBe(11)
    expect(repsToOpen('8', { repsTo: 14 }, 18)).toBe(14)
    expect(repsToOpen('8', { repsTo: 14 }, 6)).toBeUndefined()
    expect(repsToOpen('8', { repsFrom: 5 }, 7)).toBe(7)
    expect(repsToOpen('30s', { repsTo: 40 }, 35)).toBeUndefined()
  })

  it('lowers for 3 seconds, and leaves alone what is slow already or has no tempo', () => {
    expect(slowTempo('2.1.2')).toBe('3.1.2')
    expect(slowTempo('x.x.x')).toBe('3.x.x')
    expect(slowTempo('4.0.1')).toBeUndefined()
    expect(slowTempo(undefined)).toBeUndefined()
  })

  it('names the next 5 lb only when that one step is enough, and never over the plan', () => {
    expect(nextWeightUp(EIGHT, 35, 25)).toBe(30)
    expect(nextWeightUp(EIGHT, 60, 25)).toBeUndefined()
    expect(nextWeightUp(EIGHT, 25, 22.5)).toBe(25)
    expect(nextWeightUp(EIGHT, 25, 25)).toBeUndefined()
    // A 20 kg kettlebell is 44 lb, and 45 is the same one
    expect(nextWeightUp(EIGHT, 55, 44)).toBe(50)
  })

  it('asks a raised plan in full: part of a rep more is one rep more (regression)', () => {
    // 60 for 8 is 50 for 16.2, and 65 for 8 is 50 for 20.3
    expect(repsRange(EIGHT, { suggested: 60 }, 50)).toEqual({ repsTo: 16 })
    const raised = { suggested: 55, raisedTo: 60 }
    expect(repsRange(EIGHT, raised, 50)).toEqual({ repsTo: 17 })
    expect(provesPlan(EIGHT, raised, 50, 16)).toBe(false)
    expect(provesPlan(EIGHT, raised, 50, 17)).toBe(true)
    const further = { suggested: 60, raisedTo: 65 }
    expect(repsRange(EIGHT, further, 50)).toEqual({ repsTo: 20 })
    expect(provesPlan(EIGHT, further, 50, 20)).toBe(false)
  })

  it('goes up the push-ups one at a time', () => {
    expect(harderPushUps('push_up')).toEqual(['diamond_pushup', 'decline_push_up'])
    expect(harderPushUps('decline_push_up')).toEqual([])
  })
})

type Who = {
  age?: '14-17'
  years?: number
  level?: 'Novice'
  maxes: [number, number, number]
  gear?: string[]
}

async function athome({ age, years, level, maxes, gear = [] }: Who, homeWeights?: HomeWeights) {
  const a = await athlete(years)
  await a.t.run(async (ctx) => {
    const program = (await ctx.db.query('user_programs').first())!
    const equipmentSetup = { mode: 'home' as const, gear: ['dumbbell', 'bench', ...gear] }
    await ctx.db.patch(program._id, { equipmentSetup, ...(age && { ageGroup: age }) })
    if (age) await ctx.db.patch(program.intakeResponseId, { ageGroup: age })
    if (!level) return
    await ctx.db.patch(program._id, { skillLevel: level })
    for (const { _id } of await ctx.db.query('program_templates').collect())
      await ctx.db.patch(_id, { skillLevel: level })
  })
  for (const [i, slug] of ['back_squat', 'bench_press', 'trap_bar_deadlift'].entries())
    await setMax(a, slug, maxes[i])
  if (homeWeights) await own(a, homeWeights)
  return a
}
const setMax = (a: Athlete, exerciseSlug: string, oneRepMax: number) =>
  a.me.mutation(api.userMaxes.setMaxBySlug, { exerciseSlug, oneRepMax, source: 'user_input' })
const own = (a: Athlete, homeWeights: HomeWeights) =>
  a.me.mutation(api.userPrograms.setHomeWeights, { homeWeights })

const GYM = { mode: 'gym' as const, gear: [] }
const HOME = { mode: 'home' as const, gear: ['dumbbell', 'bench'] }
const goTo = (a: Athlete, equipmentSetup: typeof GYM | typeof HOME) =>
  a.me.mutation(api.userPrograms.setEquipmentSetup, { equipmentSetup })

const rows = async (a: Athlete) =>
  (await a.me.query(api.programTemplates.getWorkoutWithScaling, {
    templateId: a.ids.templates[0],
  }))!.exercises.slice(1)
type Shown = Awaited<ReturnType<typeof rows>>[number]
/** "db_bench_press 8–14 @ 35 of 40, opens 10, next 40". `of`: what they work up to. */
const words = (row: Shown) =>
  [
    `${row.exercise!.slug} ${rangedReps(row.scaledReps, row)}` +
      (row.targetWeight ? ` @ ${row.targetWeight}` : '') +
      (row.ownedFit ? ` of ${planToReach(row.ownedFit)}` : ''),
    row.repsLast && `opens ${row.repsLast}`,
    row.ladder?.slow && `tempo ${row.tempo}`,
    row.nextWeight && `next ${row.nextWeight}`,
  ]
    .filter(Boolean)
    .join(', ')
const row = async (a: Athlete, at: number) => words((await rows(a))[at])

/** Finishes the workout with these reps in every set of one row. The last set can differ, and one more can follow. */
async function did(
  a: Athlete,
  at: number,
  reps: number,
  lastSet = reps,
  extra: [weight: number, reps: number][] = []
) {
  const { exercise, scaledSets, targetWeight = 0 } = (await rows(a))[at]
  const sets = Array.from({ length: scaledSets }, (_, i): [number, number] => [
    targetWeight,
    i === scaledSets - 1 ? lastSet : reps,
  ])
  await finish(a, await start(a, 0), { [exercise!.slug]: [...sets, ...extra] })
}

const PRESS = 1
const SQUAT = 2
const HINGE = 3
const PRESSER: Who = { maxes: [275, 130, 335] }

describe('a weight that can’t grow', () => {
  it('opens where they were, and raises the plan once every set is at the top', async () => {
    const a = await athome(PRESSER, pair(5, 15, 25, 35))
    expect(await row(a, PRESS)).toBe('db_bench_press 8–14 @ 35 of 40')
    await did(a, PRESS, 11)
    expect(await row(a, PRESS)).toBe('db_bench_press 8–14 @ 35 of 40, opens 11')
    await did(a, PRESS, 14, 13)
    expect(await row(a, PRESS)).toBe('db_bench_press 8–14 @ 35 of 40, opens 14')
    await did(a, PRESS, 14)
    const raised = 'db_bench_press 8–20 @ 35 of 45, opens 14'
    expect(await row(a, PRESS)).toBe(`${raised}, next 40`)

    // A better bench press doesn't take it back, a worse one does
    await setMax(a, 'bench_press', 131)
    expect(await row(a, PRESS)).toBe(`${raised}, next 40`)
    await setMax(a, 'bench_press', 120)
    expect(await row(a, PRESS)).not.toContain('of 45')
  })

  it('goes back to the coach’s reps with the next weight they own', async () => {
    const a = await athome(PRESSER, pair(5, 15, 25, 35))
    await did(a, PRESS, 14)
    await own(a, pair(5, 15, 25, 35, 40))
    expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 40 of 40')
    await own(a, pair(5, 15, 25, 35, 40, 45))
    // 14 reps with 35 proved 40, not 45 yet: that would be 8 reps where about 5 are there
    expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 40 of 40')
    await did(a, PRESS, 8)
    expect(await row(a, PRESS)).toBe('db_bench_press 8–14 @ 40 of 45')
    await did(a, PRESS, 14)
    expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 45 of 45')
  })

  it('never gives ages 14 to 17 more than their reps prove (regression)', async () => {
    const a = await athome({ age: '14-17', maxes: [275, 215, 335] }, pair(50))
    expect(await row(a, PRESS)).toBe('db_bench_press 8–16 @ 50 of 60')
    await did(a, PRESS, 16)
    expect(await row(a, PRESS)).toBe('db_bench_press 8–20 @ 50 of 65, opens 16, next 55')
    await did(a, PRESS, 20)
    // 20 with 50 is worth 64
    await own(a, pair(50, 55, 60, 65))
    expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 60 of 60')
  })

  it('has reps to add at their heaviest weight once the plan is raised (regression)', async () => {
    const a = await athome({ maxes: [275, 145, 335] }, pair(40))
    expect(await row(a, PRESS)).toBe('db_bench_press 8–13 @ 40 of 45')
    await did(a, PRESS, 13)
    await own(a, pair(40, 45))
    const [press] = (await rows(a)).slice(PRESS)
    expect(words(press)).toBe('db_bench_press 8 @ 45 of 45')
    expect(rowWeight({ ...press, isBodyweight: false })).toMatchObject({ lb: 45, plan: undefined })
    await did(a, PRESS, 8)
    await did(a, PRESS, 13)
    expect(await row(a, PRESS)).toBe('db_bench_press 8–18 @ 45 of 55, opens 13, next 50')
  })

  it('names the plan on the screen to an assistant too, after a raise (regression)', async () => {
    const a = await athome(PRESSER, pair(5, 15, 25, 35))
    const told = async () => {
      const slot = { phase: 'GPP' as const, week: 1, day: 2 }
      const { main } = await a.t.query(internal.chatHands.readDay, { clerkId: 'clerk_load', slot })
      const { targetWeightLb, plannedWeightLb, repsRange: reps } = main[PRESS]
      return [targetWeightLb, plannedWeightLb, reps]
    }
    expect(await told()).toEqual([35, 40, { least: 8, most: 14 }])
    await did(a, PRESS, 14)
    expect(await told()).toEqual([35, 45, { least: 8, most: 20 }])
    await own(a, pair(5, 15, 25, 35, 40))
    expect(await told()).toEqual([40, null, null])
  })

  /** Bench max 140 plans 45, and 160 plans 50. */
  const BENCH = { 45: 140, 50: 160 }
  const heaviest45 = async (
    plan: keyof typeof BENCH,
    { teen = false, homeWeights = pair(35, 45) }: { teen?: boolean; homeWeights?: HomeWeights } = {}
  ) => {
    const a = await athome({ maxes: [275, 100, 335], ...(teen && { age: '14-17' }) }, homeWeights)
    await setMax(a, 'bench_press', teen ? { 45: 160, 50: 175 }[plan] : BENCH[plan])
    return a
  }

  it.each([false, true])(
    'keeps going at their heaviest weight, also where the plan is that weight, 14 to 17: %s',
    async (teen) => {
      const a = await heaviest45(45, { teen })
      expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 45 of 45')
      await did(a, PRESS, 8)
      expect(await row(a, PRESS)).toBe('db_bench_press 8–13 @ 45 of 50')
      const [press] = (await rows(a)).slice(PRESS)
      expect(press.ownedFit).toMatchObject({ suggested: 45, raisedTo: 50 })
      // The weight still fits, so nothing says they need a heavier one
      expect(rowWeight({ ...press, isBodyweight: false })?.plan).toBeUndefined()
      await did(a, PRESS, 13)
      expect(await row(a, PRESS)).toBe('db_bench_press 8–18 @ 45 of 55, opens 13, next 50')
    }
  )

  it.each([false, true])(
    'opens a range at once where the plan is just over their heaviest, 14 to 17: %s',
    async (teen) => {
      const a = await heaviest45(50, { teen })
      expect(await row(a, PRESS)).toBe('db_bench_press 8–12 @ 45 of 50')
      const [press] = (await rows(a)).slice(PRESS)
      expect(rowWeight({ ...press, isBodyweight: false })?.plan).toBeUndefined()
      await did(a, PRESS, 12)
      expect(await row(a, PRESS)).toBe('db_bench_press 8–18 @ 45 of 55, opens 12, next 50')
    }
  )

  it('takes every planned set, all its reps and the full weight to start', async () => {
    const start45: [string, (a: Athlete) => Promise<void>][] = [
      ['a short set', (a) => did(a, PRESS, 8, 7)],
      [
        'a lighter set',
        (a) =>
          log(a, [
            [45, 8],
            [35, 8],
          ]),
      ],
      ['a set left out', (a) => log(a, [[45, 8]])],
      [
        'a heavier set they failed',
        async (a) => {
          const { scaledSets } = (await rows(a))[PRESS]
          const first = Array.from({ length: scaledSets - 1 }, (): [number, number] => [45, 8])
          await log(a, [...first, [50, 3]])
        },
      ],
    ]
    const log = async (a: Athlete, sets: [number, number][]) =>
      finish(a, await start(a, 0), { db_bench_press: sets })
    for (const [why, workout] of start45) {
      const a = await heaviest45(45)
      expect((await rows(a))[PRESS].scaledSets).toBeGreaterThanOrEqual(2)
      await workout(a)
      expect([why, (await rows(a))[PRESS].ownedFit!.raisedTo]).toEqual([why, undefined])
    }
  })

  const dial = (to: number): HomeWeights => ({
    dumbbell: { fixed: [], adjustable: { from: 5, to, count: 2 } },
  })
  // One 50 is no use to a lift with one in each hand, and 80 is nowhere near
  const far: HomeWeights = {
    dumbbell: { fixed: [...pair(45, 80).dumbbell!.fixed, { lb: 50, count: 1 }] },
  }
  it.each([
    ['the next pair up', pair(45, 50), '8 @ 50 of 50'],
    ['a dial that ends just over it', dial(47.5), '8–10 @ 47.5 of 50'],
    ['nothing near', far, '8–18 @ 45 of 55, opens 13, next 50'],
  ])('asks for more reps, then a heavier weight if they own one: %s', async (_, owned, then) => {
    for (const teen of [false, true]) {
      const a = await heaviest45(45, { teen, homeWeights: owned })
      expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 45 of 45')
      await did(a, PRESS, 8)
      expect(await row(a, PRESS)).toBe('db_bench_press 8–13 @ 45 of 50')
      await did(a, PRESS, 13)
      expect(await row(a, PRESS)).toBe(`db_bench_press ${then}`)
    }
  })

  it('counts a 20 kg pair (44 lb) as the 45 planned, with no whole rep to add (regression)', async () => {
    const a = await heaviest45(45, { homeWeights: pair(44) })
    expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 44 of 45')
    await did(a, PRESS, 8)
    expect(await row(a, PRESS)).toBe('db_bench_press 8–14 @ 44 of 50')
  })

  it('leaves it at the coach’s reps at the gym and with no weights', async () => {
    const eight = 'db_bench_press 8 @ 45'
    for (const place of ['gym', 'none'] as const) {
      const a = await heaviest45(45)
      await did(a, PRESS, 8)
      if (place === 'gym') await goTo(a, GYM)
      else await own(a, pair())
      expect(await row(a, PRESS)).toBe(eight)
      await did(a, PRESS, 8)
      expect(await row(a, PRESS)).toBe(eight)
    }
  })

  it('keeps the low reps of Sharpen with a weight that fits', async () => {
    const sharpen = (a: Athlete) =>
      a.t.run(async (ctx) => {
        for (const { _id } of await ctx.db.query('program_templates').collect())
          await ctx.db.patch(_id, { phase: 'SSP' })
        const { _id, phaseStartDate: at } = (await ctx.db.query('user_programs').first())!
        await ctx.db.patch(_id, { currentPhase: 'SSP', sppUnlockedAt: at, sspUnlockedAt: at })
      })
    // For 6 reps at RPE 9 these plan 45 and 50
    for (const [max, plan] of [
      [130, 45],
      [145, 50],
    ]) {
      const a = await heaviest45(45)
      await setMax(a, 'bench_press', max)
      await sharpen(a)
      for (let i = 0; i < 2; i++) {
        expect(await row(a, PRESS)).toBe(`db_bench_press 6 @ 45 of ${plan}`)
        await did(a, PRESS, 6)
      }
    }
    // Also once their reps raised the plan before Sharpen
    const a = await heaviest45(45)
    for (const reps of [8, 9]) await did(a, PRESS, reps)
    expect(await row(a, PRESS)).toBe('db_bench_press 8–13 @ 45 of 50, opens 9')
    await sharpen(a)
    const [press] = (await rows(a)).slice(PRESS)
    expect(words(press)).toMatch(/^db_bench_press 6 @ 45 of /)
    expect(rowWeight({ ...press, isBodyweight: false })?.plan).toBeUndefined()
  })

  it('goes to the harder exercise at 20, and doesn’t come back', async () => {
    const a = await athome({ maxes: [225, 120, 265], gear: ['box'] }, pair(25))
    expect(await row(a, SQUAT)).toBe('bulgarian_split_squat 8–16 @ 25 of 30')
    await did(a, SQUAT, 16)
    expect(await row(a, SQUAT)).toBe('bulgarian_split_squat 8–20 @ 25 of 35, opens 16, next 30')
    await did(a, SQUAT, 20)
    expect(await row(a, SQUAT)).toBe('deficit_reverse_lunge 8 @ 25 of 25')
    await did(a, SQUAT, 8)
    await did(a, SQUAT, 8)
    // Their heaviest, so it goes on from here
    expect(await row(a, SQUAT)).toBe('deficit_reverse_lunge 8–17 @ 25 of 30')
    // The original is still one Swap away
    expect((await rows(a))[SQUAT].equipmentChange).toMatchObject({ sourceSlug: 'goblet_squat' })
  })

  it('goes slower where nothing harder is left, from the coach’s reps, and then stays', async () => {
    const a = await athome({ maxes: [275, 180, 335] }, pair(25))
    expect(await row(a, HINGE)).toBe('single_leg_rdl 8–20 @ 25 of 35')
    await did(a, HINGE, 20)
    const slow = 'single_leg_rdl 8–20 @ 25 of 35'
    expect(await row(a, HINGE)).toBe(`${slow}, tempo 3.1.1, next 30`)
    await did(a, HINGE, 9)
    expect(await row(a, HINGE)).toBe(`${slow}, opens 9, tempo 3.1.1`)
    await did(a, HINGE, 20)
    expect(await row(a, HINGE)).toBe(`${slow}, opens 20, tempo 3.1.1, next 30`)
    // The next one up starts at the normal speed again
    await own(a, pair(25, 30))
    expect(await row(a, HINGE)).toBe('single_leg_rdl 8–15 @ 30 of 35')
  })

  it('goes up the push-ups for a press with nothing near heavy enough', async () => {
    const one = { dumbbell: { fixed: [{ lb: 25, count: 1 as const }] } }
    const a = await athome({ maxes: [275, 180, 335] }, one)
    expect(await row(a, PRESS)).toBe('push_up 8–20')
    await did(a, PRESS, 15)
    expect(await row(a, PRESS)).toBe('push_up 8–20, opens 15')
    await did(a, PRESS, 20)
    expect(await row(a, PRESS)).toBe('diamond_pushup 8–20')
  })

  it('never names or gives ages 14 to 17 more than the plan before any raise', async () => {
    const maxes: Who['maxes'] = [185, 135, 225]
    const a = await athome({ age: '14-17', years: 0.5, maxes }, pair(15))
    /** Each exercise's weight for them at the gym, before they did anything. */
    const plan = new Map<string, number>()
    const over: string[] = []
    const check = async () => {
      for (const one of await rows(a)) {
        const { exercise, ownedFit, targetWeight = 0, nextWeight = 0 } = one
        const { slug } = exercise!
        if (!plan.has(slug)) plan.set(slug, ownedFit?.suggested ?? targetWeight)
        if (Math.max(targetWeight, nextWeight) > plan.get(slug)!) over.push(words(one))
      }
    }
    for (let i = 0; i < 4; i++) {
      for (const place of [GYM, HOME]) {
        await goTo(a, place)
        await check()
      }
      await did(a, HINGE, 20)
    }
    expect(over).toEqual([])
    expect(await row(a, HINGE)).toMatch(/^kickstand_rdl .* @ 15 of 20, .*next 20$/)
  })

  it.each([undefined, '14-17' as const])(
    'gives the plan before a raise at the gym and once the weights are gone, ages %s (regression)',
    async (age) => {
      const a = await athome({ ...PRESSER, ...(age && { age, maxes: [275, 150, 335] }) })
      expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 40')
      await own(a, pair(5, 15, 25, 35))
      await did(a, PRESS, 14)
      expect(await row(a, PRESS)).toMatch(/ @ 35 of 45/)
      await own(a, pair())
      expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 40')
      await goTo(a, GYM)
      // And it stays there, workout after workout
      for (let i = 0; i < 3; i++) {
        expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 40')
        await did(a, PRESS, 8)
      }
    }
  )

  it.each([undefined, '14-17' as const])(
    'proves nothing by a heavier set they failed, ages %s (regression)',
    async (age) => {
      const maxes: Who['maxes'] = [275, age ? 145 : 130, 335]
      for (const failed of [
        [100, 0],
        [50, 5],
      ] as [number, number][]) {
        const a = await athome({ maxes, age }, pair(5, 15, 25, 35))
        await did(a, PRESS, 14)
        await did(a, PRESS, 8, 8, [failed])
        await own(a, pair(5, 15, 25, 35, 40, 45))
        expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 40 of 40')
      }
    }
  )

  it('keeps a first plan on push-ups for beginners, and slows them down (regression)', async () => {
    const maxes: Who['maxes'] = [95, 65, 115]
    const a = await athome({ age: '14-17', years: 0.5, level: 'Novice', maxes }, pair(25))
    expect(await row(a, 0)).toBe('push_up 8–20')
    for (const opens of ['', 'opens 20, ']) {
      await did(a, 0, 20)
      expect(await row(a, 0)).toBe(`push_up 8–20, ${opens}tempo 3.1.1`)
    }
  })

  it('leaves an exercise they went back to where it is', async () => {
    const a = await athome({ maxes: [275, 180, 335] }, pair(25))
    await a.t.run(async (ctx) => {
      const { _id, homeWeights } = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(_id, { homeWeights: { ...homeWeights, keep: ['goblet_squat'] } })
    })
    await did(a, SQUAT, 20)
    expect(await row(a, SQUAT)).toBe('goblet_squat 13–20 @ 25 of 55, tempo 3.1.1')
  })

  it('only opens at last time’s reps for someone with no weights saved (regression)', async () => {
    const a = await athome({ maxes: [275, 180, 335] })
    await goTo(a, { mode: 'home', gear: [] })
    const before = await rows(a)
    const ranged = before.flatMap((one, at) => (one.repsTo === 20 ? [at] : []))
    expect(ranged.length).toBeGreaterThan(2)
    for (const at of ranged.slice(0, 3)) {
      await did(a, at, 20)
      expect(await row(a, at)).toBe(`${words(before[at])}, opens 20`)
    }
  })
})

describe('a missed set', () => {
  const ADULT: Who = { maxes: [275, 140, 335] }
  const TEEN: Who = { age: '14-17', maxes: [275, 160, 335] }

  it('asks for the reps they did, down to 5, or one fewer in a short set', () => {
    expect(repsAfterMiss(EIGHT, EIGHT, 7)).toEqual({ repsFrom: 5, repsTo: 7 })
    expect(rangedReps('8', repsAfterMiss(EIGHT, EIGHT, 5)!)).toBe('5')
    expect(repsAfterMiss(EIGHT, EIGHT, 4)).toBeNull()
    const five = { ...EIGHT, reps: '5' }
    expect(rangedReps('5', repsAfterMiss(five, five, 4)!)).toBe('4')
    expect(repsAfterMiss(five, five, 3)).toBeNull()
    const steps = { ...EIGHT, reps: '20 steps' }
    expect(repsAfterMiss(steps, steps, 19)).toEqual({ repsFrom: 10, repsTo: 18 })
    // For another dose: never over the coach's, and fewer where more stay in reserve
    expect(repsAfterMiss(five, EIGHT, 7)).toEqual({})
    const easy = { reps: '12', rpe: { min: 6, max: 6 } }
    expect(repsAfterMiss(easy, EIGHT, 7)).toEqual({ repsFrom: 5, repsTo: 6 })
    expect(repsAfterMiss({ reps: '30s' }, EIGHT, 7)).toBeNull()
  })

  it.each([
    ['adults', ADULT],
    ['14 to 17', TEEN],
  ])(
    'keeps the press and its weight, for the reps they did, then goes back up (regression): %s',
    async (_, who) => {
      for (const homeWeights of [pair(45), pair(20, 45)]) {
        const a = await athome(who, homeWeights)
        await did(a, PRESS, 8, 7)
        expect(await row(a, PRESS)).toBe('db_bench_press 5–7 @ 45 of 40, opens 7')
        await did(a, PRESS, 7, 6)
        expect(await row(a, PRESS)).toMatch(/^db_bench_press 5–6 @ 45 of 40/)
        // A rep more at a time, up to the coach's
        await did(a, PRESS, 6)
        expect(await row(a, PRESS)).toBe('db_bench_press 5–7 @ 45 of 40, opens 6')
        await did(a, PRESS, 7)
        expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 45 of 45')
        await did(a, PRESS, 8)
        expect(await row(a, PRESS)).toBe('db_bench_press 8–13 @ 45 of 50')
      }
    }
  )

  it('changes the exercise when most sets are under 5, and takes a lighter weight that will do', async () => {
    const heavy = await athome(ADULT, pair(45))
    await did(heavy, PRESS, 4)
    expect(await row(heavy, PRESS)).not.toContain('db_bench_press')
    const lighter = await athome(ADULT, pair(40, 45))
    await did(lighter, PRESS, 8, 7)
    expect(await row(lighter, PRESS)).toBe('db_bench_press 8 @ 40 of 40')
    const bought = await athome(ADULT, pair(45))
    await did(bought, PRESS, 8, 7)
    await own(bought, pair(40, 45))
    expect(await row(bought, PRESS)).toBe('db_bench_press 8 @ 40 of 40')
  })

  it('takes one bad set for 5 reps', async () => {
    expect(repsShown('8', [8, 8, 4])).toBe(5)
    expect(repsShown('8', [8, 4, 4])).toBe(4)
    expect(repsShown('20 steps', [20, 6])).toBe(10)
    const a = await athome(TEEN, pair(45))
    await did(a, PRESS, 8, 2)
    expect(await row(a, PRESS)).toBe('db_bench_press 5 @ 45 of 40, opens 5')
    await did(a, PRESS, 5)
    expect(await row(a, PRESS)).toBe('db_bench_press 5–6 @ 45 of 40')
  })

  it('stays on a harder exercise the ladder brought them to (regression)', async () => {
    for (const age of ['14-17', undefined] as const) {
      const a = await athome({ age, maxes: [225, 145, 275] }, pair(25, 45))
      const RDL = 3
      const slug = async () => (await rows(a))[RDL].exercise!.slug
      const top = async () => {
        const { repsTo, scaledReps } = (await rows(a))[RDL]
        return repsTo ?? parseInt(scaledReps)
      }
      const first = await slug()
      for (let i = 0; i < 9 && (await slug()) === first; i++) await did(a, RDL, await top())
      const harder = await slug()
      expect(harder).not.toBe(first)
      const reps = parseInt((await rows(a))[RDL].scaledReps)
      await did(a, RDL, reps, reps - 1)
      expect(await slug()).toBe(harder)
      // Also once it is back at the coach's reps
      await did(a, RDL, await top())
      expect([await slug(), await top()]).toEqual([harder, reps])
    }
  })

  it('stays on a slow press after a missed set (regression)', async () => {
    const a = await athome({ age: '14-17', maxes: [225, 165, 275] }, pair(25, 35))
    const press = async () => (await rows(a))[PRESS]
    for (let i = 0; i < 9 && !(await press()).ladder?.slow; i++)
      await did(a, PRESS, (await press()).repsTo ?? 8)
    expect(await row(a, PRESS)).toMatch(/^db_bench_press 8–20 @ 35 of \d+, tempo 3/)
    // Fewer than all of it is no miss, and stays slow
    await did(a, PRESS, 12)
    expect(await row(a, PRESS)).toMatch(/^db_bench_press 8–20 @ 35 of \d+, opens 12, tempo 3/)
    await did(a, PRESS, 12, 7)
    expect(await row(a, PRESS)).toBe('db_bench_press 5–7 @ 35 of 30, opens 7')
  })

  it('leaves a harder exercise in its row when another row could use it (regression)', async () => {
    const LUNGE = 6
    const a = await athome({ maxes: [225, 145, 275], gear: ['box'] }, pair(20, 45))
    /** Every set of both rows, but for the lunge's last one. */
    const both = async (lastLunge?: number) => {
      const now = await rows(a)
      const sets = (at: number, last?: number): [number, number][] => {
        const { targetWeight = 0, repsTo, scaledReps, scaledSets } = now[at]
        const reps = repsTo ?? parseInt(scaledReps)
        const first = Array.from({ length: scaledSets - 1 }, (): [number, number] => [
          targetWeight,
          reps,
        ])
        return [...first, [targetWeight, last ?? reps]]
      }
      await finish(a, await start(a, 0), {
        [now[SQUAT].exercise!.slug]: sets(SQUAT),
        [now[LUNGE].exercise!.slug]: sets(LUNGE, lastLunge),
      })
    }
    await both()
    await both()
    expect(await row(a, LUNGE)).toMatch(/^deficit_reverse_lunge 8–20 @ 20/)
    await both(7)
    // The squat is at 20 reps too, and its next exercise is this lunge
    expect(await row(a, LUNGE)).toBe('deficit_reverse_lunge 5–7 @ 20 of 15, opens 7')
    expect(await row(a, SQUAT)).toMatch(/^goblet_squat/)
  })

  it('moves on from a slow exercise only after every set of it', async () => {
    const a = await athome({ maxes: [225, 145, 275] }, pair(25))
    const squat = async () => (await rows(a))[SQUAT]
    const top = async () => (await squat()).repsTo ?? parseInt((await squat()).scaledReps)
    for (let i = 0; i < 9 && !(await squat()).ladder?.slow; i++) await did(a, SQUAT, await top())
    expect(await row(a, SQUAT)).toMatch(/^bulgarian_split_squat 8–20 @ 25/)
    await did(a, SQUAT, 12)
    // Now there is something harder
    await goTo(a, { ...HOME, gear: [...HOME.gear, 'box'] })
    expect(await row(a, SQUAT)).toMatch(/^bulgarian_split_squat 8–20 @ 25/)
    await did(a, SQUAT, 20)
    expect(await row(a, SQUAT)).toMatch(/^deficit_reverse_lunge/)
  })

  it('makes one step over the plan the plan, for the coach’s reps, after every set at them', async () => {
    const a = await athome({ maxes: [275, 205, 335] }, pair(70))
    expect(await row(a, PRESS)).toBe('db_bench_press 5–8 @ 70 of 65')
    await did(a, PRESS, 8)
    expect(await row(a, PRESS)).toBe('db_bench_press 8 @ 70 of 70')
  })

  it('keeps the lightest pair, though nothing is 5 lb under it', async () => {
    const a = await athome({ maxes: [225, 20, 275] }, pair(5))
    await did(a, PRESS, 8, 7)
    expect(await row(a, PRESS)).toMatch(/^db_bench_press 5–7 @ 5 /)
  })
})

describe.each([
  ['adults', { maxes: [275, 140, 335] }],
  ['14 to 17', { age: '14-17', maxes: [275, 160, 335] }],
] as [string, Who][])('what doesn’t count as a miss or a full workout: %s', (_, who) => {
  type Sets = Log[string]

  /** The press with the coach's sets done like the first ones here, all but its last, then what they added. */
  const press = async (
    a: Athlete,
    reps: number,
    last: Sets[number],
    added: Sets,
    byEdit = false
  ) => {
    const sessionId = await start(a, 0)
    const { scaledSets, targetWeight = 0 } = (await rows(a))[PRESS]
    const first = Array.from({ length: scaledSets - 1 }, (): Sets[number] => [targetWeight, reps])
    const sets = [...first, last, ...added]
    // The edit screen, and a longer clock, change the row's own number of sets
    if (byEdit)
      await a.t.run(async (ctx) => {
        const { rows = [] } = (await ctx.db.get(sessionId))!
        const { db_bench_press: id } = a.ids.exerciseIds
        await ctx.db.patch(sessionId, {
          rows: rows.map((one) =>
            one.exerciseId === id ? { ...one, sets: sets.length, plannedSets: scaledSets } : one
          ),
        })
      })
    await finish(a, sessionId, { db_bench_press: sets })
    return row(a, PRESS)
  }

  it('is the same with and without the sets they added (regression)', async () => {
    const cases: [reps: number, last: Sets[number], next: string, added: Sets][] = [
      [8, [45, 8], '8–13 @ 45 of 50', [[45, 5], [50, 8], [25, 8], null]],
      [
        8,
        [45, 7],
        '5–7 @ 45 of 40, opens 7',
        [
          [45, 8],
          [50, 8],
          [25, 8],
        ],
      ],
      // One more doesn't stand in for one they skipped
      [8, null, '8 @ 45 of 45', [[45, 8]]],
    ]
    const wrong: unknown[] = []
    for (const [reps, last, next, added] of cases)
      for (const [i, one] of [undefined, ...added].entries())
        for (const byEdit of i === 1 ? [false, true] : [false]) {
          const a = await athome(who, pair(45))
          const now = await press(a, reps, last, one === undefined ? [] : [one], byEdit)
          if (now !== `db_bench_press ${next}`)
            wrong.push([reps, last, one, byEdit, now].join(' | '))
        }
    expect(wrong).toEqual([])
    // On the way back up
    const a = await athome(who, pair(45))
    await press(a, 8, [45, 6], [])
    expect(await press(a, 6, [45, 6], [[45, 4]])).toBe('db_bench_press 5–7 @ 45 of 40, opens 6')
  })

  it('stays slow after a short set they added (regression)', async () => {
    const a = await athome(who, pair(25))
    const press = async () => (await rows(a))[PRESS]
    for (let i = 0; i < 9 && !(await press()).ladder?.slow; i++)
      await did(a, PRESS, (await press()).repsTo ?? parseInt((await press()).scaledReps))
    const slow = await row(a, PRESS)
    expect(slow).toMatch(/8–20.*tempo/)
    const { targetWeight = 0 } = await press()
    await did(a, PRESS, 20, 20, [[targetWeight, 7]])
    expect(await row(a, PRESS)).toBe(slow.replace(/, tempo/, ', opens 20, tempo'))
  })

  it('goes on at home from the last workout there, whatever the gym was (regression)', async () => {
    const at = { home: HOME, gym: GYM }
    /** One line for each workout: what it asked for, then the reps they did. */
    const turns: [keyof typeof at, string, ...number[]][] = [
      ['home', '8 @ 45 of 45', 8, 7],
      ['gym', '8 @ 40', 8],
      ['home', '5–7 @ 45 of 40, opens 7', 7],
      ['gym', '8 @ 40', 8],
      ['home', '8 @ 45 of 45', 8],
      ['gym', '8 @ 45', 8],
      ['home', '8–13 @ 45 of 50', 8],
      // A missed set with that weight counts wherever it was
      ['gym', '8 @ 45', 8, 6],
      ['home', '5–6 @ 45 of 40, opens 6', 6],
    ]
    const a = await athome(who, pair(45))
    for (const [place, asked, ...reps] of turns) {
      await goTo(a, at[place])
      expect([place, await row(a, PRESS)]).toEqual([place, `db_bench_press ${asked}`])
      await did(a, PRESS, reps[0], reps[1])
    }
  })

  it('raises the plan at home again and again with the gym in between (regression)', async () => {
    const a = await athome(who, pair(45))
    for (const [atHome, top, atGym] of [
      ['8 @ 45 of 45', 8, 45],
      ['8–13 @ 45 of 50', 13, 50],
      ['8–18 @ 45 of 55, opens 13, next 50', 18, 55],
      ['8–20 @ 45 of 60, opens 18, next 50', 20, 55],
    ] as const) {
      expect(await row(a, PRESS)).toBe(`db_bench_press ${atHome}`)
      await did(a, PRESS, top)
      await goTo(a, GYM)
      expect(await row(a, PRESS)).toBe(`db_bench_press 8 @ ${atGym}`)
      await did(a, PRESS, 8)
      await goTo(a, HOME)
    }
  })

  it('lets a gym workout show more, and that the weight is too heavy', async () => {
    const after = async (home: [number, number?], ...gym: [number, number][]) => {
      const a = await athome(who, pair(45))
      await did(a, PRESS, ...home)
      await goTo(a, GYM)
      await finish(a, await start(a, 0), { db_bench_press: gym })
      await goTo(a, HOME)
      return row(a, PRESS)
    }
    const missed = 'db_bench_press 5–7 @ 45 of 40, opens 7'
    expect(await after([8, 7], [45, 8], [45, 8])).toMatch(/^db_bench_press 8 @ 45 of 45/)
    // One missed set with 40 says nothing about 45. Most of them do
    expect(await after([8, 7], [40, 8], [40, 7])).toBe(missed)
    expect(await after([8, 7], [40, 3], [40, 3])).not.toContain('db_bench_press')
  })
})

it('keeps a harder exercise’s place in its row, also when the gym had it since (regression)', () => {
  const id = 'lunge' as Id<'exercises'>
  const sourceId = 'squat' as Id<'exercises'>
  const dose = EIGHT
  const missed = { weight: 20, dose, reps: 7, sourceId }
  const atHome = new Map([[`${id}:2`, { weight: 15, dose, missed }]])
  const logged = new Map([[`${id}:2`, { weight: 20, dose }]])
  const book: LoadBook = { logged, atHome, core: new Map(), rungs: new Map() }
  expect(missedInPlaceOf(book, id)).toBe(sourceId)
})

it('still recommends an exercise in Swap that they missed a set of (regression)', async () => {
  const a = await athome({ maxes: [275, 140, 335] }, pair(45))
  const isRecommended = async () => {
    const read = await a.me.query(api.workoutDrafts.forWorkout, {
      templateId: a.ids.templates[0],
      slot: { phase: 'GPP', week: 1, day: 1 },
    })
    return read!.places[0].plan.choices.find(({ slug }) => slug === 'db_bench_press')!.recommended
  }
  await did(a, PRESS, 8, 7)
  expect(await row(a, PRESS)).toContain('5–7 @ 45')
  expect(await isRecommended()).toBe(true)
})
