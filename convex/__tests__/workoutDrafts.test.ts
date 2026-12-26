/**
 * A workout an athlete changed before starting it: what the phone reads and
 * saves, what Start makes of it, and where the draft goes when the schedule
 * moves. The rules themselves are in lib/__tests__/workoutDraft.test.ts.
 */
import { api, internal } from '../_generated/api'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'
import { followWorkouts } from '../draftStore'
import { reviewedLifts } from '../gppWorkoutSessions'
import { loadProgramCompletion } from '../programCompletion'
import { applyWorkoutSwap } from '../scheduleOverrides'
import { athlete, finish, ownAndKeep, type Athlete } from '../../jest/athleteFixture'
import { startExecution, withWarmupRecords } from '../../lib/workoutExecution'
import {
  atTime,
  edit,
  minutesShown,
  placeKey,
  planDraft,
  rowsOf,
  type Draft,
  type Edit,
  type Workout,
} from '../../lib/workoutDraft'
import { countMainExercises } from '../../lib/today'
import { plannedMinutes } from '../../lib/workoutMinutes'
import { GYM_SETUP, type EquipmentSetup } from '../../lib/trainingEquipment'

const DAY = (day: number) => ({ phase: 'GPP' as const, week: 1, day })
const HOME: EquipmentSetup = { mode: 'home', gear: ['dumbbell'] }

async function open(a: Athlete, day = 1, place?: EquipmentSetup) {
  const read = await a.me.query(api.workoutDrafts.forWorkout, {
    templateId: a.ids.templates[day - 1],
    slot: DAY(day),
    place,
  })
  if (!read) throw new Error('Not here')
  const workout: Workout = {
    athlete: read.athlete,
    places: Object.fromEntries(read.places.map((one) => [placeKey(one.place), one.plan])),
  }
  return { ...read, workout }
}
type Opened = Awaited<ReturnType<typeof open>>

const changed = ({ workout }: Pick<Opened, 'workout'>, draft: Draft, ...edits: Edit[]) =>
  edits.reduce((now, one) => {
    const next = edit(workout, now, one)
    if ('refused' in next) throw new Error(`${JSON.stringify(one)}: ${next.refused}`)
    return next.draft
  }, draft)

const save = (a: Athlete, page: Opened, draft: Draft, base = 0, device = 'phone', day = 1) =>
  a.me.mutation(api.workoutDrafts.save, {
    templateId: a.ids.templates[day - 1],
    slot: DAY(day),
    draft: draft as Doc<'workout_drafts'>['draft'],
    planKey: page.planKey,
    baseVersion: base,
    device,
  })

const shownOf = (workout: Workout, draft: Draft) =>
  rowsOf(workout, draft)
    .filter((row) => row.sets > 0)
    .map(({ slug, sets, restSeconds }) => ({ slug, sets, restSeconds }))

const startWith = async (a: Athlete, page: Opened, draft: Draft, over = {}, day = 1) =>
  a.me.mutation(api.gppWorkoutSessions.startSession, {
    templateId: a.ids.templates[day - 1],
    slot: DAY(day),
    skipCascade: true,
    edited: {
      draft: draft as Doc<'workout_drafts'>['draft'],
      planKey: page.planKey,
      shown: shownOf(page.workout, draft),
      baseVersion: 0,
      device: 'phone',
      ...over,
    },
  })

const sessionOf = (a: Athlete, id: Id<'gpp_workout_sessions'>) =>
  a.t.run(async (ctx) => (await ctx.db.get(id))!)
const drafts = (a: Athlete) => a.t.run((ctx) => ctx.db.query('workout_drafts').collect())

/** Removes the first lift, swaps the third, adds one, changes sets, and asks for less time. */
const EDITS: Edit[] = [
  { type: 'REMOVE', id: 'bench_press' },
  { type: 'SWAP', id: 'goblet_squat', slug: 'step_up' },
  { type: 'ADD', slug: 'side_plank' },
  { type: 'SETS', id: 'romanian_deadlift', by: 1 },
  { type: 'MOVE', id: 'reverse_lunge', by: -1 },
]

