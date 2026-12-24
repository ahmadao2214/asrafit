import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import { dateToDayNumber, weekOf } from '../../lib/weeksOnPlan'

const modules = convexModules()
const DAY = 24 * 60 * 60 * 1000
const at = (iso: string) => Date.parse(iso)

type Session = {
  startedAt: number
  completedAt?: number
  status?: 'completed' | 'abandoned' | 'in_progress'
  snapshot?: boolean
}

async function setup(
  sessions: Session[],
  { selectedTrainingDays, pausedAt }: { selectedTrainingDays?: number[]; pausedAt?: number } = {}
) {
  const t = convexTest(schema, modules)
  await t.run(async (ctx) => {
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const account = async (clerkId: string) => {
      const userId = await ctx.db.insert('users', {
        email: `${clerkId}@example.com`,
        name: 'Athlete',
        clerkId,
        createdAt: 0,
      })
      const intakeResponseId = await ctx.db.insert('intake_responses', {
        userId,
        sportId,
        yearsOfExperience: 2,
        preferredTrainingDaysPerWeek: 3,
        selectedTrainingDays,
        assignedGppCategoryId: 2,
        assignedSkillLevel: 'Moderate',
        intakeType: 'initial',
        completedAt: 0,
      })
      const userProgramId = await ctx.db.insert('user_programs', {
        userId,
        intakeResponseId,
        gppCategoryId: 2,
        skillLevel: 'Moderate',
        currentPhase: 'GPP',
        currentWeek: 1,
        currentDay: 1,
        phaseStartDate: 0,
        createdAt: 0,
        updatedAt: 0,
        pausedAt,
      })
      return { userId, userProgramId }
    }
    const me = await account('clerk_me')
    const other = await account('clerk_other')
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'SPP',
      skillLevel: 'Moderate',
      week: 1,
      day: 1,
      name: 'Upper Push/Pull',
      estimatedDurationMinutes: 40,
      exercises: [],
    })
    for (const { status = 'completed', snapshot = true, ...times } of sessions) {
      await ctx.db.insert('gpp_workout_sessions', {
        ...me,
        templateId,
        status,
        ...times,
        exercises: [],
        ...(snapshot
          ? {
              templateSnapshot: {
                name: 'Lower Body Foundation',
                phase: 'GPP' as const,
                week: 1,
                day: 1,
                workoutDate: times.startedAt,
              },
            }
          : {}),
      })
    }
    await ctx.db.insert('gpp_workout_sessions', {
      ...other,
      templateId,
      status: 'completed',
      startedAt: at('2026-11-10T09:00:00Z'),
      completedAt: at('2026-11-10T10:00:00Z'),
      exercises: [],
    })
  })
  return { t, me: t.withIdentity({ subject: 'clerk_me' }) }
}

describe('getHistoryOutline', () => {
  it('says where History begins, whichever kind of session came first', async () => {
    const finished = {
      startedAt: at('2026-10-06T09:00:00Z'),
      completedAt: at('2026-10-06T10:00:00Z'),
    }
    const quit = { startedAt: at('2026-09-01T09:00:00Z'), status: 'abandoned' as const }
    const firstAt = async (sessions: Session[]) => {
      const { me } = await setup(sessions)
      return (await me.query(api.gppWorkoutSessions.getHistoryOutline, {}))?.firstAt
    }
    expect([await firstAt([finished]), await firstAt([finished, quit])]).toEqual([
      finished.completedAt,
      quit.startedAt,
    ])
    expect(await firstAt([])).toBeNull()
  })

  it('gives the plan the streak counts against', async () => {
    const { me } = await setup([], { selectedTrainingDays: [1, 3, 5, 6], pausedAt: 5 })
    expect(await me.query(api.gppWorkoutSessions.getHistoryOutline, {})).toEqual({
      userProgramId: expect.any(String),
      workoutsPerWeek: 4,
      pausedAt: 5,
      firstAt: null,
      chosenLifts: null,
      phases: expect.any(Array),
    })
    const plain = await setup([])
    expect(await plain.me.query(api.gppWorkoutSessions.getHistoryOutline, {})).toMatchObject({
      workoutsPerWeek: 3,
    })
  })

  it('says what each week planned once the training days have changed', async () => {
    const { t, me } = await setup([])
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('user_programs').collect())
        await ctx.db.patch(_id, {
          trainingDaySets: [{ phase: 'GPP', week: 2, startDate: '2026-11-09', days: [1, 4] }],
        })
    })
    const outline = await me.query(api.gppWorkoutSessions.getHistoryOutline, {})
    // Three a week, then two from Monday, November 9
    const from = weekOf(dateToDayNumber('2026-11-01'))
    expect(outline?.plannedWeeks).toEqual({ from, workouts: [3, 2, 2] })
  })

  it('is null when signed out', async () => {
    const { t } = await setup([])
    expect(await t.query(api.gppWorkoutSessions.getHistoryOutline, {})).toBeNull()
  })
})

