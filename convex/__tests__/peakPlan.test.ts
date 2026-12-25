import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import type { Doc, Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { isoDate } from '../athleteClock'
import { blockAfterCheckIn, firstPhase, isShortPhase, newDatedPlan, shareWeeks } from '../peakPlan'
import {
  addDays,
  daysAfterCheckIn,
  parseDate,
  PHASES,
  trainingSchedule,
  type DaysProgram,
  type Phase,
} from '../trainingDays'
import { templateWeekAt, type WeekPlan } from '../weekPlan'

const modules = convexModules()

/** The share of the sets each template week trains, in percent. */
const SETS: Record<number, number> = { 1: 70, 2: 85, 3: 100, 4: 60 }
const START = '2027-01-04' // A Monday
const plus = (iso: string, days: number) => isoDate(addDays(parseDate(iso), days))
const sets = (plan: WeekPlan) =>
  PHASES.filter((phase) => plan[phase].length > 0)
    .map((phase) => `${phase} ${plan[phase].map((week) => SETS[week]).join(' ')}`)
    .join(' | ')
const planFor = (days: number, newer: boolean) =>
  newDatedPlan({ start: START, targetDate: plus(START, days), newer })

describe('the weeks of a new plan', () => {
  it.each([
    [84, 'GPP 70 85 100 60 | SPP 70 85 100 60 | SSP 70 85 100 60', undefined],
    [77, 'GPP 70 85 60 | SPP 70 85 100 60 | SSP 70 85 100 60', undefined],
    [73, 'GPP 70 85 60 | SPP 70 85 60 | SSP 70 85 100 60 60', undefined],
    [56, 'GPP 70 85 100 60 | SPP 70 85 100 60', 'SPP 70 85 100 60 | SSP 70 85 100 60'],
    [35, 'GPP 70 85 85 100 60', 'SSP 70 85 85 100 60'],
    [24, 'GPP 70 85 60 60', 'SSP 70 85 60 60'],
    [17, 'GPP 70 60 60', 'SSP 70 60 60'],
    [10, 'GPP 60 60', 'SSP 60 60'],
    [4, 'GPP 60', 'SSP 60'],
    [210, 'GPP 70 85 85 100 60 | SPP 70 85 85 100 60 | SSP 70 85 85 100 60', undefined],
  ])('are shared out for a date %i days away', (days, newer, experienced = newer) => {
    expect(sets(planFor(days, true))).toBe(newer)
    expect(sets(planFor(days, false))).toBe(experienced)
  })

  it('keep the saved lengths while the date is too far off to share them out', () => {
    const stored = planFor(210, true)
    expect(shareWeeks({ days: 175, from: 'SPP', keeps: 'first', stored })).toEqual({
      ...stored,
      GPP: [],
    })
  })
})

/** What every date and every late check-in has to hold to. */
function trainTo(days: number, newer: boolean, late: readonly number[], perWeek = [1, 3, 5]) {
  const targetDate = plus(START, days)
  const intake = { preferredTrainingDaysPerWeek: perWeek.length, selectedTrainingDays: perWeek }
  const weekPlan = planFor(days, newer)
  let program: DaysProgram = {
    currentPhase: firstPhase(weekPlan),
    createdAt: parseDate(START).getTime(),
    weekPlan,
    targetDate,
  }
  const [lastWeek, free] = [plus(targetDate, -7), plus(targetDate, -1)]
  const wrong: string[] = []
  const trained: { start: string; sets: number }[] = []
  for (let block = 0; ; block++) {
    const schedule = trainingSchedule(program, intake)
    const phase = program.currentPhase
    const weeks = schedule.weeksIn(phase)
    if (weeks < 1 || weeks > 9) wrong.push(`${phase} has ${weeks} weeks`)
    for (let week = 1; week <= weeks; week++)
      trained.push({
        start: isoDate(schedule.weekStart({ phase, week })),
        sets: SETS[templateWeekAt(program, { phase, week })!],
      })
    for (const slot of schedule.slots.filter((s) => s.phase === phase)) {
      const date = isoDate(schedule.dateOf(slot))
      if (date >= free) wrong.push(`workout on ${date}`)
      if (date >= lastWeek && templateWeekAt(program, slot) !== 4)
        wrong.push(`${date} is not light`)
    }
    const end = addDays(schedule.weekStart({ phase, week: weeks }), 7)
    const today = addDays(end, late[block] ?? 0)
    if (isoDate(today) >= targetDate) break
    const next = blockAfterCheckIn({ program, intake, completed: phase, newer, today })
    const { start, plan } = next.dated!
    if (isoDate(start) !== isoDate(today)) wrong.push(`starts ${isoDate(start)}`)
    program = {
      ...program,
      ...plan,
      ...daysAfterCheckIn({ ...program, ...plan }, intake, next.phase, start.getTime()),
      currentPhase: next.phase,
    }
  }
  trained.forEach((week, i) => {
    if (i && week.sets - trained[i - 1].sets > 15) wrong.push(`${week.start} is a jump`)
  })
  return { wrong, weeks: trained.length }
}

describe('for every date up to 364 days away', () => {
  it('the weeks add up, the last seven days are light and the two before the date are free', () => {
    const wrong: string[] = []
    for (const newer of [true, false])
      for (let days = 1; days <= 364; days++) {
        const result = trainTo(days, newer, [])
        wrong.push(...result.wrong.map((what) => `${days} ${newer}: ${what}`))
        if (result.weeks !== Math.ceil(days / 7)) wrong.push(`${days}: ${result.weeks} weeks`)
      }
    expect(wrong).toEqual([])
  })

  it('still holds with every check-in up to nine weeks late, on any training days', () => {
    const wrong: string[] = []
    const lateBy = [
      [7, 0, 0],
      [0, 14, 0],
      [21, 7, 3],
      [3, 1, 5, 2],
      [35, 35, 35],
      [63, 0, 7],
      [0, 63, 42],
      [10, 24, 63, 8],
    ]
    for (let days = 1; days <= 364; days++)
      for (const newer of [true, false]) {
        const late = lateBy[(days + (newer ? 0 : 4)) % 8]
        const perWeek = [[1, 3, 5], [0, 1, 2, 3, 4, 5, 6], [6], [0, 2, 4, 6], [2, 3]][days % 5]
        const result = trainTo(days, newer, late, perWeek)
        wrong.push(...result.wrong.map((what) => `${days} ${newer} ${late}: ${what}`))
      }
    expect(wrong).toEqual([])
  })
})

const clerkId = 'user_peak_plan'
type Answers = {
  targetDate?: string
  strengthTrainingExperience?: 'new' | '1-2' | '3+'
  ageGroup?: '14-17' | '18-35' | '36+'
  selectedTrainingDays?: number[]
}
type Place = { offset: number }
const CHICAGO: Place = { offset: 360 }

afterEach(() => {
  jest.useRealTimers()
})

/** An athlete who saves a plan on Monday, January 4, 2027 and trains Monday, Wednesday and Friday. */
async function athlete(answers: Answers = {}, { offset }: Place = CHICAGO) {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
  /** Sets the clock to noon where the athlete is, and gives what the app sends of it. */
  const on = (date: string, hour = 12) => {
    jest.setSystemTime(Date.parse(`${date}T00:00:00Z`) + (hour * 60 + offset) * 60_000)
    return { today: date, timezoneOffsetMinutes: offset }
  }
  const day = on(START)
  const t = convexTest(schema, modules)
  const sportId = await t.run(async (ctx) => {
    const exerciseId = await ctx.db.insert('exercises', {
      name: 'Goblet Squat',
      slug: 'goblet_squat',
      tags: [],
    })
    for (const skillLevel of ['Novice', 'Moderate'] as const)
      for (const phase of PHASES)
        for (let week = 1; week <= 4; week++)
          for (let d = 1; d <= 7; d++)
            await ctx.db.insert('program_templates', {
              gppCategoryId: 2,
              phase,
              skillLevel,
              week,
              day: d,
              name: `${phase} W${week}D${d}`,
              estimatedDurationMinutes: 40,
              exercises: [{ exerciseId, sets: 4, reps: '10', restSeconds: 60, orderIndex: 0 }],
            })
    await ctx.db.insert('users', {
      email: 'athlete@example.com',
      name: 'Athlete',
      clerkId,
      createdAt: Date.now(),
    })
    return ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
  })
  const me = t.withIdentity({ subject: clerkId })
  await me.mutation(api.userPrograms.completeIntake, {
    sportId,
    yearsOfExperience: 0,
    preferredTrainingDaysPerWeek: answers.selectedTrainingDays?.length ?? 3,
    selectedTrainingDays: [1, 3, 5],
    ageGroup: '18-35',
    ...answers,
    ...day,
  })
  const program = () => t.run(async (ctx) => (await ctx.db.query('user_programs').first())!)
  const calendar = async (date: string) =>
    (await me.query(api.workoutCalendar.getFullProgramCalendar, on(date)))!
  /** "2027-01-04 GPP W1D1", with "done", for a phase's workouts on the calendar. */
  const workouts = async (date: string, phase: Phase) =>
    Object.entries((await calendar(date)).calendarData).flatMap(([on, { workouts: list }]) =>
      list
        .filter((w) => w.phase === phase && !w.loggedOnly)
        .map((w) => `${on} ${w.name}${w.isCompleted ? ' done' : ''}`)
    )
  const today = (date: string) => me.query(api.scheduleOverrides.getTodayWorkout, on(date))
  const start = async (date: string) => {
    const workout = (await today(date))!
    const { sessionId } = await me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: workout._id,
      ...on(date),
    })
    return sessionId
  }
  const finish = async (sessionId: Id<'gpp_workout_sessions'>) => {
    const session = (await t.run((ctx) => ctx.db.get(sessionId)))!
    await me.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId,
      exercises: session.exercises,
    })
  }
  /** Trains whatever Today offers on each day from one date up to another. */
  const trainFrom = async (from: string, until: string) => {
    let count = 0
    for (let date = from; date < until; date = plus(date, 1)) {
      const workout = await today(date)
      if (!workout || workout.done) continue
      await finish(await start(date))
      count++
    }
    return count
  }
  const status = async (date: string) =>
    (await me.query(api.userPrograms.getReassessmentStatus, on(date)))!
  const checkIn = (date: string, decision: 'move_on' | 'repeat' = 'move_on') =>
    me.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision,
      ...on(date),
    })
  /** The marker the last workout of the current phase leaves. */
  const endPhase = async () => {
    const { _id, currentPhase } = await program()
    await t.run((ctx) => ctx.db.patch(_id, { reassessmentPendingForPhase: currentPhase }))
  }
  return {
    t,
    me,
    on,
    program,
    calendar,
    workouts,
    today,
    start,
    finish,
    trainFrom,
    status,
    checkIn,
    endPhase,
  }
}