describe('the workout before Start', () => {
  it('comes with the plan, the exercises allowed and their weights', async () => {
    const a = await athlete()
    await a.me.mutation(api.userMaxes.setMaxBySlug, {
      exerciseSlug: 'bench_press',
      oneRepMax: 200,
      source: 'user_input',
    })
    const page = await open(a)
    expect(page).toMatchObject({ slot: DAY(1), place: GYM_SETUP, saved: null })
    const [{ plan, details }] = page.places
    expect(plan.rows.map((row) => row.id)[0]).toBe('warmup:dead_bug')
    expect(details.rows).toHaveLength(plan.rows.length)
    expect(details.choices).toHaveLength(plan.choices.length)
    // The same weights the workout page shows for the plan's rows
    const now = await a.me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: a.ids.templates[0],
      slot: DAY(1),
    })
    expect(details.rows.map((row) => row.targetWeight)).toEqual(
      now!.exercises.map((row) => row.targetWeight)
    )
    const bench = plan.choices.findIndex((choice) => choice.slug === 'bench_press')
    expect(details.choices[bench].targetWeight).toBe(details.rows[1].targetWeight)
    // And the same minutes
    expect(minutesShown(page.workout, planDraft(GYM_SETUP))).toBe(
      Math.round(now!.estimatedDurationMinutes / 5) * 5
    )
  })

  it('is not there for another athlete, a slot that holds something else, or a harder plan', async () => {
    const a = await athlete()
    const args = { templateId: a.ids.templates[0], slot: DAY(1) }
    expect(await a.t.query(api.workoutDrafts.forWorkout, args)).toBeNull()
    expect(await a.me.query(api.workoutDrafts.forWorkout, { ...args, slot: DAY(2) })).toBeNull()
    await a.t.run((ctx) => ctx.db.patch(a.ids.templates[0], { skillLevel: 'Advanced' }))
    expect(await a.me.query(api.workoutDrafts.forWorkout, args)).toBeNull()
  })
})

describe('saving a draft', () => {
  it('gives it back, with the plan of its own place beside the one asked for', async () => {
    const a = await athlete()
    const page = await open(a, 1, HOME)
    const mine = changed(page, planDraft(HOME), { type: 'SETS', id: 'goblet_squat', by: 1 })
    const saved = await save(a, page, mine)
    expect(saved).toEqual({ saved: true, version: expect.any(Number) })
    const again = await open(a)
    expect(again.place).toEqual(HOME)
    expect(again.saved).toEqual({
      draft: mine,
      version: saved.version,
      savedBy: 'phone',
      planChanged: false,
    })
    const atGym = await open(a, 1, GYM_SETUP)
    expect(atGym.places.map((one) => one.place)).toEqual([GYM_SETUP, HOME])
  })

  it('keeps the Home gear of a workout at the gym for every phone, and knows the saved gear', async () => {
    const a = await athlete()
    expect((await open(a)).homeGear).toEqual([])
    await a.me.mutation(api.userPrograms.setEquipmentSetup, { equipmentSetup: HOME })
    const page = await open(a, 1, GYM_SETUP)
    expect(page.homeGear).toEqual(HOME.gear)
    const mine: Draft = { ...planDraft(GYM_SETUP), homeGear: ['dumbbell', 'band'] }
    await save(a, page, mine)
    const { saved, place } = await open(a)
    expect([place, saved!.draft]).toEqual([GYM_SETUP, mine])
  })

  it('lets the device that saved last win over an older copy', async () => {
    const a = await athlete()
    const page = await open(a)
    const [one, two, three] = [1, 2, 3].map((_, i) =>
      changed(page, planDraft(GYM_SETUP), {
        type: 'REMOVE',
        id: ['bench_press', 'pull_up', 'goblet_squat'][i],
      })
    )
    const v1 = (await save(a, page, one, 0, 'phone')).version
    const second = await save(a, page, two, v1, 'tablet')
    expect(second.saved).toBe(true)
    expect(second.version).toBeGreaterThan(v1)
    expect(await save(a, page, three, v1, 'phone')).toEqual({
      saved: false,
      why: 'newer draft',
      version: second.version,
    })
    expect((await open(a)).saved!.draft).toEqual(two)
    // Its own late saves don't count against it
    const third = await save(a, page, three, v1, 'tablet')
    expect(third.saved).toBe(true)
    expect(third.version).toBeGreaterThan(second.version)
    // A slot that was cleared and used again still counts up
    await a.t.run(async (ctx) => {
      for (const old of await ctx.db.query('workout_drafts').collect()) await ctx.db.delete(old._id)
    })
    const again = await save(a, page, one, 0, 'phone')
    expect(again.version).toBeGreaterThanOrEqual(third.version)
  })

  it('refuses one that breaks a rule or was made on another plan', async () => {
    const a = await athlete()
    const page = await open(a)
    const plan = planDraft(GYM_SETUP)
    const tooMany = {
      ...plan,
      hand: { ...plan.hand, rows: { pull_up: { sets: { n: 9, held: true } } } },
    }
    await expect(save(a, page, tooMany)).rejects.toThrow('most sets')
    expect(await save(a, { ...page, planKey: 'old' }, plan)).toMatchObject({ why: 'new plan' })
    expect(await drafts(a)).toEqual([])
  })

  it('keeps the athlete’s exercises when the plan changes, with the new sets', async () => {
    const a = await athlete()
    const page = await open(a)
    await save(a, page, changed(page, planDraft(GYM_SETUP), ...EDITS))
    await a.t.run((ctx) => ctx.db.patch(a.ids.templates[0], { skillLevel: 'Novice' }))
    await a.t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(program._id, { skillLevel: 'Novice' })
    })
    const next = await open(a)
    expect(next.planKey).not.toBe(page.planKey)
    expect(next.saved).toMatchObject({ planChanged: true })
    const { hand } = next.saved!.draft
    expect(hand.rows).toEqual({
      bench_press: { removed: true },
      goblet_squat: { swap: 'step_up' },
    })
    expect(hand.added.map((row) => row.slug)).toEqual(['side_plank'])
  })
})

