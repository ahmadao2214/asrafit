/**
 * One real schedule through every screen that shows a dose (#275): an
 * 8-week GPP phase (template weeks 1,2,2,2,3,3,3,4), two workouts a week,
 * each a warm-up and the goblet squat. Preview, start, the workout screen,
 * Today, the calendar, review and "last time" must agree on each week's
 * sets, and the deload must cut sets only.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api, internal } from '../_generated/api'
import { ALLOWED } from '../../jest/chatHandsFixture'
import { convexModules } from '../../jest/convexModules'
import type { Id } from '../_generated/dataModel'
import { EXERCISES } from '../seedData'
import { CURRENT_DOSE_VERSION, type AgeGroup } from '../intensityScaling'
import { loadProgramCompletion } from '../programCompletion'
import { mapUserWeekToTemplateWeek } from '../weekMapping'

const modules = convexModules()

// The calendar warns about the SPP and SSP workouts this fixture leaves out
let warn: jest.SpyInstance
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => warn.mockRestore())
const DAY = 86_400_000
const WEEKS_PER_PHASE = 8
const GOBLET = EXERCISES.find((e) => e.slug === 'goblet_squat')!
const STRETCH = EXERCISES.find((e) => e.slug === 'dead_bug')!

/** Goblet squat sets by template week, for C1 GPP (see weeklySets.test.ts). */
const TRAINED_SETS = [4, 5, 6, 4]
const NOVICE_SETS = [2, 3, 3, 2]

/** The athlete's local date, YYYY-MM-DD, as the app sends it. */
const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/**
 * A program whose calendar puts today in `currentWeek`: it starts that many
 * weeks ago on today's weekday, and trains on today's weekday and three days
 * later. Without it the program starts 60 days ago on default training days.
 */
type Calendar = { weeksPerPhase: number; currentWeek: number }

async function setup(
  athlete: { yearsOfExperience: number; ageGroup: AgeGroup; answeredAt?: number },
  calendar?: Calendar
) {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const midnight = new Date()
    midnight.setHours(0, 0, 0, 0)
    const start = calendar
      ? new Date(
          midnight.getFullYear(),
          midnight.getMonth(),
          midnight.getDate() - (calendar.currentWeek - 1) * 7
        ).getTime()
      : now - 60 * DAY
    const weekday = midnight.getDay()
    const userId = await ctx.db.insert('users', {
      email: 'w@example.com',
      name: 'W',
      clerkId: 'clerk_weeks',
      assistantAccess: ALLOWED,
      role: 'client',
      createdAt: now,
      intakeCompletedAt: now,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Soccer', gppCategoryId: 1 })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: athlete.yearsOfExperience,
      preferredTrainingDaysPerWeek: 2,
      ...(calendar ? { selectedTrainingDays: [weekday, (weekday + 3) % 7] } : {}),
      assignedGppCategoryId: 1,
      assignedSkillLevel: 'Moderate',
      ageGroup: athlete.ageGroup,
      intakeType: 'initial',
      completedAt: athlete.answeredAt ?? now,
    })
    const programId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 1,
      skillLevel: 'Moderate',
      ageGroup: athlete.ageGroup,
      currentPhase: 'GPP',
      currentWeek: calendar?.currentWeek ?? 1,
      currentDay: 1,
      weeksPerPhase: calendar?.weeksPerPhase ?? WEEKS_PER_PHASE,
      phaseStartDate: start,
      createdAt: start,
      updatedAt: now,
    })
    const gobletId = await ctx.db.insert('exercises', {
      name: GOBLET.name,
      slug: GOBLET.slug,
      tags: GOBLET.tags,
      equipment: GOBLET.equipment,
    })
    const warmupId = await ctx.db.insert('exercises', {
      name: STRETCH.name,
      slug: STRETCH.slug,
      tags: STRETCH.tags,
    })
    const templates: Record<string, Id<'program_templates'>> = {}
    for (let week = 1; week <= 4; week++) {
      for (let day = 1; day <= 2; day++) {
        templates[`W${week}D${day}`] = await ctx.db.insert('program_templates', {
          gppCategoryId: 1,
          phase: 'GPP',
          skillLevel: 'Moderate',
          week,
          day,
          name: day === 1 ? 'Lower Body Foundation' : 'Lower Body Strength',
          estimatedDurationMinutes: 30,
          exercises: [
            {
              exerciseId: warmupId,
              sets: 2,
              reps: '8',
              restSeconds: 0,
              orderIndex: 0,
              section: 'warmup' as const,
            },
            {
              exerciseId: gobletId,
              sets: 3,
              reps: '10',
              restSeconds: 60,
              orderIndex: 1,
              section: 'main' as const,
            },
          ],
        })
      }
    }
    return { userId, programId, templates, gobletId, warmupId, start }
  })
  const asAthlete = t.withIdentity({ subject: 'clerk_weeks', email: 'w@example.com' })
  return { t, ids, asAthlete }
}

type Setup = Awaited<ReturnType<typeof setup>>

const gobletSets = (exercises: { exercise?: { slug?: string } | null; scaledSets?: number }[]) =>
  exercises.find((e) => e.exercise?.slug === 'goblet_squat')?.scaledSets

