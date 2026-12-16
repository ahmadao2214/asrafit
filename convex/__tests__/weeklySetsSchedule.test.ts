/**
 * One real schedule through every screen that shows a dose (#275): an
 * 8-week GPP phase (template weeks 1,2,2,2,3,3,3,4), two workouts a week,
 * each a warm-up and the goblet squat. Preview, start, the workout screen,
 * Today, the calendar, review and "last time" must agree on each week's
 * sets, and the deload must cut sets only.
 */
import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import type { Id } from '../_generated/dataModel'
import { EXERCISES } from '../seedData'
import { CURRENT_DOSE_VERSION } from '../intensityScaling'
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

async function setup(athlete: { yearsOfExperience: number; ageGroup: '18-35' | '36+' }) {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const userId = await ctx.db.insert('users', {
      email: 'w@example.com',
      name: 'W',
      clerkId: 'clerk_weeks',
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
      assignedGppCategoryId: 1,
      assignedSkillLevel: 'Moderate',
      intakeType: 'initial',
      completedAt: now,
    })
    const programId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 1,
      skillLevel: 'Moderate',
      ageGroup: athlete.ageGroup,
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      weeksPerPhase: WEEKS_PER_PHASE,
      phaseStartDate: now - 60 * DAY,
      createdAt: now - 60 * DAY,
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
    return { userId, programId, templates, gobletId, warmupId }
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