describe('starting it', () => {
  it('refuses one made before another phone saved, and leaves that change alone', async () => {
    const a = await athlete()
    const page = await open(a)
    const [mine, theirs] = ['pull_up', 'goblet_squat'].map((id) =>
      changed(page, planDraft(GYM_SETUP), { type: 'REMOVE', id })
    )
    const { version } = await save(a, page, theirs, 0, 'tablet')
    await expect(startWith(a, page, mine)).rejects.toThrow('This workout changed')
    expect((await drafts(a)).map((one) => one.draft)).toEqual([theirs])
    expect(await a.t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())).toEqual([])
    // With the newer one in hand it starts, as does the phone's own late save
    await startWith(a, page, mine, { baseVersion: version })
    expect((await drafts(a)).map((one) => one.draft)).toEqual([mine])
  })

  it('saves the rows the athlete saw, and every screen leaves out what they took out', async () => {
    const a = await athlete()
    const page = await open(a)
    const draft = changed(page, planDraft(GYM_SETUP), ...EDITS)
    const { sessionId } = await startWith(a, page, draft)
    const session = await sessionOf(a, sessionId)
    const slugOf = new Map(Object.entries(a.ids.exerciseIds).map(([slug, id]) => [id, slug]))
    const rows = session.rows!.map((row) => ({ ...row, slug: slugOf.get(row.exerciseId)! }))

    // The plan's places stay, and what joined is at the end
    expect(rows.map((row) => row.slug)).toEqual([
      'dead_bug',
      'bench_press',
      'db_bench_press',
      'step_up',
      'romanian_deadlift',
      'db_shoulder_press',
      'pull_up',
      'reverse_lunge',
      'side_plank',
    ])
    expect(rows.filter((row) => row.dropped).map((row) => row.slug)).toEqual(['bench_press'])
    const inOrder = session.exerciseOrder!.map((i) => rows[i])
    expect(inOrder.map(({ slug, sets, restSeconds }) => ({ slug, sets, restSeconds }))).toEqual(
      shownOf(page.workout, draft).slice(1)
    )

    const execute = (await a.me.query(api.gppWorkoutSessions.getById, { sessionId }))!
    const running = startExecution(
      execute.template!.exercises.map((row) => ({ ...row, exerciseId: String(row.exerciseId) })),
      execute.exercises.map((row) => ({ ...row, exerciseId: String(row.exerciseId) })),
      execute.exerciseOrder
    )
    expect(running.order).toEqual(session.exerciseOrder)
    expect(running).toMatchObject({ hasProgress: false, warmupDone: false })
    // A save sends the row left out back as it was
    const full = withWarmupRecords(
      execute.template!.exercises.map((row) => ({ ...row, exerciseId: String(row.exerciseId) })),
      running.warmup,
      running.completions
    )
    expect(full.map((row) => row.exerciseId)).toEqual(session.exercises.map((r) => r.exerciseId))

    const today = await a.me.query(api.scheduleOverrides.getTodayWorkout, {})
    const calendar = (await a.me.query(api.workoutCalendar.getFullProgramCalendar, {}))!
    const card = Object.values(calendar.calendarData)
      .flatMap((day) => day.workouts)
      .find((workout) => workout.day === 1)!
    expect(card.exerciseCount).toBe(7)
    const minutes = minutesShown(page.workout, draft)
    for (const shown of [today!, card, execute.template!]) {
      expect(Math.round(shown.estimatedDurationMinutes / 5) * 5).toBe(minutes)
    }

    await finish(a, sessionId, { step_up: [[30, 8]] })
    const review = await a.me.query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId })
    // The fixture finishes without closing the warm-up, so its drill is listed too
    expect(review!.exercises.map((row) => row.exerciseSlug)).toEqual(
      rows.filter((row) => !row.dropped).map((row) => row.slug)
    )
  })

  it('gives the dial’s exercises, and the same rows as the plan when nothing changed', async () => {
    const a = await athlete()
    const page = await open(a)
    const long = atTime(page.workout, planDraft(GYM_SETUP), 90, false)
    const dial = rowsOf(page.workout, long).filter((row) => row.from === 'dial')
    expect(dial.length).toBeGreaterThan(0)
    const { sessionId } = await startWith(a, page, long)
    expect((await sessionOf(a, sessionId)).rows).toHaveLength(8 + dial.length)

    const b = await athlete()
    const plain = await startWith(b, await open(b), planDraft(GYM_SETUP))
    const c = await athlete()
    const old = await c.me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: c.ids.templates[0],
      slot: DAY(1),
      skipCascade: true,
    })
    const [mine, theirs] = await Promise.all([
      sessionOf(b, plain.sessionId),
      sessionOf(c, old.sessionId),
    ])
    const numbers = (session: Doc<'gpp_workout_sessions'>) =>
      session.rows!.map(({ exerciseId: _e, sourceId: _s, ...row }) => row)
    expect(numbers(mine)).toEqual(numbers(theirs))
    expect(mine.scalingSnapshot!.templateWeek).toBe(theirs.scalingSnapshot!.templateWeek)
  })

  it('starts at home with the exercises done there', async () => {
    const a = await athlete()
    const page = await open(a, 1, HOME)
    const draft = changed(page, planDraft(HOME), { type: 'REMOVE', id: 'pull_up' })
    const { sessionId } = await startWith(a, page, draft)
    const session = await sessionOf(a, sessionId)
    expect(session.equipmentSetup).toEqual(HOME)
    const bench = session.rows![1]
    expect(bench.sourceId).toBe(a.ids.exerciseIds.bench_press)
    expect(bench.exerciseId).not.toBe(bench.sourceId)
  })

  it('fits a changed time, an added set, a swap and a new lift to the weights they own', async () => {
    const a = await athlete()
    for (const exerciseSlug of ['bench_press', 'back_squat', 'trap_bar_deadlift'])
      await a.me.mutation(api.userMaxes.setMaxBySlug, {
        exerciseSlug,
        oneRepMax: 250,
        source: 'user_input',
      })
    const home: EquipmentSetup = { mode: 'home', gear: ['dumbbell', 'bench'] }
    const own = (...weights: number[]) =>
      ownAndKeep(a, { dumbbell: { fixed: weights.map((lb) => ({ lb, count: 2 as const })) } }, [
        'db_bench_press',
        'goblet_squat',
        'romanian_deadlift',
      ])
    await a.me.mutation(api.userPrograms.setEquipmentSetup, { equipmentSetup: home })
    await own(20)

    const page = await open(a)
    const edited = changed(
      page,
      planDraft(home),
      { type: 'SETS', id: 'db_bench_press', by: 1 },
      { type: 'SWAP', id: 'goblet_squat', slug: 'bulgarian_split_squat' },
      { type: 'ADD', slug: 'single_leg_rdl' }
    )
    const draft = atTime(page.workout, edited, 90, true)
    const { plan, details } = page.places[0]
    const onScreen = (slug: string) => {
      const row = plan.rows.findIndex((one) => one.slug === slug)
      const choice = plan.choices.findIndex((one) => one.slug === slug)
      return row < 0 ? details.choices[choice] : details.rows[row]
    }
    const { sessionId } = await startWith(a, page, draft)
    const { rows, scalingSnapshot } = await sessionOf(a, sessionId)
    // More time brings lifts of its own
    const slugOf = new Map(Object.entries(a.ids.exerciseIds).map(([slug, id]) => [id, slug]))
    const lifts = rows!.filter((row) => row.ownedFit).map((row) => slugOf.get(row.exerciseId)!)
    expect(lifts).toEqual(
      expect.arrayContaining(['db_bench_press', 'bulgarian_split_squat', 'single_leg_rdl'])
    )
    expect(lifts.length).toBeGreaterThan(3)
    const suggested: Record<string, number> = {}
    for (const slug of lifts) {
      const is = (row: { exerciseId: string }) => row.exerciseId === a.ids.exerciseIds[slug]
      const { targetWeight, ownedFit } = onScreen(slug)
      expect([slug, targetWeight, ownedFit?.gear]).toEqual([slug, 20, 'dumbbell'])
      suggested[slug] = ownedFit!.suggested
      expect(rows!.find(is)).toMatchObject({ targetWeight, ownedFit })
      expect(scalingSnapshot!.prescriptions!.find(is)).toMatchObject({
        unfitted: { weight: suggested[slug], reps: rows!.find(is)!.reps },
      })
    }
    for (const slug of ['db_bench_press', 'bulgarian_split_squat', 'single_leg_rdl'])
      expect(suggested[slug]).toBeGreaterThan(20)
    const swapped = rows!.find((row) => row.sourceId === a.ids.exerciseIds.goblet_squat)!
    expect(swapped.exerciseId).toBe(a.ids.exerciseIds.bulgarian_split_squat)

    // Doing it at the weight shown leaves the plan behind it as it was
    await finish(a, sessionId, Object.fromEntries(lifts.map((slug) => [slug, [[20, 20]]])))
    await own()
    const { plan: later, details: free } = (await open(a, 2)).places[0]
    for (const slug of lifts) {
      const choice = later.choices.findIndex((one) => one.slug === slug)
      expect([slug, free.choices[choice].targetWeight]).toEqual([slug, suggested[slug]])
      expect(free.choices[choice].ownedFit).toBeUndefined()
    }
  })

  it('refuses rows the athlete did not see, an old plan and a broken rule, and starts nothing', async () => {
    const a = await athlete()
    const page = await open(a)
    const plan = planDraft(GYM_SETUP)
    const shown = shownOf(page.workout, plan)
    const seen = shown.map((row, i) => (i === 2 ? { ...row, sets: row.sets + 1 } : row))
    const refusal = 'This workout changed'
    await expect(startWith(a, page, plan, { shown: seen })).rejects.toThrow(refusal)
    await expect(startWith(a, page, plan, { shown: shown.slice(1) })).rejects.toThrow(refusal)
    await expect(startWith(a, page, plan, { planKey: 'old' })).rejects.toThrow(refusal)
    const banned = {
      ...plan,
      hand: {
        ...plan.hand,
        added: [{ id: 'added:depth_jump', slug: 'depth_jump', sets: 3, restSeconds: 60 }],
      },
    }
    await expect(startWith(a, page, banned)).rejects.toThrow(refusal)
    expect(await a.t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())).toEqual([])
  })
})