/** Start a workout, check every open-workout screen, then finish it with every set logged. */
async function doWorkout(
  { t, ids, asAthlete }: Setup,
  templateId: Id<'program_templates'>,
  at: number
) {
  const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, { templateId })
  const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
    templateId,
    skipCascade: true,
  })
  const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
  const today = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
  const reopened = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, { templateId })
  const session = (await t.run((ctx) => ctx.db.get(sessionId)))!

  await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
    sessionId,
    exercises: session.exercises.map((record) => ({
      ...record,
      completed: true,
      sets: record.sets.map(() => ({ completed: true, skipped: false, repsCompleted: 10 })),
    })),
  })
  // Program order: each finished workout a minute after the last
  await t.run((ctx) => ctx.db.patch(sessionId, { completedAt: at }))
  const review = await asAthlete.query(api.gppWorkoutSessions.getCompletedSessionReview, {
    sessionId,
  })
  const lastTime = await asAthlete.query(
    api.gppWorkoutSessions.getLastCompletedSessionForTemplate,
    { templateId }
  )
  const reviewed = (r: typeof review | typeof lastTime) =>
    r?.exercises.find((e) => e.exerciseId === ids.gobletId)?.prescribedSets

  return {
    savedWeek: session.scalingSnapshot?.templateWeek,
    minutes: preview!.estimatedDurationMinutes,
    sets: {
      preview: gobletSets(preview!.exercises),
      allocated: session.exercises[1].sets.length,
      execute: gobletSets(execute!.template!.exercises),
      executeLogged: execute!.exercises[1].sets.length,
      today: gobletSets(today!.exercises),
      reopened: gobletSets(reopened!.exercises),
      review: reviewed(review),
      lastTime: reviewed(lastTime),
    },
    unchanged: {
      warmup: preview!.exercises[0].scaledSets,
      reps: preview!.exercises[1].scaledReps,
      rest: preview!.exercises[1].scaledRestSeconds,
      rpe: preview!.exercises[1].rpeTarget,
    },
  }
}

describe('an 8-week phase, week by week', () => {
  it('every screen shows the week of the slot, and the deload cuts sets only', async () => {
    const athlete = await setup({ yearsOfExperience: 3, ageGroup: '18-35' })
    const calendar = await athlete.asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const cards = Object.values(calendar!.calendarData).flatMap((d) => d.workouts)
    const card = (week: number, day: number) =>
      cards.find((c) => c.phase === 'GPP' && c.week === week && c.day === day)!

    const seen: string[] = []
    const unchanged = new Set<string>()
    let at = Date.now()
    for (let week = 1; week <= WEEKS_PER_PHASE; week++) {
      const templateWeek = mapUserWeekToTemplateWeek(week, WEEKS_PER_PHASE)
      for (let day = 1; day <= 2; day++) {
        const name = `W${templateWeek}D${day}`
        const result = await doWorkout(athlete, athlete.ids.templates[name], (at += 60_000))
        const expected = TRAINED_SETS[templateWeek - 1]
        expect({ week, day, savedWeek: result.savedWeek, sets: result.sets }).toEqual({
          week,
          day,
          savedWeek: templateWeek,
          sets: {
            preview: expected,
            allocated: expected,
            execute: expected,
            executeLogged: expected,
            today: expected,
            reopened: expected,
            review: expected,
            lastTime: expected,
          },
        })
        // The calendar's card for this slot shows the same workout length
        expect({ week, day, minutes: card(week, day).estimatedDurationMinutes }).toEqual({
          week,
          day,
          minutes: result.minutes,
        })
        unchanged.add(JSON.stringify(result.unchanged))
        seen.push(`${name}:${result.sets.preview}`)
      }
    }
    expect(seen).toEqual([
      'W1D1:4', 'W1D2:4',
      'W2D1:5', 'W2D2:5', 'W2D1:5', 'W2D2:5', 'W2D1:5', 'W2D2:5',
      'W3D1:6', 'W3D2:6', 'W3D1:6', 'W3D2:6', 'W3D1:6', 'W3D2:6',
      'W4D1:4', 'W4D2:4',
    ]) // prettier-ignore
    // Warm-up sets, reps, rest and effort are the same in every week
    expect([...unchanged]).toHaveLength(1)
    // The deload card is shorter than the peak card before it
    expect(card(8, 1).estimatedDurationMinutes).toBeLessThan(card(7, 1).estimatedDurationMinutes)
  })
})

describe('training years count from the intake answer', () => {
  const firstDose = async (answeredAt: number) => {
    const { t, ids, asAthlete } = await setup({
      yearsOfExperience: 1,
      ageGroup: '14-17',
      answeredAt,
    })
    // A check-in copies the old answer under a new date; it must not restart the clock
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...answer } = (await ctx.db.query('intake_responses').first())!
      await ctx.db.insert('intake_responses', {
        ...answer,
        intakeType: 'reassessment',
        completedPhase: 'SSP',
        completedAt: Date.now(),
      })
    })
    const templateId = ids.templates.W1D1
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId,
    })
    const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
      skipCascade: true,
    })
    const session = (await t.run((ctx) => ctx.db.get(sessionId)))!
    return [
      gobletSets(preview!.exercises),
      session.exercises[1].sets.length,
      session.scalingSnapshot?.yearsOfExperience,
    ]
  }

  it('a 14–17 athlete leaves the lighter start a year after answering', async () => {
    expect(await firstDose(Date.now() - 300 * DAY)).toEqual([1, 1, 1])
    expect(await firstDose(Date.now() - 370 * DAY)).toEqual([TRAINED_SETS[0], TRAINED_SETS[0], 2])
  })
})

