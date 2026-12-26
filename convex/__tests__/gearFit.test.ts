/**
 * A workout changed to the weights an athlete owns: the reps, the exercise, and
 * the way back. The numbers on their own first, then through the workout page,
 * Start and Finish. Which weight is picked: homeWeights.test.ts. The rule in
 * words: docs/RELATED_LIFT_WEIGHTS.md.
 */
import { api, internal } from '../_generated/api'
import type { Doc } from '../_generated/dataModel'
import {
  bodyweightRange,
  isFarTooLight,
  mayGoOver,
  rangedReps,
  repsRange,
  sameEffortReps,
} from '../gearFit'
import type { HomeWeights } from '../homeWeights'
import { athlete, finish, start, type Athlete } from '../../jest/athleteFixture'
import {
  edit,
  placeKey,
  planDraft,
  rowsOf,
  type Draft,
  type Edit,
  type Workout,
} from '../../lib/workoutDraft'
import {
  editingStep,
  hasPlace,
  openEditing,
  startOf,
  type EditingEvent,
  type ServerWorkout,
} from '../../lib/workoutEditing'
import type { EquipmentSetup } from '../../lib/trainingEquipment'

const pair = (...weights: number[]): HomeWeights => ({
  dumbbell: { fixed: weights.map((lb) => ({ lb, count: 2 as const })) },
})
const one = (...weights: number[]): HomeWeights => ({
  dumbbell: { fixed: weights.map((lb) => ({ lb, count: 1 as const })) },
})
const HOME: EquipmentSetup = { mode: 'home', gear: ['dumbbell', 'bench'] }
const EIGHT = { reps: '8', rpe: { min: 7, max: 7 } }

describe('the reps with a weight that is not the planned one', () => {
  it('is the same effort: 45 lb for 8 is 35 lb for 19', () => {
    expect(sameEffortReps(EIGHT, 45, 35)).toBe(19)
    expect(repsRange(EIGHT, { suggested: 45 }, 35)).toEqual({ repsTo: 19 })
    expect(isFarTooLight(EIGHT, 45, 35)).toBe(false)
  })

  it('stops at 20, and calls the weight far too light from there', () => {
    expect(sameEffortReps(EIGHT, 45, 25)).toBeGreaterThan(20)
    expect(repsRange(EIGHT, { suggested: 45 }, 25)).toEqual({ repsTo: 20 })
    expect(isFarTooLight(EIGHT, 45, 25)).toBe(true)
  })

  it('opens for any weight under the plan with a whole rep to add, not for time, distance or no effort', () => {
    expect(repsRange(EIGHT, { suggested: 50 }, 45)).toEqual({ repsTo: 12 })
    expect(repsRange(EIGHT, { suggested: 45 }, 45)).toEqual({})
    // 20 kg
    expect(repsRange(EIGHT, { suggested: 45 }, 44)).toEqual({})
    expect(repsRange({ reps: '30s', rpe: EIGHT.rpe }, { suggested: 50 }, 20)).toEqual({})
    expect(repsRange({ reps: '20 m', rpe: EIGHT.rpe }, { suggested: 50 }, 20)).toEqual({})
    expect(repsRange({ reps: '8' }, { suggested: 50 }, 20)).toEqual({})
  })

  it('goes down to 5 with one step too much, never up', () => {
    expect(repsRange(EIGHT, { suggested: 65 }, 70)).toEqual({ repsFrom: 5 })
  })

  it('goes over the plan only where 5 reps are still there at the same effort', () => {
    expect(mayGoOver(EIGHT, 65, 70)).toBe(true)
    // 5 lb is too much of a small weight: 25 lb is 2 reps to failure for someone on 20 for 8
    expect(mayGoOver(EIGHT, 20, 25)).toBe(false)
    expect(mayGoOver({ ...EIGHT, reps: '12' }, 5, 10)).toBe(false)
    // More than one step, no reps to drop, and nothing to work it out from
    expect(mayGoOver({ ...EIGHT, reps: '15' }, 65, 75)).toBe(false)
    expect(mayGoOver({ ...EIGHT, reps: '5' }, 100, 105)).toBe(false)
    expect(mayGoOver({ reps: '8' }, 65, 70)).toBe(false)
  })

  it('is said in the unit of the row', () => {
    expect(rangedReps('8', { repsTo: 20 })).toBe('8–20')
    expect(rangedReps('8 each side', { repsFrom: 5 })).toBe('5–8 each side')
    expect(rangedReps('20 steps', bodyweightRange('20 steps'))).toBe('20–40 steps')
    expect(rangedReps('8', {})).toBe('8')
  })
})

