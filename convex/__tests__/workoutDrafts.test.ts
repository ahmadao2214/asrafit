/**
 * A workout an athlete changed before starting it: what the phone reads and
 * saves, what Start makes of it, and where the draft goes when the schedule
 * moves. The rules themselves are in lib/__tests__/workoutDraft.test.ts.
 */
import { api } from '../_generated/api'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'
import { applyWorkoutSwap } from '../scheduleOverrides'
import { athlete, finish, type Athlete } from '../../jest/athleteFixture'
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
    expect(await save(a, page, mine)).toEqual({ saved: true, version: 1 })
    const again = await open(a)
    expect(again.place).toEqual(HOME)
    expect(again.saved).toEqual({ draft: mine, version: 1, savedBy: 'phone', planChanged: false })
    const atGym = await open(a, 1, GYM_SETUP)
    expect(atGym.places.map((one) => one.place)).toEqual([GYM_SETUP, HOME])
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
    await save(a, page, one, 0, 'phone')
    expect(await save(a, page, two, 1, 'tablet')).toEqual({ saved: true, version: 2 })
    expect(await save(a, page, three, 1, 'phone')).toEqual({
      saved: false,
      why: 'newer draft',
      version: 2,
    })
    expect((await open(a)).saved!.draft).toEqual(two)
    // Its own late saves don't count against it
    expect(await save(a, page, three, 1, 'tablet')).toEqual({ saved: true, version: 3 })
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
})