describe('the week follows the scheduled occurrence', () => {
  it('a workout moved into another week gets that week; the calendar prices each card by its slot', async () => {
    const athlete = await setup({ yearsOfExperience: 3, ageGroup: '18-35' })
    const { t, ids, asAthlete } = athlete
    // The deload workout swapped into week 5 (peak), week 5's into week 8
    await t.run((ctx) =>
      ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.programId,
        slotOverrides: [
          { phase: 'GPP', week: 5, day: 1, templateId: ids.templates.W4D1 },
          { phase: 'GPP', week: 8, day: 1, templateId: ids.templates.W3D1 },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    )
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates.W4D1,
    })
    expect(gobletSets(preview!.exercises)).toBe(TRAINED_SETS[2])
    expect(preview!.scalingContext.templateWeek).toBe(3)
    // Its heading names the week it is scheduled in, not the template's week 4
    expect(preview!.scheduledWeek).toBe(5)

    const calendar = await asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const cards = Object.values(calendar!.calendarData).flatMap((d) => d.workouts)
    const card = (week: number) =>
      cards.find((c) => c.phase === 'GPP' && c.week === week && c.day === 1)!
    // W3D1 sits in weeks 6 and 7 (peak) and week 8 (deload): one workout, two lengths
    expect(card(8).templateId).toBe(String(ids.templates.W3D1))
    expect(card(6).templateId).toBe(String(ids.templates.W3D1))
    expect(card(8).estimatedDurationMinutes).toBeLessThan(card(6).estimatedDurationMinutes)
    // W4D1 in week 5 is priced as a peak workout
    expect(card(5).estimatedDurationMinutes).toBe(card(6).estimatedDurationMinutes)
  })

  it('a started workout keeps its sets when the schedule changes afterwards', async () => {
    const { t, ids, asAthlete } = await setup({ yearsOfExperience: 3, ageGroup: '18-35' })
    const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W4D1,
      skipCascade: true,
    })
    // Started as the deload, then moved into a peak week
    await t.run((ctx) =>
      ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.programId,
        slotOverrides: [
          { phase: 'GPP', week: 5, day: 1, templateId: ids.templates.W4D1 },
          { phase: 'GPP', week: 8, day: 1, templateId: ids.templates.W3D1 },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    )
    const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates.W4D1,
    })
    const today = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    expect([
      gobletSets(execute!.template!.exercises),
      execute!.exercises[1].sets.length,
      gobletSets(preview!.exercises),
      gobletSets(today!.exercises),
    ]).toEqual([4, 4, 4, 4])
  })

  it('a workout opened before weeks were saved keeps its full sets on every screen', async () => {
    const { t, ids, asAthlete } = await setup({ yearsOfExperience: 3, ageGroup: '18-35' })
    // An open deload workout from the build before this one: version 2, no week
    const sessionId = await t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: ids.templates.W4D1,
        userProgramId: ids.programId,
        startedAt: Date.now(),
        status: 'in_progress',
        exercises: [
          { exerciseId: ids.warmupId, sets: 2 },
          { exerciseId: ids.gobletId, sets: 6 },
        ].map(({ exerciseId, sets }) => ({
          exerciseId,
          completed: false,
          skipped: false,
          sets: Array.from({ length: sets }, () => ({ completed: false, skipped: false })),
        })),
        scalingSnapshot: {
          categoryId: 1,
          phase: 'GPP',
          ageGroup: '18-35',
          yearsOfExperience: 3,
          doseVersion: CURRENT_DOSE_VERSION,
        },
      })
    )
    const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates.W4D1,
    })
    const today = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    expect([
      gobletSets(execute!.template!.exercises),
      execute!.exercises[1].sets.length,
      gobletSets(preview!.exercises),
      gobletSets(today!.exercises),
    ]).toEqual([6, 6, 6, 6])
  })
})

describe('one year of training and 36+', () => {
  async function weekSetsFor(athlete: { yearsOfExperience: number; ageGroup: '18-35' | '36+' }) {
    const { asAthlete, ids } = await setup(athlete)
    const out: number[] = []
    for (const name of ['W1D1', 'W2D1', 'W3D1', 'W4D1']) {
      const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
        templateId: ids.templates[name],
      })
      out.push(gobletSets(preview!.exercises)!)
    }
    return out
  }

  it('one year gets the novice weeks, 36+ the 18-35 weeks', async () => {
    const novice = await weekSetsFor({ yearsOfExperience: 0, ageGroup: '18-35' })
    expect(novice).toEqual(NOVICE_SETS)
    expect(await weekSetsFor({ yearsOfExperience: 1, ageGroup: '36+' })).toEqual(novice)
    expect(await weekSetsFor({ yearsOfExperience: 3, ageGroup: '36+' })).toEqual(TRAINED_SETS)
  })
})