describe('where a draft goes', () => {
  // A Monday, the first of the two training days
  beforeEach(() => jest.useFakeTimers({ now: new Date('2027-01-04T18:00:00Z') }))
  afterEach(() => jest.useRealTimers())

  const saved = async (a: Athlete, day = 1) => {
    const page = await open(a, day)
    const draft = changed(page, planDraft(GYM_SETUP), { type: 'REMOVE', id: 'pull_up' })
    await save(a, page, draft, 0, 'phone', day)
    return { page, draft }
  }
  const keys = async (a: Athlete) =>
    (await drafts(a)).map((one) => `${one.slotKey} day ${one.day}`).sort()

  it('moves with its workout when two days are swapped', async () => {
    const a = await athlete()
    const { draft } = await saved(a)
    await a.t.run(async (ctx) => {
      const user = (await ctx.db.get(a.ids.userId))!
      const program = (await ctx.db.query('user_programs').first())!
      await applyWorkoutSwap(ctx as MutationCtx, user, program, DAY(1), DAY(2))
    })
    expect(await keys(a)).toEqual(['GPP-1-2 day 1'])
    const page = await a.me.query(api.workoutDrafts.forWorkout, {
      templateId: a.ids.templates[0],
      slot: DAY(2),
    })
    expect(page!.saved!.draft).toEqual(draft)
  })

  it('is saved for the copy the workout page names, not where Start would move it (regression)', async () => {
    const a = await athlete()
    const args = { templateId: a.ids.templates[1] }
    const page = await a.me.query(api.programTemplates.getWorkoutWithScaling, args)
    expect(page).toMatchObject({ slot: DAY(1), heldSlot: DAY(2) })
    const { slot } = (await a.me.query(api.workoutDrafts.forWorkout, args))!
    expect(slot).toEqual(page!.heldSlot)
  })

  it('moves with its workout when Start shifts the days', async () => {
    const a = await athlete()
    await saved(a)
    const { page, draft } = await saved(a, 2)
    const { slot, cascadeApplied } = await a.me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: a.ids.templates[1],
      slot: DAY(2),
      edited: {
        draft: draft as Doc<'workout_drafts'>['draft'],
        planKey: page.planKey,
        shown: shownOf(page.workout, draft),
        baseVersion: 0,
        device: 'phone',
      },
    })
    expect(cascadeApplied).toBe(true)
    expect(slot).toEqual(DAY(1))
    expect(await keys(a)).toEqual(['GPP-1-1 day 2', 'GPP-1-2 day 1'])
  })

  it('gives Today and Program its exercises and its minutes, a typed 57 included', async () => {
    const a = await athlete()
    const page = await open(a)
    const less = changed(page, planDraft(GYM_SETUP), { type: 'REMOVE', id: 'pull_up' })
    const seen = async () => {
      const today = (await a.me.query(api.scheduleOverrides.getTodayWorkout, { namesSlot: true }))!
      const calendar = (await a.me.query(api.workoutCalendar.getFullProgramCalendar, {}))!
      const card = Object.values(calendar.calendarData)
        .flatMap((day) => day.workouts)
        .find((workout) => workout.day === 1)!
      return [
        [countMainExercises(today.exercises), plannedMinutes(today)],
        [card.exerciseCount, plannedMinutes(card)],
      ]
    }
    const plain = minutesShown(page.workout, planDraft(GYM_SETUP))
    expect(await seen()).toEqual([
      [7, plain],
      [7, plain],
    ])
    const typed = atTime(page.workout, less, 57, true)
    expect(minutesShown(page.workout, typed)).toBe(57)
    await save(a, page, typed)
    const count = shownOf(page.workout, typed).length - 1
    expect(await seen()).toEqual([
      [count, 57],
      [count, 57],
    ])
  })

  it('shows a later week’s workout with the minutes a start now gives, on Program too', async () => {
    const a = await athlete()
    // The easy week: fewer sets than the first
    const easy = await a.t.run(async (ctx) => {
      const { _id, _creationTime, ...template } = (await ctx.db.get(a.ids.templates[0]))!
      return ctx.db.insert('program_templates', { ...template, week: 4 })
    })
    const calendar = (await a.me.query(api.workoutCalendar.getFullProgramCalendar, {}))!
    const card = Object.values(calendar.calendarData)
      .flatMap((day) => day.workouts)
      .find((workout) => workout.templateId === easy)!
    const page = await a.me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: easy,
      slot: { phase: 'GPP', week: 4, day: 1 },
    })
    expect(page!.scalingContext.templateWeek).toBe(1)
    expect(card.estimatedDurationMinutes).toBe(page!.estimatedDurationMinutes)
  })

  it('stays when the workout is discarded and goes when it is finished', async () => {
    const a = await athlete()
    const page = await open(a)
    const draft = changed(page, planDraft(GYM_SETUP), { type: 'REMOVE', id: 'pull_up' })
    const first = await startWith(a, page, draft)
    await a.me.mutation(api.gppWorkoutSessions.abandonSession, { sessionId: first.sessionId })
    expect((await open(a)).saved!.draft).toEqual(draft)
    const { sessionId } = await startWith(a, page, draft)
    await finish(a, sessionId, { goblet_squat: [[40, 8]] })
    expect(await drafts(a)).toEqual([])
  })

  it('shows a workout moved to another place on Today, Program and to the assistant', async () => {
    const a = await athlete()
    const page = await open(a, 1, HOME)
    await save(a, page, planDraft(HOME))
    const names = shownOf(page.workout, planDraft(HOME)).map((row) => row.slug)
    const today = (await a.me.query(api.scheduleOverrides.getTodayWorkout, { namesSlot: true }))!
    const calendar = (await a.me.query(api.workoutCalendar.getFullProgramCalendar, {}))!
    const card = Object.values(calendar.calendarData)
      .flatMap((day) => day.workouts)
      .find((workout) => workout.day === 1)!
    const day = await readDay(a)
    expect(today.exercises.map((row) => row.exercise!.slug)).toEqual(names)
    expect(today.equipmentSetup).toEqual(HOME)
    const minutes = minutesShown(page.workout, planDraft(HOME))
    expect([plannedMinutes(today), plannedMinutes(card), day.minutes]).toEqual([
      minutes,
      minutes,
      minutes,
    ])
    expect(day.equipment).toEqual({ setup: 'home', gear: ['dumbbell'] })
  })

  it('follows its workout when the training days change, and goes when that leaves the plan', async () => {
    const a = await athlete()
    await saved(a)
    const { draft } = await saved(a, 2)
    // Day 2's workout is now in day 1's place, and day 1's is in no slot
    await a.t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      const before = await loadProgramCompletion(ctx, program)
      const pick = { ...DAY(1), templateId: a.ids.templates[1] }
      const after = async () => ({
        ...before,
        slotHolding: (slot: { day: number }, id: string) =>
          slot.day === 1 && id === pick.templateId ? pick : undefined,
        slotsHolding: (id: string) => (id === pick.templateId ? [pick] : []),
      })
      await followWorkouts(ctx, program._id, before, after)
    })
    expect(await keys(a)).toEqual(['GPP-1-1 day 2'])
    expect((await drafts(a))[0].draft).toEqual(draft)
  })

  it('says a draft is gone, not newer, once the workout is finished', async () => {
    const a = await athlete()
    const page = await open(a)
    const draft = changed(page, planDraft(GYM_SETUP), { type: 'REMOVE', id: 'pull_up' })
    await save(a, page, draft)
    const { sessionId } = await startWith(a, page, draft)
    await finish(a, sessionId, { goblet_squat: [[40, 8]] })
    expect(await save(a, page, draft, 1)).toEqual({ saved: false, why: 'gone', version: 0 })
  })
})