const november = {
  from: at('2026-11-01T00:00:00Z'),
  to: at('2026-12-06T00:00:00Z'),
}

describe('getHistoryRange', () => {
  it("returns light rows for the athlete's own sessions only", async () => {
    const { me } = await setup([
      {
        startedAt: at('2026-11-10T09:00:00Z'),
        completedAt: at('2026-11-10T09:45:00Z'),
      },
    ])
    const rows = await me.query(api.gppWorkoutSessions.getHistoryRange, november)
    expect(rows).toEqual([
      {
        _id: expect.any(String),
        userProgramId: expect.any(String),
        templateId: expect.any(String),
        status: 'completed',
        startedAt: at('2026-11-10T09:00:00Z'),
        completedAt: at('2026-11-10T09:45:00Z'),
        name: 'Lower Body Foundation',
        phase: 'GPP',
        lifts: [],
      },
    ])
  })

  it('places a finished session by when it finished, and lists it in one month only', async () => {
    // Started on Nov 30, finished on Dec 2
    const { me } = await setup([
      {
        startedAt: at('2026-11-30T20:00:00Z'),
        completedAt: at('2026-12-02T08:00:00Z'),
      },
    ])
    const between = (from: string, to: string) =>
      me.query(api.gppWorkoutSessions.getHistoryRange, {
        from: at(from),
        to: at(to),
      })
    expect(await between('2026-11-30T00:00:00Z', '2026-12-01T00:00:00Z')).toEqual([])
    expect(await between('2026-12-01T00:00:00Z', '2027-01-03T00:00:00Z')).toHaveLength(1)
    // Both ends inside the range: still one row
    expect(await between('2026-11-01T00:00:00Z', '2026-12-06T00:00:00Z')).toHaveLength(1)
  })

  it('places an unfinished session, and one saved without a finish time, by its start', async () => {
    const { me } = await setup([
      { startedAt: at('2026-11-03T09:00:00Z'), status: 'abandoned' },
      { startedAt: at('2026-11-04T09:00:00Z'), status: 'in_progress' },
      { startedAt: at('2026-11-05T09:00:00Z') },
    ])
    const rows = await me.query(api.gppWorkoutSessions.getHistoryRange, november)
    expect(rows.map((row) => row.status).sort()).toEqual(['abandoned', 'completed', 'in_progress'])
  })

  it('includes the first instant and leaves out the last', async () => {
    const { me } = await setup([
      { startedAt: november.from - 60_000, completedAt: november.from },
      { startedAt: november.to - 60_000, completedAt: november.to },
    ])
    const rows = await me.query(api.gppWorkoutSessions.getHistoryRange, november)
    expect(rows.map((row) => row.completedAt)).toEqual([november.from])
  })

  it('reaches any month, however many workouts came after it', async () => {
    const first = at('2026-01-05T09:00:00Z')
    const { me } = await setup(
      Array.from({ length: 60 }, (_, i) => ({
        startedAt: first + i * 5 * DAY,
        completedAt: first + i * 5 * DAY + 60_000,
      }))
    )
    const january = await me.query(api.gppWorkoutSessions.getHistoryRange, {
      from: at('2025-12-28T00:00:00Z'),
      to: at('2026-02-01T00:00:00Z'),
    })
    expect(january).toHaveLength(6)
  })

  it("falls back to the workout's own name and phase when none was saved", async () => {
    const { me } = await setup([
      {
        startedAt: at('2026-11-10T09:00:00Z'),
        completedAt: at('2026-11-10T10:00:00Z'),
        snapshot: false,
      },
    ])
    const [row] = await me.query(api.gppWorkoutSessions.getHistoryRange, november)
    expect([row.name, row.phase]).toEqual(['Upper Push/Pull', 'SPP'])
  })

  it('never reads more than one block, and nothing for a backwards range', async () => {
    const { me } = await setup([
      { startedAt: november.from, completedAt: november.from + DAY },
      { startedAt: november.from, completedAt: november.from + 90 * DAY },
    ])
    const ask = (from: number, to: number) =>
      me.query(api.gppWorkoutSessions.getHistoryRange, { from, to })
    expect(await ask(november.from, november.from + 365 * DAY)).toHaveLength(1)
    expect(await ask(november.to, november.from)).toEqual([])
    expect(await ask(NaN, NaN)).toEqual([])
  })

  it('is empty when signed out', async () => {
    const { t } = await setup([])
    expect(await t.query(api.gppWorkoutSessions.getHistoryRange, november)).toEqual([])
  })
})
