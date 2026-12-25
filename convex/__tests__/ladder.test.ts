/**
 * What moves on when the weight can't: more reps, a raised plan, a harder
 * exercise, a slower way down, and the next weight up. Through finished
 * workouts, since that is where it is read back from. The rule in words:
 * docs/RELATED_LIFT_WEIGHTS.md.
 */
import { api } from '../_generated/api'
import { harderPushUps, nextWeightUp, rangedReps, repsToOpen, slowTempo } from '../gearFit'
import type { HomeWeights } from '../homeWeights'
import { athlete, finish, start, type Athlete } from '../../jest/athleteFixture'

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
  })

  it('goes up the push-ups one at a time', () => {
    expect(harderPushUps('push_up')).toEqual(['diamond_pushup', 'decline_push_up'])
    expect(harderPushUps('decline_push_up')).toEqual([])
  })
})

type Who = { age?: '14-17'; years?: number; maxes: [number, number, number]; gear?: string[] }

async function athome({ age, years, maxes, gear = [] }: Who, homeWeights?: HomeWeights) {
  const a = await athlete(years)
  await a.t.run(async (ctx) => {
    const program = (await ctx.db.query('user_programs').first())!
    const equipmentSetup = { mode: 'home' as const, gear: ['dumbbell', 'bench', ...gear] }
    await ctx.db.patch(program._id, { equipmentSetup, ...(age && { ageGroup: age }) })
    if (age) await ctx.db.patch(program.intakeResponseId, { ageGroup: age })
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

const rows = async (a: Athlete) =>
  (await a.me.query(api.programTemplates.getWorkoutWithScaling, {
    templateId: a.ids.templates[0],
  }))!.exercises.slice(1)
type Shown = Awaited<ReturnType<typeof rows>>[number]
/** "db_bench_press 8–14 @ 35 of 40, opens 10, next 40". */
const words = (row: Shown) =>
  [
    `${row.exercise!.slug} ${rangedReps(row.scaledReps, row)}` +
      (row.targetWeight ? ` @ ${row.targetWeight}` : '') +
      (row.ownedFit ? ` of ${row.ownedFit.suggested}` : ''),
    row.repsLast && `opens ${row.repsLast}`,
    row.ladder?.slow && `tempo ${row.tempo}`,
    row.nextWeight && `next ${row.nextWeight}`,
  ]
    .filter(Boolean)
    .join(', ')
const row = async (a: Athlete, at: number) => words((await rows(a))[at])

/** Finishes the workout with these reps in every set of one row. The last set can differ. */
async function did(a: Athlete, at: number, reps: number, lastSet = reps) {
  const { exercise, scaledSets, targetWeight = 0 } = (await rows(a))[at]
  const sets = Array.from({ length: scaledSets }, (_, i): [number, number] => [
    targetWeight,
    i === scaledSets - 1 ? lastSet : reps,
  ])
  await finish(a, await start(a, 0), { [exercise!.slug]: sets })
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

  it('drops the reps once they own the next one', async () => {
    const a = await athome(PRESSER, pair(5, 15, 25, 35))
    await did(a, PRESS, 14)
    await own(a, pair(5, 15, 25, 35, 40))
    expect(await row(a, PRESS)).toBe('db_bench_press 8–13 @ 40 of 45')
    await own(a, pair(5, 15, 25, 35, 40, 45))
    // 14 reps with 35 proved 40, not 45 yet: that would be 8 reps where about 5 are there
    expect(await row(a, PRESS)).toBe('db_bench_press 8–13 @ 40 of 45')
    await did(a, PRESS, 13)
    expect(await row(a, PRESS)).toMatch(/ @ 45 of 50$/)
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
    expect(await row(a, SQUAT)).toBe('deficit_reverse_lunge 8 @ 25 of 25')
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

  it('never names or gives ages 14 to 17 more than the plan', async () => {
    const a = await athome({ age: '14-17', years: 0.5, maxes: [185, 135, 225] }, pair(15))
    for (let i = 0; i < 4; i++) {
      const over = (await rows(a)).filter(
        ({ nextWeight, targetWeight = 0, ownedFit }) =>
          Math.max(targetWeight, nextWeight ?? 0) > (ownedFit?.suggested ?? Infinity)
      )
      expect(over.map(words)).toEqual([])
      await did(a, HINGE, 20)
    }
    expect(await row(a, HINGE)).toMatch(/^kickstand_rdl .* @ 15 of 20, .*next 20$/)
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

  it('does nothing for someone with no weights saved', async () => {
    const a = await athome({ maxes: [275, 180, 335] })
    const before = await rows(a)
    await did(a, PRESS, before[PRESS].scaledReps === '8' ? 8 : 10)
    expect((await rows(a)).map(words)).toEqual(before.map(words))
    expect(before.filter((one) => one.nextWeight || one.ladder)).toEqual([])
  })
})