const readDay = (a: Athlete, day = 1) =>
  a.t.query(internal.chatHands.readDay, { clerkId: 'clerk_load', slot: DAY(day) })

describe('doing a finished workout again', () => {
  it('opens on the plan each time, whatever a repeat changed', async () => {
    const a = await athlete()
    const plan = await open(a)
    expect(plan.isRepeat).toBe(false)
    await finish(a, (await startWith(a, plan, planDraft(GYM_SETUP))).sessionId, {
      goblet_squat: [[40, 8]],
    })
    const page = await open(a)
    expect(page).toMatchObject({ isRepeat: true, saved: null })
    const draft = changed(page, planDraft(GYM_SETUP), { type: 'REMOVE', id: 'pull_up' })
    const { sessionId } = await startWith(a, page, draft)
    const { rows, redo } = await sessionOf(a, sessionId)
    expect([redo, rows!.filter((row) => row.dropped).length]).toEqual([true, 1])
    await a.me.mutation(api.gppWorkoutSessions.abandonSession, { sessionId })
    // Changed and never started, or a save from before the finish that had no connection
    expect(await save(a, page, draft)).toEqual({ saved: false, why: 'gone', version: 0 })
    expect((await open(a)).saved).toBeNull()
    expect(await drafts(a)).toEqual([])
  })
})