/** A finished session, as the workout screen saves one, with every set logged. */
async function finished(
  { t, ids }: Setup,
  name: string,
  at: number,
  snapshot: { templateWeek?: number; sets: number } = { sets: 6 }
) {
  return t.run((ctx) =>
    ctx.db.insert('gpp_workout_sessions', {
      userId: ids.userId,
      templateId: ids.templates[name],
      userProgramId: ids.programId,
      startedAt: at - 60_000,
      completedAt: at,
      status: 'completed',
      exercises: [
        { exerciseId: ids.warmupId, sets: 2 },
        { exerciseId: ids.gobletId, sets: snapshot.sets },
      ].map(({ exerciseId, sets }) => ({
        exerciseId,
        completed: true,
        skipped: false,
        sets: Array.from({ length: sets }, () => ({ completed: true, skipped: false })),
      })),
      scalingSnapshot: {
        categoryId: 1,
        phase: 'GPP',
        ageGroup: '18-35',
        yearsOfExperience: 3,
        doseVersion: CURRENT_DOSE_VERSION,
        ...(snapshot.templateWeek ? { templateWeek: snapshot.templateWeek } : {}),
      },
      templateSnapshot: { name, phase: 'GPP', week: 1, day: 1, workoutDate: at },
    })
  )
}

describe('Start, preview and Today share one plan (Astra review)', () => {
  it('a later workout picked as today lands in this week: all three show the sets Start gives', async () => {
    const athlete = await setup(
      { yearsOfExperience: 3, ageGroup: '18-35' },
      { weeksPerPhase: 4, currentWeek: 3 }
    )
    const { t, ids, asAthlete } = athlete
    let at = ids.start
    for (const name of ['W1D1', 'W1D2', 'W2D1', 'W2D2']) await finished(athlete, name, (at += DAY))
    const day = { today: isoDay(new Date()) }

    // In week 3 the athlete picks the deload workout (week 4) for today
    await asAthlete.mutation(api.scheduleOverrides.setTodayFocus, {
      templateId: ids.templates.W4D1,
    })
    const today = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, day)
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates.W4D1,
      ...day,
    })
    // The normal Start path: it cascades the workout into today's week-3 slot
    const started = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W4D1,
      ...day,
    })
    const session = (await t.run((ctx) => ctx.db.get(started.sessionId)))!
    expect({
      cascade: started.cascadeApplied,
      today: today?._id === ids.templates.W4D1 ? gobletSets(today.exercises) : 'not focus',
      preview: gobletSets(preview!.exercises),
      allocated: session.exercises[1].sets.length,
      savedWeek: session.scalingSnapshot?.templateWeek,
    }).toEqual({ cascade: true, today: 6, preview: 6, allocated: 6, savedWeek: 3 })
  })

  async function staleSwap(currentWeek: number) {
    const athlete = await setup(
      { yearsOfExperience: 1, ageGroup: '18-35' },
      { weeksPerPhase: 4, currentWeek }
    )
    const { t, ids } = athlete
    const { W1D1: first, W1D2: second } = ids.templates
    await t.run(async (ctx) => {
      const exerciseId = await ctx.db.insert('exercises', {
        slug: 'depth_jump',
        name: 'Depth Jump',
        tags: [],
      })
      for (const id of currentWeek === 1 ? [second] : [first, second]) {
        const [warmup, main] = (await ctx.db.get(id))!.exercises
        await ctx.db.patch(id, { exercises: [warmup, { ...main, exerciseId }] })
      }
      await ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.programId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        slotOverrides: [
          { phase: 'GPP', week: 1, day: 1, templateId: second },
          { phase: 'GPP', week: 1, day: 2, templateId: first },
        ],
      })
    })
    return athlete
  }

  it('credits the occurrence Start selected when a stale swap falls back to a repeated workout', async () => {
    const athlete = await staleSwap(1)
    const { ids, asAthlete, t } = athlete
    await doWorkout(athlete, ids.templates.W1D1, Date.now())
    const credit = () =>
      t.run(async (ctx) => {
        const completion = await loadProgramCompletion(ctx, (await ctx.db.get(ids.programId))!)
        return completion.currentWeekSlots.map(completion.isSlotDone)
      })
    expect(await credit()).toEqual([true, false])
    await t.run((ctx) =>
      ctx.db.insert('exercises', { slug: 'box_jump', name: 'Box Jump', tags: [] })
    )
    expect(await credit()).toEqual([true, false])
    expect((await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {}))?._id).toBe(
      ids.templates.W1D1
    )
  })

  it('keeps a past swap and its legacy credit when a later week shifts', async () => {
    const athlete = await staleSwap(2)
    const { t, ids, asAthlete } = athlete
    await finished(athlete, 'W1D1', ids.start + DAY)
    const started = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W2D2,
      today: isoDay(new Date()),
    })
    expect(started.cascadeApplied).toBe(true)
    const saved = await t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
    expect(saved!.slotOverrides.filter((o) => o.week === 1).map((o) => o.templateId)).toEqual([
      ids.templates.W1D2,
      ids.templates.W1D1,
    ])
  })

  it('a workout deleted from the schedule leaves its default in the shift (regression)', async () => {
    const { t, ids, asAthlete } = await setup(
      { yearsOfExperience: 3, ageGroup: '18-35' },
      { weeksPerPhase: 4, currentWeek: 1 }
    )
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...copy } = (await ctx.db.get(ids.templates.W1D2))!
      const gone = await ctx.db.insert('program_templates', { ...copy, week: 9 })
      await ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.programId,
        slotOverrides: [{ phase: 'GPP', week: 1, day: 2, templateId: gone }],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
      await ctx.db.delete(gone)
    })
    // The calendar shows that default too, not an empty day
    const calendar = await asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const cards = Object.values(calendar!.calendarData).flatMap((day) => day.workouts)
    expect(cards.find((c) => c.phase === 'GPP' && c.week === 1 && c.day === 2)?.templateId).toBe(
      ids.templates.W1D2
    )
    await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W2D2,
      today: isoDay(new Date()),
    })
    const saved = await t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
    // Today takes it, the rest move down one slot, and none is lost or doubled
    expect(
      Object.fromEntries(saved!.slotOverrides.map((o) => [`W${o.week}D${o.day}`, o.templateId]))
    ).toEqual({
      W1D1: ids.templates.W2D2,
      W1D2: ids.templates.W1D1,
      W2D1: ids.templates.W1D2,
      W2D2: ids.templates.W2D1,
    })
  })

  it('a swap made at an earlier level survives the shift and shows on the calendar (regression)', async () => {
    const { t, ids, asAthlete } = await setup(
      { yearsOfExperience: 3, ageGroup: '18-35' },
      { weeksPerPhase: 4, currentWeek: 1 }
    )
    // Two workouts swapped before the athlete changed level: these two keep
    // the level they had then, and the program's own templates are the new one's
    const [oldD1, oldD2] = await t.run(async (ctx) => {
      const copyOf = async (name: string) => {
        const { _id, _creationTime, ...copy } = (await ctx.db.get(ids.templates[name]))!
        return ctx.db.insert('program_templates', { ...copy, skillLevel: 'Novice' })
      }
      const olds = [await copyOf('W1D1'), await copyOf('W1D2')]
      await ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.programId,
        slotOverrides: [
          { phase: 'GPP', week: 1, day: 1, templateId: olds[1] },
          { phase: 'GPP', week: 1, day: 2, templateId: olds[0] },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
      return olds
    })
    const weekOne = async () => {
      const calendar = await asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
      return Object.values(calendar!.calendarData)
        .flatMap((day) => day.workouts)
        .filter((card) => card.phase === 'GPP' && card.week === 1)
        .map((card) => card.templateId)
    }
    expect(await weekOne()).toEqual([oldD2, oldD1])

    await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W2D1,
      today: isoDay(new Date()),
    })
    const saved = await t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
    expect(
      Object.fromEntries(saved!.slotOverrides.map((o) => [`W${o.week}D${o.day}`, o.templateId]))
    ).toEqual({ W1D1: ids.templates.W2D1, W1D2: oldD2, W2D1: oldD1 })
  })

  it('a Redo takes the latest week due, not a later open repeat', async () => {
    const athlete = await setup(
      { yearsOfExperience: 3, ageGroup: '18-35' },
      { weeksPerPhase: 8, currentWeek: 7 }
    )
    const { t, ids, asAthlete } = athlete
    // W3D1 runs in weeks 5-7 and is held again in week 8 (the deload week)
    await t.run((ctx) =>
      ctx.db.insert('user_schedule_overrides', {
        userId: ids.userId,
        userProgramId: ids.programId,
        slotOverrides: [{ phase: 'GPP', week: 8, day: 1, templateId: ids.templates.W3D1 }],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    )
    let at = ids.start
    for (const name of ['W1D1', 'W2D1', 'W2D1', 'W2D1', 'W3D1', 'W3D1', 'W3D1'])
      await finished(athlete, name, (at += DAY))
    const day = { today: isoDay(new Date()) }

    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates.W3D1,
      ...day,
    })
    const started = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W3D1,
      ...day,
    })
    const session = (await t.run((ctx) => ctx.db.get(started.sessionId)))!
    expect({
      redo: session.redo,
      preview: gobletSets(preview!.exercises),
      allocated: session.exercises[1].sets.length,
      savedWeek: session.scalingSnapshot?.templateWeek,
    }).toEqual({ redo: true, preview: 6, allocated: 6, savedWeek: 3 })
  })
})

