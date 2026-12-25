import { convexTest } from 'convex-test'
import schema from '../convex/schema'
import { api } from '../convex/_generated/api'
import { ALLOWED } from './chatHandsFixture'
import { convexModules } from './convexModules'
import { isoDate } from '../convex/athleteClock'
import { streakOf } from '../lib/streak'
import { plannedIn } from '../lib/weeksOnPlan'
import type { Id } from '../convex/_generated/dataModel'
import { PHASES, type Phase, type TrainingDaySet } from '../convex/trainingDays'
import { longestPhase, type WeekPlan } from '../convex/weekPlan'

/**
 * One athlete and their training days in January 2030, driven through the
 * app's own functions. Used by the tests of the dated record of days and of
 * changing them.
 */

const modules = convexModules()

/** January 2030: the 7th is a Monday, and the 21st starts week 3. */
export const at = (day: number, hour = 12) => new Date(2030, 0, day, hour).getTime()
export const iso = (day: number) => isoDate(new Date(at(day)))
export const dayOf = (day: number) => ({
  today: iso(day),
  timezoneOffsetMinutes: new Date(at(day)).getTimezoneOffset(),
})
export const set = (phase: Phase, week: number, start: number, days: number[]): TrainingDaySet => ({
  phase,
  week,
  startDate: iso(start),
  days,
})
/** Three a week until week 3 of Build, then Mon, Tue, Thu and Sat. */
export const FOUR_FROM_WEEK_3 = set('GPP', 3, 21, [1, 2, 4, 6])

/** The server's clock. Call `useClock` once in a test file that uses it. */
export const clock = { now: at(7, 9) }
export function useClock() {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockImplementation(() => clock.now)
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })
}

/**
 * An athlete who began on Monday, January 7, training Monday, Wednesday and
 * Friday. Templates hold seven days a week, as the real catalog does, and are
 * named by their slot, "W1D2".
 */