describe('starting a workout another phone already started', () => {
  it('says whether it runs with the changes sent', async () => {
    const a = await athlete()
    const page = await open(a)
    const draft = changed(page, planDraft(GYM_SETUP), ...EDITS)
    const { sessionId, isAsSent } = await startWith(a, page, draft)
    expect(isAsSent).toBe(true)
    expect(await startWith(a, page, draft)).toMatchObject({ sessionId, isAsSent: true })
    for (const edit of [
      { type: 'REMOVE', id: 'pull_up' },
      { type: 'MOVE', id: 'reverse_lunge', by: 1 },
    ] as const) {
      const other = changed(page, draft, edit)
      expect(await startWith(a, page, other)).toMatchObject({ sessionId, isAsSent: false })
    }
  })
})

describe('an app from before rows could be left out', () => {
  it('cannot bring a lift the athlete took out back into the review', async () => {
    const a = await athlete()
    const page = await open(a)
    const draft = changed(page, planDraft(GYM_SETUP), { type: 'REMOVE', id: 'bench_press' })
    const { sessionId } = await startWith(a, page, draft)
    const { exercises } = await sessionOf(a, sessionId)
    // It lists every main row, the one left out last
    await a.me.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId,
      exercises,
      exerciseOrder: [2, 3, 4, 5, 6, 7, 1],
    })
    expect((await sessionOf(a, sessionId)).exerciseOrder).toEqual([2, 3, 4, 5, 6, 7])
    const review = await a.t.run(async (ctx) =>
      reviewedLifts(ctx, (await ctx.db.get(sessionId))!, await ctx.db.get(a.ids.templates[0]))
    )
    expect(review.map((lift) => lift.exerciseId)).not.toContain(a.ids.exerciseIds.bench_press)
  })
})