type Who = {
  age: '14-17' | '18-35'
  years: number
  maxes: [number, number, number]
  level?: 'Novice'
}
const TRAINED: Who = { age: '18-35', years: 3, maxes: [275, 180, 335] }
const NEW: Who = { age: '18-35', years: 0.5, maxes: [95, 65, 115] }
const TEEN: Who = { ...NEW, age: '14-17' }

async function athome({ age, years, maxes, level }: Who, homeWeights?: HomeWeights) {
  const a = await athlete(years)
  await a.t.run(async (ctx) => {
    const program = (await ctx.db.query('user_programs').first())!
    await ctx.db.patch(program._id, {
      ageGroup: age,
      equipmentSetup: HOME,
      ...(level && { skillLevel: level }),
    })
    await ctx.db.patch(program.intakeResponseId, { ageGroup: age })
  })
  for (const [i, exerciseSlug] of ['back_squat', 'bench_press', 'trap_bar_deadlift'].entries()) {
    await a.me.mutation(api.userMaxes.setMaxBySlug, {
      exerciseSlug,
      oneRepMax: maxes[i],
      source: 'user_input',
    })
  }
  if (homeWeights) await own(a, homeWeights)
  return a
}
const own = (a: Athlete, homeWeights: HomeWeights) =>
  a.me.mutation(api.userPrograms.setHomeWeights, { homeWeights })

/** Every row but the warm-up, in words: "goblet_squat 8–20 @ 25 x2". */
type Shown = {
  exercise?: { slug: string } | null
  scaledReps?: string
  repsTo?: number
  repsFrom?: number
  isBodyweight?: boolean
  targetWeight?: number
  eachHand?: boolean
  ownedFit?: { suggested: number }
}
const words = (row: Shown) =>
  [
    row.exercise!.slug,
    rangedReps(row.scaledReps!, row),
    row.isBodyweight
      ? '@ bodyweight'
      : row.targetWeight && `@ ${row.targetWeight}${row.eachHand ? ' x2' : ''}`,
  ]
    .filter(Boolean)
    .join(' ')
const workout = async (a: Athlete, day = 0) =>
  (await a.me.query(api.programTemplates.getWorkoutWithScaling, {
    templateId: a.ids.templates[day],
  }))!.exercises.slice(1)
const shown = async (a: Athlete, day = 0) => (await workout(a, day)).map(words)