describe('a plan saved with a date', () => {
  it('ends on a light week with the last workout three days before a Monday', async () => {
    const { program, workouts } = await athlete({ targetDate: '2027-03-29' })
    expect(await program()).toMatchObject({
      currentPhase: 'GPP',
      weekPlan: { GPP: [1, 2, 3, 4], SPP: [1, 2, 3, 4], SSP: [1, 2, 3, 4] },
      weeksPerPhase: 4,
      totalProgramWeeks: 12,
      cycleStartedAt: Date.now(),
    })
    expect((await workouts(START, 'SSP')).slice(-3)).toEqual([
      '2027-03-22 SSP W4D1',
      '2027-03-24 SSP W4D2',
      '2027-03-26 SSP W4D3',
    ])
  })

  it('opens on Train for an experienced athlete with eight weeks, and its first workout starts', async () => {
    const { program, calendar, today, start, t } = await athlete({
      targetDate: plus(START, 56),
      strengthTrainingExperience: '3+',
    })
    const saved = await program()
    expect(saved).toMatchObject({ currentPhase: 'SPP', currentWeek: 1, currentDay: 1 })
    expect(saved.sppUnlockedAt).toBe(saved.createdAt)
    expect(saved.sspUnlockedAt).toBeUndefined()
    expect((await today(START))?.name).toBe('SPP W1D1')
    const sessionId = await start(START)
    const session = await t.run((ctx) => ctx.db.get(sessionId))
    expect(session?.templateSnapshot).toMatchObject({ phase: 'SPP', week: 1, day: 1 })

    // Copies of the app from before `phases` find a phase by the longest one's length
    const { weekStarts, weeksPerPhase, phases, unlockedPhases } = await calendar(START)
    expect(PHASES.map((_, i) => weekStarts[i * weeksPerPhase])).toEqual(['', START, '2027-02-01'])
    expect(phases.map(({ phase, weeks }) => `${phase} ${weeks}`)).toEqual(['SPP 4', 'SSP 4'])
    expect(unlockedPhases).toEqual(['GPP', 'SPP'])
  })

  it('gives an older copy of the app the right phase starts for 3, 4 and 4 weeks', async () => {
    const { calendar } = await athlete({ targetDate: plus(START, 77) })
    const { weekStarts, weeksPerPhase } = await calendar(START)
    expect(PHASES.map((_, i) => weekStarts[i * weeksPerPhase])).toEqual([
      START,
      '2027-01-25',
      '2027-02-22',
    ])
  })

  it.each([
    ['no answer, as an installed app saves it first', {}, 'GPP'],
    ['new to strength training', { strengthTrainingExperience: 'new' }, 'GPP'],
    ['a year or two', { strengthTrainingExperience: '1-2' }, 'SSP'],
    ['three years, but under 18', { strengthTrainingExperience: '3+', ageGroup: '14-17' }, 'GPP'],
  ] as const)('keeps the phase that fits: %s', async (_what, answers, phase) => {
    const { program } = await athlete({ targetDate: plus(START, 35), ...answers })
    expect((await program()).currentPhase).toBe(phase)
  })

  it('takes the date from the athlete’s own day', async () => {
    // Monday evening in Honolulu is Tuesday in UTC; Monday morning in Auckland is Sunday
    for (const offset of [600, -780]) {
      const { program, workouts } = await athlete({ targetDate: plus(START, 14) }, { offset })
      expect((await program()).weekPlan).toEqual({ GPP: [1, 4], SPP: [], SSP: [] })
      expect((await workouts(START, 'GPP'))[0]).toBe('2027-01-04 GPP W1D1')
    }
  })
})