describe('the assistant', () => {
  it('reads the workout as the athlete changed it, and reorders it with their changes', async () => {
    const a = await athlete()
    const page = await open(a)
    const draft = changed(page, planDraft(GYM_SETUP), ...EDITS)
    await save(a, page, draft)
    const today = await a.t.query(internal.chatHands.readToday, { clerkId: 'clerk_load' })
    const day = await readDay(a)
    const slugs = shownOf(page.workout, draft).map((row) => row.slug)
    const slugOf = new Map(Object.entries(a.ids.exerciseIds).map(([slug, id]) => [id, slug]))
    const read = (rows: { exerciseId: Id<'exercises'> }[]) =>
      rows.map((row) => slugOf.get(row.exerciseId))
    expect(read([...today.warmup, ...today.main])).toEqual(slugs)
    expect(read([...day.warmup, ...day.main])).toEqual(slugs)
    expect([today.minutes, day.minutes]).toEqual(Array(2).fill(minutesShown(page.workout, draft)))
    const schedule = await a.t.query(internal.chatPlan.readSchedule, { clerkId: 'clerk_load' })
    expect(schedule.workouts.find((one) => one.slot?.day === 1)?.minutes).toBe(day.minutes)

    const exerciseOrder = day.main.map((row) => row.index).reverse()
    const ask = { clerkId: 'clerk_load', slot: DAY(1), exerciseOrder }
    const { version } = await a.t.query(internal.chatHands.previewReorder, ask)
    const done = await a.t.mutation(internal.chatHands.commitReorder, {
      ...ask,
      version: version!,
      accepted: true,
    })
    expect(done.written).toBe(true)
    expect(read((await readDay(a)).main)).toEqual(read(day.main).reverse())
    const again = await open(a)
    expect(again.saved).toMatchObject({ savedBy: 'assistant', planChanged: false })
    expect(shownOf(again.workout, again.saved!.draft).map((row) => row.slug)).toEqual([
      slugs[0],
      ...slugs.slice(1).reverse(),
    ])
    // What they changed is still changed
    expect(again.saved!.draft).toEqual({ ...draft, order: again.saved!.draft.order })
  })

  it('keeps the sets the athlete set when it saves an order on a plan that changed', async () => {
    const a = await athlete()
    const page = await open(a)
    const draft = changed(page, planDraft(GYM_SETUP), { type: 'SETS', id: 'pull_up', by: 1 })
    await save(a, page, draft)
    // As when the server's day is already in another training week
    const [stored] = await drafts(a)
    await a.t.run((ctx) => ctx.db.patch(stored._id, { planKey: 'another week' }))
    const exerciseOrder = (await readDay(a)).main.map((row) => row.index).reverse()
    const ask = { clerkId: 'clerk_load', slot: DAY(1), exerciseOrder }
    const { version } = await a.t.query(internal.chatHands.previewReorder, ask)
    await a.t.mutation(internal.chatHands.commitReorder, {
      ...ask,
      version: version!,
      accepted: true,
    })
    const [after] = await drafts(a)
    expect(after.draft.hand).toEqual(stored.draft.hand)
    expect(after.planKey).toBe('another week')
    expect(after.version).toBeGreaterThan(stored.version)
  })
})