// The plan: bench press, dumbbell bench, goblet squat, Romanian deadlift, shoulder press,
// pull-up, reverse lunge
describe('a workout with weights that don’t match', () => {
  it('is as it was with no weights saved, and with every weight there', async () => {
    const plain = await athome(NEW)
    const before = await shown(plain)
    expect(before).toEqual([
      'sa_db_floor_press 8 @ 15',
      'db_bench_press 8 @ 15 x2',
      'goblet_squat 12 @ 15',
      'romanian_deadlift 10 @ 20 x2',
      'db_shoulder_press 8',
      'reverse_plank 30s @ bodyweight',
      'reverse_lunge 8 @ 10 x2',
    ])
    await own(plain, pair(5, 10, 15, 20, 25))
    // Only the row in place of a pull-up: with weights it is the dumbbell row
    expect(await shown(plain)).toEqual(
      before.map((row) => (row.startsWith('reverse_plank') ? 'db_row 8' : row))
    )
  })

  it('far too light: a harder exercise, or up to 20 reps where there is none', async () => {
    const a = await athome(TRAINED, pair(5, 10, 15, 20, 25))
    expect(await shown(a)).toEqual([
      'decline_push_up 8–20 @ bodyweight',
      'diamond_pushup 8–20 @ bodyweight',
      'bulgarian_split_squat 8–20 @ 25 x2',
      'single_leg_rdl 8–20 @ 25',
      'db_shoulder_press 8',
      'db_row 8',
      'reverse_lunge 8–20 @ 25 x2',
    ])
    const [, bench, squat] = await workout(a)
    expect(bench.equipmentChange).toMatchObject({ sourceSlug: 'db_bench_press', why: 'light' })
    // It keeps the sets and the rest of its row
    expect(squat.scaledSets).toBe(4)
    const plain = await workout(await athome(TRAINED))
    const work = (rows: typeof plain) => rows.map((r) => [r.scaledSets, r.scaledRestSeconds])
    // Not the pull-up's row: weights give it another exercise before any fit
    const fitted = work(await workout(a))
    expect(fitted.filter((_, i) => i !== 5)).toEqual(work(plain).filter((_, i) => i !== 5))
  })

  it('gives a first plan only the harder exercises Swap would, else more reps', async () => {
    const a = await athome({ ...TRAINED, level: 'Novice' }, pair(5, 10, 15, 20, 25))
    expect((await shown(a)).slice(0, 4)).toEqual([
      'push_up 8–20 @ bodyweight',
      // A diamond push-up, a split squat and a single-leg deadlift are for later
      'db_bench_press 8–20 @ 25 x2',
      'goblet_squat 13–20 @ 25',
      'kickstand_rdl 8–20 @ 25 x2',
    ])
  })

  it('one where it needs two: an exercise done with one', async () => {
    expect(await shown(await athome(TRAINED, one(25)))).toEqual([
      'decline_push_up 8–20 @ bodyweight',
      'push_up 8–20 @ bodyweight',
      'goblet_squat 13–20 @ 25',
      'single_leg_rdl 8–20 @ 25',
      'db_shoulder_press 8',
      'db_row 8',
      'reverse_lunge 8–20 @ bodyweight',
    ])
  })

  it('swaps in only a beginner’s exercise on a first plan, however the weight is wrong (regression)', async () => {
    const level = 'Novice'
    // A single-leg deadlift is the first swap for one that needs two. It is for later
    expect((await shown(await athome({ ...TRAINED, level }, one(25))))[3]).toBe(
      'single_leg_glute_bridge 8–20 @ bodyweight'
    )
    expect((await shown(await athome({ ...NEW, level }, one(60))))[3]).toBe(
      'single_leg_glute_bridge 8–20 @ bodyweight'
    )
  })

  it('too heavy: fewer reps where an adult still has 5 in them, else another exercise', async () => {
    // The goblet squat wants 55 for 13. The deadlift and the presses are too far off
    const strong = await shown(await athome(TRAINED, pair(60)))
    expect(strong[2]).toBe('goblet_squat 5–13 @ 60')
    expect(await shown(await athome({ ...TRAINED, age: '14-17' }, pair(60)))).not.toContain(
      strong[2]
    )
    const lighter = [
      'push_up 8–20 @ bodyweight',
      'incline_push_up 8–20 @ bodyweight',
      'bodyweight_squat 12–20 @ bodyweight',
    ]
    const adult = await shown(await athome(NEW, pair(25)))
    // 25 is only 5 lb over the deadlift's 20, and still more than 10 reps of 20 leave room for
    expect(adult.slice(0, 4)).toEqual([...lighter, 'single_leg_glute_bridge 8–20 @ bodyweight'])
    expect(adult[6]).toBe('reverse_lunge 8–20 @ bodyweight')
    expect(await shown(await athome(TEEN, pair(25)))).toEqual(adult)
  })

  it('never gives ages 14 to 17 more than the lift wants, whatever they own or go back to', async () => {
    const a = await athome(TEEN)
    const wants = new Map(
      (await workout(a)).map((row) => [row.exercise!.slug as string, row.targetWeight])
    )
    for (const rack of [pair(25), one(25), pair(12, 25), pair(10, 50), pair(22.5), pair(16)]) {
      await own(a, rack)
      for (const keep of [[], ['db_bench_press', 'goblet_squat', 'romanian_deadlift']]) {
        await a.t.run(async (ctx) => {
          const program = (await ctx.db.query('user_programs').first())!
          await ctx.db.patch(program._id, { homeWeights: { ...program.homeWeights, keep } })
        })
        const over = (await workout(a)).filter(
          (row) =>
            row.repsFrom !== undefined ||
            (row.targetWeight ?? 0) >
              (row.ownedFit?.suggested ?? wants.get(row.exercise!.slug) ?? Infinity)
        )
        expect(over.map(words)).toEqual([])
      }
    }
  })
})