describe('a plan with no room for a workout', () => {
  it.each([1, 2])('is saved for a date %i days away, and waits for it to pass', async (days) => {
    const targetDate = plus(START, days)
    const { program, calendar, today, status, checkIn } = await athlete({
      targetDate,
      selectedTrainingDays: [2, 4, 6],
    })
    expect((await calendar(START)).totalWorkouts).toBe(0)
    for (let date = START; date <= targetDate; date = plus(date, 1)) {
      expect(await today(date)).toBeNull()
      expect((await status(date)).reassessmentPending).toBe(false)
    }
    const after = plus(targetDate, 1)
    expect(await status(after)).toMatchObject({
      reassessmentPending: true,
      nextPhase: 'GPP',
      isFullCycleComplete: true,
    })
    await checkIn(after)
    const next = await program()
    expect(next).toMatchObject({ currentPhase: 'GPP', weeksPerPhase: 4, totalProgramWeeks: 12 })
    expect(next.weekPlan).toBeUndefined()
    expect((await calendar(after)).totalWorkouts).toBe(36)
  })

  it('opens the check-in after the last workout when the days before the date hold none', async () => {
    // Two weeks and one day: the third week is only the free day
    const { program, trainFrom, status } = await athlete({ targetDate: plus(START, 15) })
    expect((await program()).weekPlan?.GPP).toEqual([1, 4, 4])
    expect(await trainFrom(START, '2027-01-15')).toBe(5)
    expect((await status('2027-01-15')).reassessmentPending).toBe(false)
    expect(await trainFrom('2027-01-15', '2027-01-16')).toBe(1)
    expect(await program()).toMatchObject({
      reassessmentPendingForPhase: 'GPP',
      currentWeek: 2,
      currentDay: 3,
    })
  })
})