describe('what the workout screen opens with and sends', () => {
  const plan = { phase: 'GPP' as const, week: 1, day: 1 }
  const planOrder = (a: Athlete, exerciseOrder: number[]) =>
    a.t.run(async (ctx) => {
      const program = (await ctx.db.query('user_programs').first())!
      await ctx.db.insert('user_schedule_overrides', {
        userId: program.userId,
        userProgramId: program._id,
        slotOverrides: [],
        createdAt: 0,
        updatedAt: 0,
        plannedOrders: [{ ...plan, templateId: a.ids.templates[0], exerciseOrder }],
      })
    })

  it('opens in the order the assistant set, and a reset gives the plan back everywhere', async () => {
    const a = await athlete()
    const before = await open(a)
    expect(before.first).toEqual(planDraft(GYM_SETUP))
    const main = before.places[0].plan.rows.filter((row) => row.kind !== 'warmup')
    const lead = before.places[0].plan.rows.length - main.length
    await planOrder(a, [lead + 1, lead])
    const page = await open(a)
    const ids = main.map((row) => row.id)
    expect(page.first.order).toEqual([ids[1], ids[0], ...ids.slice(2)])

    await save(a, page, planDraft(GYM_SETUP))
    expect((await open(a)).saved?.draft).toEqual(planDraft(GYM_SETUP))
    const today = await a.me.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today!.plannedOrder?.slice(0, 2)).toEqual([lead, lead + 1])
  })

  it('gives Today what a start of the changed workout sends', async () => {
    const a = await athlete()
    const page = await open(a)
    const draft = changed(page, page.first, ...EDITS)
    const { version } = await save(a, page, draft)
    const today = await a.me.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(today!.edited).toEqual({
      draft,
      planKey: page.planKey,
      shown: shownOf(page.workout, draft),
      baseVersion: version,
    })
  })

  it('reads any exercise for its How to page, at the dose of its row', async () => {
    const a = await athlete()
    const read = (slug: string, row?: string) =>
      a.me.query(api.workoutDrafts.howTo, {
        templateId: a.ids.templates[0],
        slot: plan,
        place: GYM_SETUP,
        slug,
        row,
      })
    const now = await a.me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: a.ids.templates[0],
      slot: plan,
    })
    const bench = now!.exercises.find((row) => row.exercise?.slug === 'bench_press')!
    expect(await read('bench_press', 'bench_press')).toMatchObject({
      scaledSets: bench.scaledSets,
      scaledReps: bench.scaledReps,
      exercise: { slug: 'bench_press' },
    })
    expect((await read('step_up', 'bench_press'))?.exercise?.slug).toBe('step_up')
    expect(await read('no_such_exercise')).toBeNull()
  })
})