describe('a started or finished workout keeps its own dose (Astra review)', () => {
  it("the calendar prices an open or finished workout's own card at its session's dose", async () => {
    const athlete = await setup({ yearsOfExperience: 3, ageGroup: '18-35' })
    const { t, ids, asAthlete } = athlete
    // W1D1 finished before weeks were saved: the full 6 sets, not week 1's 4
    await finished(athlete, 'W1D1', ids.start + DAY)
    // The deload workout open from before weeks were saved: 6 sets, not 4
    await t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: ids.templates.W4D1,
        userProgramId: ids.programId,
        startedAt: Date.now(),
        status: 'in_progress',
        exercises: [],
        scalingSnapshot: {
          categoryId: 1,
          phase: 'GPP',
          ageGroup: '18-35',
          yearsOfExperience: 3,
          doseVersion: CURRENT_DOSE_VERSION,
        },
      })
    )
    const calendar = await asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const cards = Object.values(calendar!.calendarData).flatMap((d) => d.workouts)
    const minutes = (week: number, day: number) =>
      cards.find((c) => c.phase === 'GPP' && c.week === week && c.day === day)!
        .estimatedDurationMinutes
    // Week 5 runs W3D1 at the peak: the full 6 sets, the same as both sessions
    expect({ finished: minutes(1, 1), open: minutes(8, 1) }).toEqual({
      finished: minutes(5, 1),
      open: minutes(5, 1),
    })
    // A workout not started keeps its slot's week: week 1's second day is lighter
    expect(minutes(1, 2)).toBeLessThan(minutes(5, 2))
  })

  it('an open workout reads its own week, whatever today is (regression)', async () => {
    const { ids, asAthlete } = await setup(
      { yearsOfExperience: 3, ageGroup: '18-35' },
      { weeksPerPhase: 4, currentWeek: 3 }
    )
    await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W4D1,
      skipCascade: true,
    })
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates.W4D1,
      today: isoDay(new Date()),
    })
    expect({ week: preview!.scheduledWeek, sets: gobletSets(preview!.exercises) }).toEqual({
      week: 4,
      sets: 4,
    })
  })

  it.each([false, true])(
    'credits the confirmed chat destination before any earlier repeats (reverse: %s)',
    async (reverse) => {
      const { t, ids, asAthlete } = await setup(
        { yearsOfExperience: 3, ageGroup: '18-35' },
        { weeksPerPhase: 8, currentWeek: 2 }
      )
      const templateId = ids.templates.W2D1
      const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
        templateId,
        skipCascade: true,
      })
      const before = (await t.run((ctx) => ctx.db.get(sessionId)))!
      const source = { phase: 'GPP' as const, week: 2, day: 1 }
      const destination = { phase: 'GPP' as const, week: 5, day: 2 }
      // Moving a separate repeat afterwards must leave this session on Week 5.
      for (const [from, to] of [
        [source, destination],
        [
          { ...source, week: 4 },
          { ...destination, week: 6 },
        ],
      ]) {
        const swap = {
          clerkId: 'clerk_weeks',
          slotA: reverse ? to : from,
          slotB: reverse ? from : to,
        }
        const preview = await t.query(internal.chatHands.previewSwap, swap)
        const result = await t.mutation(internal.chatHands.commitSwap, {
          ...swap,
          version: preview.version!,
          accepted: true,
        })
        expect(result.written).toBe(true)
      }
      const detail = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
        templateId,
      })
      await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
        sessionId,
        exercises: before.exercises.map((record) => ({
          ...record,
          completed: true,
          sets: record.sets.map(() => ({ completed: true, skipped: false, repsCompleted: 10 })),
        })),
      })
      const slots = await t.run(async (ctx) => {
        const completion = await loadProgramCompletion(ctx, (await ctx.db.get(ids.programId))!)
        return [source, { ...source, week: 3 }, destination].map((slot) => [
          completion.workoutAt(slot)?._id,
          completion.sessionFor(slot)?._id ?? null,
        ])
      })
      expect(slots).toEqual([
        [ids.templates.W3D2, null],
        [templateId, null],
        [templateId, sessionId],
      ])
      expect(detail?.scheduledWeek).toBe(5)
      expect(gobletSets(detail!.exercises)).toBe(before.exercises[1].sets.length)
      const after = (await t.run((ctx) => ctx.db.get(sessionId)))!
      expect(after.scalingSnapshot).toEqual({ ...before.scalingSnapshot, slotKey: 'GPP-5-2' })
    }
  )

  it('every repeat of an open workout is in progress, as the move lock treats it', async () => {
    const { ids, asAthlete } = await setup(
      { yearsOfExperience: 3, ageGroup: '18-35' },
      { weeksPerPhase: 8, currentWeek: 5 }
    )
    await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W3D1,
      skipCascade: true,
    })
    const calendar = await asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const open = Object.values(calendar!.calendarData)
      .flatMap((day) => day.workouts)
      .filter((card) => card.isInProgress)
    // Program can't offer a move that the mutation refuses
    expect(open.map((card) => `W${card.week}D${card.day}`)).toEqual(['W5D1', 'W6D1', 'W7D1'])
  })

  it('an open session from before snapshots previews at its old dose, as Execute shows it', async () => {
    const { t, ids, asAthlete } = await setup({ yearsOfExperience: 3, ageGroup: '18-35' })
    const sessionId = await t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: ids.userId,
        templateId: ids.templates.W3D1,
        userProgramId: ids.programId,
        startedAt: Date.now(),
        status: 'in_progress',
        targetIntensity: 'Moderate',
        exercises: [],
      })
    )
    const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: ids.templates.W3D1,
    })
    const today = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    expect(gobletSets(preview!.exercises)).toBe(gobletSets(execute!.template!.exercises))
    expect(gobletSets(preview!.exercises)).toBe(gobletSets(today!.exercises))
    expect(gobletSets(preview!.exercises)).not.toBe(TRAINED_SETS[2])
  })
})