describe('the check-in of a plan with a date', () => {
  it('starts a new round after a plan that ends on Build, with nothing done in it', async () => {
    const targetDate = plus(START, 35)
    const { program, workouts, trainFrom, status, checkIn } = await athlete({ targetDate })
    expect(await trainFrom(START, targetDate)).toBe(15)
    // The last workout is on Friday, February 5, and the date is that Monday
    expect(await status('2027-02-05')).toMatchObject({
      nextPhase: 'GPP',
      isFullCycleComplete: true,
    })
    await checkIn('2027-02-05')
    const next = await program()
    expect(next.weekPlan).toBeUndefined()
    expect(next.cycleStartedAt).toBe(next.phaseStartDate)
    expect(next.sppUnlockedAt).toBeUndefined()
    const build = await workouts('2027-02-10', 'GPP')
    expect(build.filter((line) => line.endsWith('done'))).toEqual([])
    // Not on the date itself
    expect(build[0]).toBe('2027-02-10 GPP W1D1')
    expect(build).toHaveLength(12)
  })

  it('shares out the weeks left after a late check-in, and leaves the finished ones alone', async () => {
    const { program, endPhase, checkIn, status, workouts } = await athlete({
      targetDate: '2027-03-29',
    })
    await endPhase()
    // Build ended on January 31. Seven weeks are left on February 8.
    expect((await status('2027-02-08')).nextPhase).toBe('SPP')
    await checkIn('2027-02-08')
    expect(await program()).toMatchObject({
      currentPhase: 'SPP',
      weekPlan: { GPP: [1, 2, 3, 4], SPP: [1, 2, 4], SSP: [1, 2, 3, 4] },
      weeksPerPhase: 4,
      totalProgramWeeks: 11,
    })
    expect((await workouts('2027-02-08', 'SPP'))[0]).toBe('2027-02-08 SPP W1D1')
    expect((await workouts('2027-02-08', 'SSP')).at(-1)).toBe('2027-03-26 SSP W4D3')
  })

  it('draws no locked workout from the day before the date on, however late Build is', async () => {
    const { workouts, calendar, start, finish } = await athlete({ targetDate: '2027-03-29' })
    // On plan there is a locked workout three days before the date, and none after
    expect((await workouts('2027-01-05', 'SSP')).at(-1)).toBe('2027-03-26 SSP W4D3')
    for (const [done, left] of [
      // Train would start on March 25. Friday the 26th is its only day left.
      ['2027-03-24', ['2027-03-26 SPP W1D1']],
      ['2027-03-28', []],
      ['2027-04-05', []],
    ] as const) {
      await finish(await start(done))
      expect(await workouts(done, 'SPP')).toEqual(left)
      expect(await workouts(done, 'SSP')).toEqual([])
    }
    expect((await calendar('2027-04-05')).programEndDate).toBe('2027-01-29')
  })

  it('leaves Train out when there is only room for Sharpen, and unlocks both', async () => {
    const { program, endPhase, checkIn, status, today } = await athlete({
      targetDate: '2027-03-29',
      strengthTrainingExperience: '3+',
    })
    await endPhase()
    expect(await status('2027-03-01')).toMatchObject({
      nextPhase: 'SSP',
      isFullCycleComplete: false,
    })
    expect(await checkIn('2027-03-01')).toMatchObject({ nextPhase: 'SSP' })
    const next = await program()
    expect(next.weekPlan).toEqual({ GPP: [1, 2, 3, 4], SPP: [], SSP: [1, 2, 3, 4] })
    expect(next.sppUnlockedAt).toBe(next.sspUnlockedAt!)
    expect((await today('2027-03-01'))?.name).toBe('SSP W1D1')
  })

  it('begins on the athlete’s day, not the server’s', async () => {
    // 8am in Auckland is the evening before in UTC, over the end of its summer time
    const { endPhase, checkIn, on, calendar } = await athlete(
      { targetDate: '2027-05-03' },
      { offset: -780 }
    )
    await endPhase()
    on('2027-04-05', 8)
    await checkIn('2027-04-05')
    const { phases } = await calendar('2027-04-05')
    expect(phases.find(({ phase }) => phase === 'SPP')?.start).toBe('2027-04-05')
  })

  it('starts the second round of a date far away with weeks of its own', async () => {
    const { program, endPhase, checkIn, status } = await athlete({ targetDate: plus(START, 210) })
    const five = [1, 2, 2, 3, 4]
    for (const [date, phase] of [
      [plus(START, 35), 'SPP'],
      [plus(START, 70), 'SSP'],
      [plus(START, 105), 'GPP'],
    ] as const) {
      await endPhase()
      expect(await status(date)).toMatchObject({
        nextPhase: phase,
        isFullCycleComplete: phase === 'GPP',
      })
      await checkIn(date)
      expect(await program()).toMatchObject({
        currentPhase: phase,
        weekPlan: { GPP: five, SPP: five, SSP: five },
      })
    }
    const round = await program()
    expect(round.cycleStartedAt).toBe(round.phaseStartDate)
    expect(round.sppUnlockedAt).toBeUndefined()
  })

  it('keeps a whole last week, off the day before the date, around workouts moved into it', async () => {
    const { t, program, endPhase, checkIn, workouts } = await athlete({
      targetDate: '2027-03-29',
      selectedTrainingDays: [0, 1, 2, 3, 4, 5, 6],
    })
    const saved = await program()
    await endPhase()
    const overrides = await t.run((ctx) =>
      ctx.db.insert('user_schedule_overrides', {
        userId: saved.userId,
        userProgramId: saved._id,
        slotOverrides: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    )
    const lastWeek = [22, 23, 24, 25, 26, 27, 28].map((day) => `2027-03-${day}`)
    const pairs = lastWeek.flatMap((a, i) => [[a], ...lastWeek.slice(i + 1).map((b) => [a, b])])
    for (const dates of pairs) {
      // Open Build workouts moved into the week that is left
      const dateOverrides = dates.map((dateISO, i) => ({
        phase: 'GPP' as const,
        week: 4,
        day: 6 + i,
        dateISO,
      }))
      await t.run(async (ctx) => {
        await ctx.db.replace(saved._id, { ...saved, reassessmentPendingForPhase: 'GPP' })
        await ctx.db.patch(overrides, { dateOverrides })
      })
      await checkIn('2027-03-22')
      expect((await program()).weekPlan).toEqual({ GPP: [1, 2, 3, 4], SPP: [4], SSP: [] })
      const train = await workouts('2027-03-22', 'SPP')
      const late = train.filter((line) => line >= '2027-03-28')
      expect({ dates, workouts: train.length, late }).toEqual({ dates, workouts: 6, late: [] })
    }
  })

  it('starts a full plan without a date once the date has passed', async () => {
    const { program, endPhase, checkIn } = await athlete({ targetDate: plus(START, 56) })
    await endPhase()
    await checkIn(plus(START, 60))
    const next = await program()
    expect(next).toMatchObject({ currentPhase: 'GPP', weeksPerPhase: 4 })
    expect(next.weekPlan).toBeUndefined()
    // And goes on as one from there
    await endPhase()
    expect(await checkIn(plus(START, 90))).toMatchObject({ nextPhase: 'SPP' })
    expect((await program()).weekPlan).toBeUndefined()
  })

  it('repeats the same phase and still ends light', async () => {
    const { program, endPhase, checkIn } = await athlete({
      targetDate: '2027-03-29',
      strengthTrainingExperience: '3+',
    })
    await endPhase()
    expect(await checkIn('2027-03-01', 'repeat')).toMatchObject({ nextPhase: 'GPP' })
    expect((await program()).weekPlan).toEqual({ GPP: [1, 2, 3, 4], SPP: [], SSP: [] })
  })

  it('gives a plan that only kept its date the weeks to fit it', async () => {
    const { t, program, endPhase, checkIn } = await athlete({ targetDate: '2027-03-29' })
    // As it was saved before the weeks were shared out
    await t.run(async (ctx) => {
      const { _id } = (await ctx.db.query('user_programs').first())!
      await ctx.db.patch(_id, {
        weekPlan: undefined,
        cycleStartedAt: undefined,
        weeksPerPhase: 4,
      })
    })
    await endPhase()
    await checkIn('2027-02-08')
    expect((await program()).weekPlan).toEqual({
      GPP: [1, 2, 3, 4],
      SPP: [1, 2, 4],
      SSP: [1, 2, 3, 4],
    })
  })

  it('raises the level after a whole phase, not after one under three weeks', async () => {
    for (const [days, level] of [
      [35, 'Moderate'],
      [17, 'Novice'],
    ] as const) {
      const targetDate = plus(START, days)
      const { program, trainFrom, status, checkIn } = await athlete({ targetDate })
      await trainFrom(START, targetDate)
      expect((await status(targetDate)).canUpgradeSkillLevel).toBe(level === 'Moderate')
      await checkIn(targetDate)
      expect((await program()).skillLevel).toBe(level)
    }
    expect(isShortPhase({ weekPlan: planFor(24, true) }, 'GPP')).toBe(false)
    expect(isShortPhase({}, 'GPP')).toBe(false)
  })

  it('leaves a workout already started exactly as it was', async () => {
    const { t, start, endPhase, checkIn } = await athlete({ targetDate: '2027-03-29' })
    const sessionId = await start(START)
    const read = () => t.run((ctx) => ctx.db.get(sessionId))
    const before = await read()
    await endPhase()
    await checkIn('2027-02-15')
    expect(await read()).toEqual(before)
  })
})

describe('a plan with no date', () => {
  /** Everything saved but the ids a new database gives it. */
  const saved = ({ _id, _creationTime, userId, intakeResponseId, ...plan }: Doc<'user_programs'>) =>
    plan

  it('is saved and moves on as before, whatever the strength answer or the day sent', async () => {
    const plans: unknown[] = []
    for (const strengthTrainingExperience of [undefined, 'new', '3+'] as const) {
      const { me, on, program, endPhase } = await athlete({ strengthTrainingExperience })
      const steps = [saved(await program())]
      for (const date of ['2027-02-01', '2027-03-15', '2027-04-12']) {
        await endPhase()
        // Evening in Chicago is the next day in UTC
        const day = on(date, 20)
        await me.mutation(api.userPrograms.completeReassessment, {
          phaseDifficulty: 'just_right',
          maxesUpdated: false,
          ...(strengthTrainingExperience && day),
        })
        steps.push(saved(await program()))
      }
      expect(steps.map((step) => step.currentPhase)).toEqual(['GPP', 'SPP', 'SSP', 'GPP'])
      for (const step of steps)
        for (const field of ['weekPlan', 'cycleStartedAt', 'targetDate'])
          expect(step[field as keyof typeof step]).toBeUndefined()
      plans.push(steps)
    }
    expect(plans[1]).toEqual(plans[0])
    expect(plans[2]).toEqual(plans[0])
  })
})