/** What the workout screen reads, and a start of what it shows. */
async function page(a: Athlete, day = 1) {
  const which = {
    templateId: a.ids.templates[day - 1],
    slot: { phase: 'GPP' as const, week: 1, day },
  }
  const read = (await a.me.query(api.workoutDrafts.forWorkout, which))!
  const workout: Workout = {
    athlete: read.athlete,
    places: Object.fromEntries(read.places.map((at) => [placeKey(at.place), at.plan])),
  }
  const draft = planDraft(HOME)
  const startAs = (now: Draft) =>
    a.me.mutation(api.gppWorkoutSessions.startSession, {
      ...which,
      skipCascade: true,
      edited: {
        draft: now as Doc<'workout_drafts'>['draft'],
        planKey: read.planKey,
        shown: rowsOf(workout, now)
          .filter((row) => row.sets > 0)
          .map(({ slug, sets, restSeconds }) => ({ slug, sets, restSeconds })),
        baseVersion: 0,
        device: 'phone',
      },
    })
  const at = read.places.find((one) => placeKey(one.place) === placeKey(HOME))!
  return { which, read, workout, draft, startAs, at }
}
const changed = (workout: Workout, draft: Draft, change: Edit) => {
  const next = edit(workout, draft, change)
  if ('refused' in next) throw new Error(next.refused)
  return next.draft
}
const kept = (a: Athlete) =>
  a.t.run(async (ctx) => (await ctx.db.query('user_programs').first())!.homeWeights?.keep)
const slugsOf = (rows: readonly string[]) => rows.map((row) => row.split(' ')[0])