describe('what the athlete actually trains', () => {
  async function withLifts(slugs: string[], alternatives: string[] = []) {
    const fixture = await setup(
      { yearsOfExperience: 1, ageGroup: '18-35' },
      { weeksPerPhase: 4, currentWeek: 3 }
    )
    const { t, ids } = fixture
    const templateId = ids.templates.W3D1
    const lifts = await t.run(async (ctx) => {
      const catalog: Record<string, Id<'exercises'>> = {}
      for (const slug of [...slugs, ...alternatives]) {
        const exercise = EXERCISES.find((e) => e.slug === slug)!
        catalog[slug] = await ctx.db.insert('exercises', {
          slug,
          name: exercise.name,
          instructions: 'Cues for ' + slug,
          tags: exercise.tags,
          equipment: exercise.equipment,
          progressions: exercise.progressions,
        })
      }
      const [warmup, row] = (await ctx.db.get(templateId))!.exercises
      await ctx.db.patch(templateId, {
        exercises: [
          warmup,
          ...slugs.map((slug, i) => ({ ...row, exerciseId: catalog[slug], orderIndex: i + 1 })),
        ],
      })
      return catalog
    })
    return { ...fixture, templateId, lifts }
  }

  it('uses one step of the progression for cues, dose, allocation, resume and both reviews', async () => {
    const { t, asAthlete, templateId, lifts } = await withLifts(
      ['plank_shoulder_taps', 'push_up'],
      ['plank', 'knee_plank', 'incline_push_up']
    )
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId,
    })
    // Weeks 1 and 2 were missed, so the workout is picked
    await asAthlete.mutation(api.scheduleOverrides.setTodayFocus, { templateId })
    const today = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
      skipCascade: true,
    })
    // A catalog edit after start cannot silently change the athlete's movement.
    await t.run((ctx) =>
      ctx.db.patch(lifts.plank_shoulder_taps, { progressions: { easier: 'knee_plank' } })
    )
    const resume = await asAthlete.mutation(api.gppWorkoutSessions.startSession, { templateId })
    expect(resume.sessionId).toBe(sessionId)
    const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    const open = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    const detail = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, { templateId })
    for (const workout of [preview, today, execute!.template, open, detail]) {
      expect(workout!.exercises[1]).toMatchObject({
        exerciseId: lifts.plank,
        exercise: { slug: 'plank', name: 'Plank', instructions: 'Cues for plank' },
        scaledSets: 3,
        scaledReps: '30s',
        substitutedExerciseSlug: 'plank',
      })
      expect(workout!.exercises[2]).toMatchObject({
        exerciseId: lifts.incline_push_up,
        exercise: { name: 'Incline Push-Up' },
      })
    }
    expect(execute!.exercises[1].exerciseId).toBe(lifts.plank)
    const saved = (await t.run((ctx) => ctx.db.get(sessionId)))!
    expect(saved.exercises[1].exerciseId).toBe(lifts.plank)
    expect(saved.exercises[1].sets).toHaveLength(3)
    await asAthlete.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId,
      exercises: saved.exercises.map((record, i) => ({
        ...record,
        completed: true,
        skipped: i === 0,
        sets: record.sets.map(() => ({
          completed: i > 0,
          skipped: i === 0,
          ...(i === 1 ? { durationSeconds: 30 } : { repsCompleted: 8 }),
        })),
      })),
    })
    const review = await asAthlete.query(api.gppWorkoutSessions.getCompletedSessionReview, {
      sessionId,
    })
    const last = await asAthlete.query(api.gppWorkoutSessions.getLastCompletedSessionForTemplate, {
      templateId,
    })
    for (const result of [review, last]) {
      expect(result!.exercises[0]).toMatchObject({
        exerciseId: lifts.plank,
        exerciseName: 'Plank',
        prescribedReps: '30s',
        prescribedSets: 3,
      })
      expect(result!.exercises[0].sets[0].durationSeconds).toBe(30)
    }
  })

  it('keeps warm-up rows unchanged even when the same main exercise is replaced', async () => {
    const { t, asAthlete, templateId, lifts } = await withLifts(['plank'], ['knee_plank'])
    await t.run(async (ctx) => {
      const [warmup, main] = (await ctx.db.get(templateId))!.exercises
      await ctx.db.patch(templateId, { exercises: [{ ...warmup, exerciseId: lifts.plank }, main] })
    })
    const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
    })
    const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    expect(execute!.template!.exercises.map((row) => row.exercise?.slug)).toEqual([
      'plank',
      'knee_plank',
    ])
  })

  it('matches two occurrences of one source lift without losing the second log on resume', async () => {
    const { t, asAthlete, templateId, lifts } = await withLifts(['plank'], ['knee_plank'])
    await t.run(async (ctx) => {
      const [warmup, main] = (await ctx.db.get(templateId))!.exercises
      await ctx.db.patch(templateId, { exercises: [warmup, main, { ...main, orderIndex: 2 }] })
    })
    const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
    })
    const saved = (await t.run((ctx) => ctx.db.get(sessionId)))!
    expect(saved.exercises.slice(1).map((e) => e.exerciseId)).toEqual([
      lifts.knee_plank,
      lifts.plank,
    ])
    saved.exercises[2].sets[0] = { completed: true, skipped: false, durationSeconds: 21 }
    await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, {
      sessionId,
      exercises: saved.exercises,
    })
    const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    expect(execute!.exercises.slice(1).map((e) => e.exerciseId)).toEqual([
      lifts.knee_plank,
      lifts.plank,
    ])
    expect(execute!.exercises[2].sets[0]).toMatchObject({ completed: true, durationSeconds: 21 })
  })

  it('keeps separate logs when a repeated restricted lift has only one safe replacement', async () => {
    const { t, ids, asAthlete, templateId, lifts } = await withLifts(
      ['weighted_pull_up', 'weighted_pull_up'],
      ['assisted_pull_up']
    )
    await t.run(async (ctx) => {
      await ctx.db.patch(ids.programId, { skillLevel: 'Novice' })
      await ctx.db.patch(templateId, { skillLevel: 'Novice' })
    })
    const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
    })
    const { exercises } = (await t.run((ctx) => ctx.db.get(sessionId)))!
    expect(exercises.slice(1).map((e) => e.exerciseId)).toEqual([
      lifts.assisted_pull_up,
      lifts.assisted_pull_up,
    ])
    exercises[2].sets[0] = { completed: true, skipped: false, repsCompleted: 6 }
    await asAthlete.mutation(api.gppWorkoutSessions.updateProgress, { sessionId, exercises })
    const resume = () => asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    expect((await resume())!.exercises).toEqual(exercises)
    await t.run((ctx) => ctx.db.delete(lifts.assisted_pull_up))
    expect((await resume())!.exercises).toEqual(exercises)
  })

  it('keeps the calendar available when a future locked workout lacks an alternative', async () => {
    const { t, ids, asAthlete, templateId } = await withLifts(['depth_jump'])
    await t.run((ctx) =>
      ctx.db.patch(templateId, { phase: 'SSP', week: 1, estimatedDurationMinutes: 37 })
    )
    const open = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W3D2,
      skipCascade: true,
    })
    const calendar = await asAthlete.query(api.workoutCalendar.getFullProgramCalendar, {})
    const cards = Object.values(calendar!.calendarData).flatMap((day) => day.workouts)
    expect(cards.find((card) => card.templateId === templateId)?.estimatedDurationMinutes).toBe(37)
    expect(cards.some((card) => card.isInProgress)).toBe(true)
    const resumed = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId: ids.templates.W3D2,
    })
    expect(resumed.sessionId).toBe(open.sessionId)
  })

  it('keeps the starting max and missing max when both change mid-session', async () => {
    const { t, ids, asAthlete, templateId, lifts } = await withLifts(['bench_press', 'back_squat'])
    const max = { userId: ids.userId, source: 'user_input' as const, recordedAt: Date.now() }
    const id = await t.run((ctx) =>
      ctx.db.insert('user_maxes', { ...max, exerciseId: lifts.bench_press, oneRepMax: 135 })
    )
    const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
    })
    await t.run(async (ctx) => {
      await ctx.db.patch(id, { oneRepMax: 155 })
      await ctx.db.insert('user_maxes', { ...max, exerciseId: lifts.back_squat, oneRepMax: 200 })
    })
    const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId,
    })
    const today = await asAthlete.query(api.scheduleOverrides.getTodayWorkout, {})
    for (const workout of [execute!.template, preview, today]) {
      expect(workout!.exercises[1]).toMatchObject({ percentOf1RM: 65, targetWeight: 85 })
      expect(workout!.exercises[2]).toMatchObject({ hasOneRepMax: false })
    }
    await t.run((ctx) => ctx.db.patch(sessionId, { status: 'abandoned' }))
    const next = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, { templateId })
    expect(next!.exercises[1]).toMatchObject({ targetWeight: 100 })
    expect(next!.exercises[2]).toMatchObject({ targetWeight: 130 })
  })

  it.each([undefined, '18-35'] as const)(
    'uses the linked youth intake over legacy age %s at Start',
    async (ageGroup) => {
      const { t, ids, asAthlete, templateId } = await withLifts(['back_squat'])
      await t.run(async (ctx) => {
        const program = (await ctx.db.get(ids.programId))!
        await ctx.db.patch(program.intakeResponseId, {
          ageGroup: '14-17',
          intakeType: 'reassessment',
        })
        await ctx.db.patch(ids.programId, { ageGroup })
      })
      const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
        templateId,
      })
      const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
        templateId,
      })
      const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
      expect(preview!.scalingInfo.ageGroup).toBe('14-17')
      expect(execute!.scalingSnapshot!.ageGroup).toBe('14-17')
      for (const workout of [preview, execute!.template])
        expect(workout!.exercises[1]).toMatchObject({ scaledSets: 2, percentOf1RM: 60 })
    }
  )

  it('replaces restricted exercises in an old Novice template without refreshing the database', async () => {
    const { t, ids, asAthlete, templateId, lifts } = await withLifts(
      ['depth_jump', 'toes_to_bar'],
      ['box_jump', 'lying_leg_raise']
    )
    await t.run(async (ctx) => {
      await ctx.db.patch(templateId, {
        skillLevel: 'Novice',
        phase: 'SSP',
        gppCategoryId: 2,
        week: 1,
        day: 3,
      })
      await ctx.db.patch(ids.programId, {
        skillLevel: 'Novice',
        gppCategoryId: 2,
        currentPhase: 'SSP',
        sspUnlockedAt: Date.now(),
        ageGroup: '14-17',
      })
    })
    const preview = await asAthlete.query(api.programTemplates.getWorkoutWithScaling, {
      templateId,
    })
    const { sessionId } = await asAthlete.mutation(api.gppWorkoutSessions.startSession, {
      templateId,
      skipCascade: true,
    })
    const execute = await asAthlete.query(api.gppWorkoutSessions.getById, { sessionId })
    expect(preview!.exercises.slice(1).map((e) => e.exercise?.slug)).toEqual([
      'box_jump',
      'lying_leg_raise',
    ])
    expect(execute!.exercises.slice(1).map((e) => e.exerciseId)).toEqual([
      lifts.box_jump,
      lifts.lying_leg_raise,
    ])
    expect((await t.run((ctx) => ctx.db.get(templateId)))!.exercises[1].exerciseId).toBe(
      lifts.depth_jump
    )
  })

  it('refuses to start an unsafe stale template with no safe replacement', async () => {
    const { t, asAthlete, templateId } = await withLifts(['depth_jump'])
    await expect(
      asAthlete.mutation(api.gppWorkoutSessions.startSession, { templateId })
    ).rejects.toThrow('suitable alternative')
    expect(await t.run((ctx) => ctx.db.query('gpp_workout_sessions').collect())).toHaveLength(0)
  })
})