export async function setup(
  trainingDaySets: TrainingDaySet[] | undefined,
  {
    weeksPerPhase = 4,
    weekPlan,
    nextPhaseDays,
    days = [1, 3, 5],
    start: firstDay = 7,
    otherLevels = [],
  }: {
    weeksPerPhase?: number
    /** Phases of different lengths. The athlete starts in the first one that has weeks. */
    weekPlan?: WeekPlan
    nextPhaseDays?: number[]
    days?: number[]
    start?: number
    /** Levels beside the athlete's Moderate that have a plan too, named "Novice W1D2". */
    otherLevels?: readonly ('Novice' | 'Advanced')[]
  } = {}
) {
  clock.now = at(firstDay, 9)
  const currentPhase = PHASES.find((phase) => !weekPlan || weekPlan[phase].length > 0)!
  const t = convexTest(schema, modules)
  const { programId, templates } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', {
      email: 'd@example.com',
      name: 'D',
      clerkId: 'clerk_d',
      role: 'client',
      createdAt: clock.now,
      intakeCompletedAt: clock.now,
      assistantAccess: ALLOWED,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId,
      sportId,
      yearsOfExperience: 2,
      preferredTrainingDaysPerWeek: days.length,
      selectedTrainingDays: days,
      assignedGppCategoryId: 2,
      assignedSkillLevel: 'Moderate',
      ageGroup: '18-35',
      intakeType: 'initial',
      completedAt: clock.now,
    })
    const programId = await ctx.db.insert('user_programs', {
      userId,
      intakeResponseId,
      gppCategoryId: 2,
      skillLevel: 'Moderate',
      ageGroup: '18-35',
      currentPhase,
      currentWeek: 1,
      currentDay: 1,
      weeksPerPhase: weekPlan ? longestPhase({ weekPlan }) : weeksPerPhase,
      weekPlan,
      sppUnlockedAt: currentPhase === 'GPP' ? undefined : clock.now,
      sspUnlockedAt: currentPhase === 'SSP' ? clock.now : undefined,
      phaseStartDate: clock.now,
      trainingDaySets,
      nextPhaseDays,
      createdAt: clock.now,
      updatedAt: clock.now,
    })
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: ['squat'],
    })
    const templates: Record<string, Id<'program_templates'>> = {}
    for (const skillLevel of ['Moderate', ...otherLevels] as const) {
      const level = skillLevel === 'Moderate' ? '' : `${skillLevel} `
      for (const phase of ['GPP', 'SPP', 'SSP'] as const) {
        for (let week = 1; week <= 4; week++) {
          for (let day = 1; day <= 7; day++) {
            const name = `${level}${phase === 'GPP' ? '' : `${phase} `}W${week}D${day}`
            templates[name] = await ctx.db.insert('program_templates', {
              gppCategoryId: 2,
              phase,
              skillLevel,
              week,
              day,
              name,
              estimatedDurationMinutes: 30,
              exercises: [
                {
                  exerciseId,
                  sets: 1,
                  reps: '10',
                  restSeconds: 60,
                  orderIndex: 0,
                  section: 'main' as const,
                },
              ],
            })
          }
        }
      }
    }
    return { programId, templates }
  })
  const me = t.withIdentity({ subject: 'clerk_d', email: 'd@example.com' })

  const program = async () => (await t.run((ctx) => ctx.db.get(programId)))!
  const cursor = async () => {
    const { currentPhase, currentWeek, currentDay } = await program()
    return `${currentPhase} ${currentWeek}.${currentDay}`
  }
  const calendar = async (day: number) =>
    (await me.query(api.workoutCalendar.getFullProgramCalendar, dayOf(day)))!
  /** Every workout on the calendar with its day of January. */
  const shown = async (day: number) =>
    Object.entries((await calendar(day)).calendarData).flatMap(([date, { workouts }]) =>
      workouts.map((w) => ({
        ...w,
        on: Math.round((new Date(`${date}T12:00`).getTime() - at(0)) / 86_400_000),
      }))
    )
  /** "21 W3D1" for a phase's workouts, in date order. */
  const lines = async (day: number, phase: Phase = 'GPP') =>
    (await shown(day))
      .filter((w) => w.phase === phase)
      .map((w) => `${w.on} ${w.name}${w.isCompleted ? ' done' : ''}`)
  const today = (day: number) => me.query(api.scheduleOverrides.getTodayWorkout, dayOf(day))
  const start = async (name: string, day: number) => {
    clock.now = at(day)
    return me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: templates[name],
      ...dayOf(day),
    })
  }
  const finish = async (sessionId: Id<'gpp_workout_sessions'>) => {
    const session = (await t.run((ctx) => ctx.db.get(sessionId)))!
    clock.now += 60_000
    return me.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId,
      exercises: session.exercises,
    })
  }
  const train = async (name: string, day: number) => finish((await start(name, day)).sessionId)
  const move = (week: number, day: number, to: number, on: number) =>
    me.mutation(api.workoutCalendar.moveWorkoutToDate, {
      ...dayOf(on),
      sourcePhase: 'GPP',
      sourceWeek: week,
      sourceDay: day,
      targetDateISO: iso(to),
    })
  const status = () => me.query(api.userPrograms.getReassessmentStatus, {})
  const checkIn = async (day: number, decision: 'move_on' | 'repeat' = 'move_on') => {
    clock.now = at(day, 18)
    return me.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision,
    })
  }
  /** Finish the rest of a phase at once: the marker the last workout leaves. */
  const endPhase = async (phase: Phase) =>
    t.run((ctx) =>
      ctx.db.patch(programId, { currentPhase: phase, reassessmentPendingForPhase: phase })
    )
  const swap = (slots: Record<string, string>) =>
    t.run(async (ctx) => {
      const { userId } = (await ctx.db.get(programId))!
      await ctx.db.insert('user_schedule_overrides', {
        userId,
        userProgramId: programId,
        slotOverrides: Object.entries(slots).map(([slot, workout]) => ({
          phase: 'GPP' as const,
          week: Number(slot[1]),
          day: Number(slot[3]),
          templateId: templates[workout],
        })),
        createdAt: clock.now,
        updatedAt: clock.now,
      })
    })
  /** What saving a change will write (step 3 of the spec). */
  const change = (fields: { trainingDaySets?: TrainingDaySet[]; nextPhaseDays?: number[] }) =>
    t.run((ctx) => ctx.db.patch(programId, fields))
  /** Make every session one from before sessions saved their slot. */
  const forgetSlots = () =>
    t.run(async (ctx) => {
      for (const session of await ctx.db.query('gpp_workout_sessions').collect())
        await ctx.db.patch(session._id, { scalingSnapshot: undefined })
    })
  /** The progress summary, once the streak on Today and one from History's own weeks agree with it. */
  const summary = async (day: number) => {
    const shown = await me.query(api.userPrograms.getProgressSummary, dayOf(day))
    const { timezoneOffsetMinutes } = dayOf(day)
    const plan = await me.query(api.gppWorkoutSessions.getHistoryOutline, { timezoneOffsetMinutes })
    const rows = await me.query(api.gppWorkoutSessions.getHistoryRange, {
      from: at(firstDay, 0),
      to: at(day + 1, 0),
    })
    const { plannedWeeks, workoutsPerWeek } = plan!
    const { weeks: counted } = streakOf({
      completedAt: rows.filter((row) => row.status === 'completed').map((row) => row.completedAt!),
      workoutsPerWeek,
      plannedInWeek: plannedWeeks && ((week) => plannedIn(plannedWeeks, week)),
      ...dayOf(day),
    })
    const { weeks: onToday, fire } = (await calendar(day)).streak
    if (counted !== shown?.weeksOnPlan || onToday !== counted)
      throw new Error(`Streak: History ${counted}, summary ${shown?.weeksOnPlan}, Today ${onToday}`)
    return { ...shown, fire }
  }
  return {
    t,
    me,
    programId,
    templates,
    program,
    cursor,
    calendar,
    shown,
    lines,
    today,
    start,
    finish,
    train,
    move,
    status,
    checkIn,
    endPhase,
    swap,
    change,
    forgetSlots,
    summary,
  }
}

export const WEEKS_1_AND_2 = [
  ['W1D1', 7],
  ['W1D2', 9],
  ['W1D3', 11],
  ['W2D1', 14],
  ['W2D2', 16],
  ['W2D3', 18],
] as const
export const WEEKS_3_AND_4 = [
  ['W3D1', 21],
  ['W3D2', 22],
  ['W3D3', 24],
  ['W3D4', 26],
  ['W4D1', 28],
  ['W4D2', 29],
  ['W4D3', 31],
  ['W4D4', 33],
] as const