describe('from the workout screen to a finished workout', () => {
  it('saves the exercise, weight and reps the screen showed, and finishes', async () => {
    for (const rack of [pair(5, 10, 15, 20, 25), one(25), pair(25), pair(10, 50)]) {
      for (const who of [TRAINED, NEW, TEEN]) {
        const a = await athome(who, rack)
        const before = await workout(a)
        const { draft, startAs, at } = await page(a)
        const main = at.plan.rows.map((row, i) => ({ row, detail: at.details.rows[i] })).slice(1)
        expect(main.map(({ row }) => row.slug)).toEqual(before.map((row) => row.exercise!.slug))
        const { sessionId } = await startAs(draft)
        const session = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
        const saved = session.rows!.slice(1)
        const lift = ({ targetWeight, repsTo, repsFrom }: Shown) => ({
          targetWeight,
          repsTo,
          repsFrom,
        })
        expect(saved.map(lift)).toEqual(before.map(lift))
        expect(main.map(({ detail }) => lift(detail))).toEqual(before.map(lift))
        await finish(a, sessionId)
        expect((await a.t.run((ctx) => ctx.db.get(sessionId)))!.status).toBe('completed')
      }
    }
  })

  it('says the same weight in How to as in the row', async () => {
    for (const rack of [undefined, pair(5, 10, 15, 20, 25), pair(60), one(25)]) {
      const a = await athome(TRAINED, rack)
      const { at, which } = await page(a)
      for (const [i, { slug, id }] of at.plan.rows.entries()) {
        const howTo = await a.me.query(api.workoutDrafts.howTo, {
          ...which,
          place: HOME,
          slug,
          row: id,
        })
        const said = ({ targetWeight, ownedFit, repsTo, repsFrom }: Omit<Shown, 'exercise'>) => ({
          targetWeight,
          ownedFit,
          repsTo,
          repsFrom,
        })
        expect(said(howTo!)).toEqual(said(at.details.rows[i]))
      }
    }
  })

  it('offers what it replaced, remembers going back, and forgets with other weights', async () => {
    const a = await athome(TRAINED, pair(25))
    const { read, workout: opened, draft, startAs, at } = await page(a)
    const index = at.plan.rows.findIndex((row) => row.slug === 'bulgarian_split_squat')
    expect(at.plan.rows[index].own.slug).toBe('goblet_squat')
    expect(read.homeWeights).toEqual(pair(25))
    // Changed twice, for the bar and then for the weights: Swap knows the one in between
    const floorPress = at.plan.rows.find((row) => row.slug === 'decline_push_up')!
    expect([floorPress.was!.slug, floorPress.own.slug]).toEqual([
      'sa_db_floor_press',
      'bench_press',
    ])

    const { id } = at.plan.rows[index]
    const { sessionId } = await startAs(
      changed(opened, draft, { type: 'SWAP', id, slug: 'goblet_squat' })
    )
    const session = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
    expect(session.rows![index]).toMatchObject({
      exerciseId: a.ids.exerciseIds.goblet_squat,
      targetWeight: 25,
      repsTo: 20,
    })
    expect(await kept(a)).toEqual(['goblet_squat'])
    await finish(a, sessionId)

    expect(await shown(a, 1)).toContain('goblet_squat 13–20 @ 25')
    // The others stay changed
    expect(slugsOf(await shown(a, 1))).toContain('single_leg_rdl')
    // Saving the same weights again changes nothing
    await own(a, pair(25))
    expect(await kept(a)).toEqual(['goblet_squat'])
    await own(a, pair(20, 25))
    expect(await kept(a)).toBeFalsy()
    expect(slugsOf(await shown(a, 1))).toContain('bulgarian_split_squat')
  })

  it('doesn’t remember an exercise whose gear is gone (regression)', async () => {
    const a = await athome(TRAINED, pair(5, 10, 15, 20, 25))
    const bench = async () =>
      (await workout(a)).find((row) =>
        [row.exercise!.slug, row.equipmentChange?.sourceSlug].includes('db_bench_press')
      )!
    const { workout: opened, draft, startAs, at } = await page(a)
    const { id } = at.plan.rows.find((row) => row.own.slug === 'db_bench_press')!
    const { sessionId } = await startAs(
      changed(opened, draft, { type: 'SWAP', id, slug: 'db_bench_press' })
    )
    await finish(a, sessionId)
    expect((await bench()).exercise!.slug).toBe('db_bench_press')
    await a.t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      const gear = HOME.gear.filter((item) => item !== 'bench')
      await ctx.db.patch(program._id, { equipmentSetup: { ...HOME, gear } })
    })
    expect((await bench()).exercise!.slug).not.toBe('db_bench_press')
  })

  it('starts after other weights or a new max gave the plan what they added (regression)', async () => {
    const twenties = pair(5, 10, 15, 20, 25)
    const news: [Who, HomeWeights | undefined, (a: Athlete) => Promise<unknown>][] = [
      [TRAINED, undefined, (a) => own(a, pair(25))],
      [
        NEW,
        twenties,
        (a) =>
          a.me.mutation(api.userMaxes.setMaxBySlug, {
            exerciseSlug: 'back_squat',
            oneRepMax: 275,
            source: 'user_input',
          }),
      ],
    ]
    for (const [who, rack, change] of news) {
      const a = await athome(who, rack)
      const before = await page(a)
      const slug = 'bulgarian_split_squat'
      const act = (event: Edit): EditingEvent => ({ type: 'DO', event })
      const opened = openEditing(before.read as ServerWorkout, 'phone', null)
      const squat = before.at.plan.rows.find((row) => row.slug === 'goblet_squat')!
      const mine = [
        act({ type: 'REMOVE', id: before.at.plan.rows[1].id }),
        act({ type: 'ADD', slug }),
      ].reduce(editingStep, opened)
      const saved = await a.me.mutation(api.workoutDrafts.save, {
        ...before.which,
        draft: mine.screen.draft as Doc<'workout_drafts'>['draft'],
        planKey: mine.planKey,
        baseVersion: 0,
        device: 'phone',
      })
      expect(saved).toMatchObject({ saved: true })
      await change(a)
      const { read, at } = await page(a)
      expect(at.plan.rows.find((row) => row.id === squat.id)!.slug).toBe(slug)
      expect(read.saved).toMatchObject({ planChanged: true })
      const next = editingStep(mine, {
        type: 'SERVER',
        server: { ...read, saved: null } as ServerWorkout,
        device: 'phone',
      })
      expect(next.notice).not.toBe('')
      const { draft, planKey, shown: rows } = startOf(next)
      expect(rows.filter((row) => row.slug === slug)).toHaveLength(1)
      const { sessionId } = await a.me.mutation(api.gppWorkoutSessions.startSession, {
        ...before.which,
        skipCascade: true,
        edited: {
          draft: draft as Doc<'workout_drafts'>['draft'],
          planKey,
          shown: rows,
          baseVersion: read.saved!.version,
          device: 'phone',
        },
      })
      await finish(a, sessionId)
    }
  })

  it('asks for home again after a new max or a workout, not when nothing changed (regression)', async () => {
    const GYM: EquipmentSetup = { mode: 'gym', gear: [] }
    const a = await athome(NEW, pair(5, 10, 15, 20, 25))
    await a.t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(program._id, { equipmentSetup: GYM })
    })
    const { which } = await page(a)
    const at = async (place: EquipmentSetup): Promise<EditingEvent> => {
      const server = (await a.me.query(api.workoutDrafts.forWorkout, { ...which, place }))!
      return { type: 'SERVER', server: server as ServerWorkout, device: 'phone' }
    }
    const opened = await at(HOME)
    if (opened.type !== 'SERVER') throw new Error('No workout')
    const both = editingStep(openEditing(opened.server, 'phone', null), await at(GYM))
    expect(hasPlace(editingStep(both, await at(GYM)), HOME)).toBe(true)
    await a.me.mutation(api.userMaxes.setMaxBySlug, {
      exerciseSlug: 'back_squat',
      oneRepMax: 275,
      source: 'user_input',
    })
    const next = editingStep(both, await at(GYM))
    expect(next.planKey).toBe(both.planKey)
    expect(hasPlace(next, HOME)).toBe(false)
    const again = editingStep(next, await at(HOME))
    expect(hasPlace(again, HOME)).toBe(true)
    // Another workout, finished on another phone
    const sessionId = await start(a, 1)
    await finish(a, sessionId, { goblet_squat: [[25, 12]] })
    expect(hasPlace(editingStep(again, await at(GYM)), HOME)).toBe(false)
  })

  it('lets a phone from before this start, log and finish the same workout', async () => {
    for (const who of [TRAINED, TEEN]) {
      const a = await athome(who, pair(25))
      const before = await workout(a)
      const sessionId = await start(a, 0)
      const slug = before[3].exercise!.slug as string
      await finish(a, sessionId, { [slug]: [[before[3].targetWeight ?? 0, 8]] })
      const session = (await a.t.run((ctx) => ctx.db.get(sessionId)))!
      expect(session.status).toBe('completed')
      expect(session.rows!.slice(1).map((row) => row.exerciseId)).toEqual(
        before.map((row) => row.exerciseId)
      )
    }
  })

  it('tells an assistant the exercise and the weight, and that it is no guess', async () => {
    const a = await athome(TRAINED, pair(25))
    const { main } = await a.t.query(internal.chatHands.readToday, { clerkId: 'clerk_load' })
    expect(main.map((row) => row.name)).toContain('Bulgarian Split Squat')
    expect(main.find((row) => row.name === 'Bulgarian Split Squat')).toMatchObject({
      targetWeightLb: 25,
      weightIsEachHand: true,
      targetWeightIsEstimate: false,
    })
  })
})
