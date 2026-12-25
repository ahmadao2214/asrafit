import { convexTest } from 'convex-test'
import schema from '../schema'
import { api, internal } from '../_generated/api'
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
import { ASSISTANT_ACCESS_VERSION } from '../../lib/assistantAccess'
import { upcomingFrom } from '../../lib/trainingScreens'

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
  const today = (date: string, hour?: number) =>
    me.query(api.scheduleOverrides.getTodayWorkout, on(date, hour))
  /** What the app lists as "Up next" that day, from the same answers. */
  const upNext = async (date: string) => {
    const state = (await me.query(api.userPrograms.getCurrentProgramState, {}))!
    const offered = (await today(date))?.slot
    return upcomingFrom((await calendar(date)).calendarData, parseDate(date), state, offered).map(
      (row) => `${row.dateISO} ${row.name}`
    )
  }
  /** Starts Today's workout, or the one of this name, opened from Program. */
  const start = async (date: string, name?: string) => {
    const workout = name
      ? await t.run((ctx) =>
          ctx.db
            .query('program_templates')
            .filter((q) => q.eq(q.field('name'), name))
            .first()
        )
      : await today(date)
    const { sessionId } = await me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: workout!._id,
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
  const status = async (date: string, hour?: number) =>
    (await me.query(api.userPrograms.getReassessmentStatus, on(date, hour)))!
  const checkIn = (date: string, decision: 'move_on' | 'repeat' = 'move_on', hour?: number) =>
    me.mutation(api.userPrograms.completeReassessment, {
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
      decision,
      ...on(date, hour),
    })
  /**
   * What an athlete who trains every workout and checks in at once gets: the workout
   * Today offers each day, up to `until`. They train at noon and check in at two, so
   * a check-in never shares its time with a workout.
   */
  const follow = async (until: string, trains: (date: string) => boolean = () => true) => {
    const days: { date: string; workout: string | null; checkedIn: boolean }[] = []
    for (let date = START; date <= until; date = plus(date, 1)) {
      const offered = await today(date, 9)
      const workout = offered && !offered.done ? offered.name : null
      if (workout && trains(date)) await finish(await start(date))
      const { reassessmentPending: checkedIn } = await status(date)
      if (checkedIn) await checkIn(date, 'move_on', 14)
      days.push({ date, workout, checkedIn })
    }
    return days
  }
  /** Saves new training days, the way the sheet does when nothing was moved. */
  const changeDays = async (date: string, days: number[]) => {
    const args = { days, ...on(date) }
    const choice = await me.query(api.trainingDaysChange.previewTrainingDays, args)
    if (choice.status !== 'ready') throw new Error(choice.status)
    const { fingerprint, firstWeek } = choice.preview
    const saved = await me.mutation(api.trainingDaysChange.saveTrainingDays, {
      ...args,
      answers: [],
      fingerprint,
    })
    expect(saved.status).toBe('saved')
    return firstWeek
  }
  /** Every open workout on the calendar: its date and the share of the sets it trains. */
  const doses = async (date: string) => {
    const saved = await program()
    return Object.entries((await calendar(date)).calendarData).flatMap(([on, day]) =>
      day.workouts
        .filter((w) => !w.isCompleted)
        .map((w) => ({ on, sets: SETS[templateWeekAt(saved, w)!] }))
    )
  }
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
    upNext,
    start,
    finish,
    trainFrom,
    status,
    checkIn,
    follow,
    changeDays,
    doses,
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
    for (const [done, name, left] of [
      // Train would start on March 25. Friday the 26th is its only day left.
      ['2027-03-24', 'GPP W1D1', ['2027-03-26 SPP W1D1']],
      ['2027-03-28', 'GPP W1D2', []],
      ['2027-04-05', 'GPP W1D3', []],
    ] as const) {
      await finish(await start(done, name))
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

describe('the days around the date', () => {
  it.each([
    ['Train and Sharpen', 56, '3+', [1, 3, 5]],
    ['Sharpen for five weeks', 35, '1-2', [1, 3, 5]],
    ['Sharpen, light only', 10, '1-2', [1, 3, 5]],
    ['Sharpen, training every day', 36, '3+', [0, 1, 2, 3, 4, 5, 6]],
    ['Build', 35, 'new', [1, 3, 5]],
    ['all three phases', 84, '3+', [1, 3, 5]],
  ] as const)(
    'are rest after the last workout and its check-in: %s',
    async (_, days, strengthTrainingExperience, selectedTrainingDays) => {
      const targetDate = plus(START, days)
      const { follow, program } = await athlete({
        targetDate,
        strengthTrainingExperience,
        selectedTrainingDays: [...selectedTrainingDays],
      })
      const all = await follow(plus(targetDate, 7))
      const last = all.findLast((day) => day.checkedIn)!.date
      expect(last < plus(targetDate, -1)).toBe(true)
      const after = all.filter((day) => day.date > last)
      // The first training day after the date opens the full plan, and nothing before it
      const opens = [1, 2, 3, 4, 5, 6, 7]
        .map((n) => plus(targetDate, n))
        .find((date) =>
          (selectedTrainingDays as readonly number[]).includes(parseDate(date).getDay())
        )
      expect(after.find((day) => day.workout)).toMatchObject({ date: opens, workout: 'GPP W1D1' })
      expect((await program()).weekPlan).toBeUndefined()
    }
  )

  it.each([
    [1, [2, 4, 6]],
    [8, [1, 3, 5]],
    [10, [1, 3, 5]],
    [13, [0, 3]],
  ])(
    'the full plan starts on the first training day after a date %i days away',
    async (days, selectedTrainingDays) => {
      const targetDate = plus(START, days)
      const { follow } = await athlete({ targetDate, selectedTrainingDays })
      const all = await follow(plus(targetDate, 9))
      const isTraining = (date: string) => selectedTrainingDays.includes(parseDate(date).getDay())
      const opens = all.find((day) => day.date > targetDate && isTraining(day.date))!.date
      expect(all.find((day) => day.date > targetDate && day.workout)).toMatchObject({
        date: opens,
        workout: 'GPP W1D1',
      })
    }
  )

  it('a missed light workout is off Today, and the check-in opens the day after the date', async () => {
    const targetDate = plus(START, 10) // Thursday, January 14
    const { status, today, upNext, checkIn, program, start, finish } = await athlete({
      targetDate,
    })
    // They train the first week, then miss Monday the 11th
    for (let date = START; date <= plus(START, 4); date = plus(date, 1))
      if ((await today(date))?.done === false) await finish(await start(date))
    expect((await today('2027-01-12'))?.name).toBe('GPP W4D1')
    for (const date of ['2027-01-13', targetDate]) {
      expect(await today(date)).toBeNull()
      expect(await upNext(date)).toEqual([])
      expect((await status(date)).reassessmentPending).toBe(false)
      await expect(checkIn(date)).rejects.toThrow('No reassessment pending')
    }
    // At one minute past midnight where the athlete is
    const after = plus(targetDate, 1)
    expect(await today(after, 1 / 60)).toBeNull()
    expect(await upNext(after)).toEqual([])
    expect(await status(after, 1 / 60)).toMatchObject({
      reassessmentPending: true,
      pendingForPhase: 'GPP',
      nextPhase: 'GPP',
      isFullCycleComplete: true,
      completionStats: { expected: 4, completed: 3 },
    })
    await checkIn(after)
    expect((await program()).weekPlan).toBeUndefined()
    // Friday is a training day, so the full plan opens on it
    expect((await today(after, 15))?.name).toBe('GPP W1D1')
    expect(await upNext(after)).toEqual(['2027-01-18 GPP W1D2', '2027-01-20 GPP W1D3'])
  })

  it('the assistant hears of the check-in at the same minute as the app', async () => {
    const targetDate = plus(START, 10)
    const { t, me, on } = await athlete({ targetDate })
    await me.mutation(api.assistantAccess.allow, { version: ASSISTANT_ACCESS_VERSION })
    const due = async (day: ReturnType<typeof on> | object) =>
      (await t.query(internal.chatHands.readProgram, { clerkId, ...day }))!.checkInDue
    expect(await due(on(targetDate, 23.9))).toBe(false)
    const midnight = on(plus(targetDate, 1), 1 / 60)
    expect(await due(midnight)).toBe(true)
    // It may not know the athlete's day
    expect(await due({})).toBe(false)
  })

  it('the free days and the date never cost the streak, before or after the check-in', async () => {
    // Thursday, Friday and Saturday, for a date on Saturday the 23rd: that week
    // has one workout, and Friday and Saturday are free
    const targetDate = plus(START, 19)
    const { trainFrom, calendar, checkIn, program } = await athlete({
      targetDate,
      selectedTrainingDays: [4, 5, 6],
    })
    expect(await trainFrom(START, '2027-01-17')).toBe(6)
    expect(await trainFrom('2027-01-17', plus(targetDate, 1))).toBe(1)
    const fire = async (date: string) => (await calendar(date)).streak
    const after = plus(targetDate, 1)
    expect(await fire(after)).toMatchObject({ weeks: 2, fire: 'burning' })
    await checkIn(after)
    expect((await program()).weekPlan).toBeUndefined()
    expect(await fire(after)).toMatchObject({ weeks: 2, fire: 'burning' })
    // The week after it is judged like any other
    expect(await fire(plus(targetDate, 8))).toMatchObject({ weeks: 2, fire: 'low' })
  })

  it('an older copy of the app, which sends no day, gets the check-in once the date is over everywhere', async () => {
    const targetDate = plus(START, 10)
    const { me, on } = await athlete({ targetDate })
    const pending = async () =>
      (await me.query(api.userPrograms.getReassessmentStatus, {}))!.reassessmentPending
    on(plus(targetDate, 1), 5) // 11:00 UTC: still the date at UTC-12
    expect(await pending()).toBe(false)
    on(plus(targetDate, 1), 7)
    expect(await pending()).toBe(true)
  })

  it('a workout already open, one picked for today and one moved to it still show', async () => {
    const targetDate = plus(START, 10)
    const { t, me, on, program, today, start } = await athlete({ targetDate })
    const missed = (await today('2027-01-12'))!
    const free = plus(targetDate, -1)
    expect(await today(free)).toBeNull()
    const { _id, userId } = await program()
    const move = { phase: 'GPP' as const, week: 1, day: 2, dateISO: free }
    const overrides = await t.run((ctx) =>
      ctx.db.insert('user_schedule_overrides', {
        userId,
        userProgramId: _id,
        slotOverrides: [],
        dateOverrides: [move],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    )
    expect((await today(free))?.name).toBe('GPP W4D2')
    await t.run((ctx) => ctx.db.patch(overrides, { dateOverrides: [] }))
    expect(await today(free)).toBeNull()
    on(free)
    await me.mutation(api.scheduleOverrides.setTodayFocus, { templateId: missed._id })
    expect((await today(free))?.name).toBe(missed.name)
    await start(free)
    expect((await today(targetDate))?.name).toBe(missed.name)
  })

  it('a phase repeated after the date goes on as usual', async () => {
    const targetDate = plus(START, 10)
    const { today, status, checkIn } = await athlete({ targetDate })
    const after = plus(targetDate, 4) // A Monday
    await checkIn(after, 'repeat')
    expect((await status(after)).reassessmentPending).toBe(false)
    expect((await today(after, 15))?.name).toBe('GPP W4D1')
  })

  it('an early finish says the full plan waits for the date', async () => {
    const { trainFrom, status } = await athlete({ targetDate: plus(START, 35) })
    await trainFrom(START, plus(START, 33))
    expect(await status(plus(START, 33))).toMatchObject({
      reassessmentPending: true,
      isFullCycleComplete: true,
      startsAfterDate: true,
    })
    expect(await status(plus(START, 36))).not.toHaveProperty('startsAfterDate')
  })

  it('a plan saved before its weeks were shared out trains as before up to its check-in', async () => {
    const old = {
      weekPlan: undefined,
      cycleStartedAt: undefined,
      weeksPerPhase: 2,
      totalProgramWeeks: 6,
      currentPhase: 'GPP' as const,
      sppUnlockedAt: undefined,
      sspUnlockedAt: undefined,
    }
    const upTo = plus(START, 13)
    const run = async (targetDate?: string) => {
      const { t, program, follow } = await athlete({ targetDate, strengthTrainingExperience: '3+' })
      const { _id } = await program()
      await t.run((ctx) => ctx.db.patch(_id, old))
      return { days: await follow(upTo), after: await program() }
    }
    const dated = await run(plus(START, 56))
    const undated = await run()
    expect(dated.days).toEqual(undated.days)
    expect(dated.days.filter((day) => day.workout)).toHaveLength(6)
    expect(undated.after).toMatchObject({ currentPhase: 'SPP', weeksPerPhase: 2 })
    // From the check-in on, the weeks left lead up to the date
    expect(dated.after.weekPlan).toEqual({ GPP: [1, 4], SPP: [1, 2, 4], SSP: [1, 2, 4] })
  })
})

describe('new training days in a plan for a date', () => {
  const changes = [
    [
      [1, 3, 5],
      [2, 4],
    ],
    [
      [3, 5],
      [1, 3, 5],
    ],
    [[5], [1, 2, 4, 5]],
    [[6], [0, 3]],
    [
      [1, 3, 5],
      [0, 1, 2, 3, 4, 5, 6],
    ],
    [
      [4, 6],
      [1, 3, 5],
    ],
  ]

  /** What a change breaks: a workout too close to the date, a last week that isn't light, one in the past. */
  const broken = async (
    { doses }: Pick<Awaited<ReturnType<typeof athlete>>, 'doses'>,
    on: string,
    targetDate: string
  ) => {
    const open = await doses(on)
    return open
      .filter(
        (w) =>
          w.on >= plus(targetDate, -1) ||
          (w.on >= plus(targetDate, -7) && w.sets !== 60) ||
          w.on < on
      )
      .map((w) => `${w.on} at ${w.sets}%`)
  }

  it.each(['3+', 'new'] as const)(
    'keep the last week light and the days before the date free, for every change (%s)',
    async (strengthTrainingExperience) => {
      const wrong: string[] = []
      for (const days of [15, 22, 28, 29, 30, 34, 35, 36, 56, 57, 84])
        for (const [from, to] of changes) {
          const targetDate = plus(START, days)
          const me = await athlete({
            targetDate,
            strengthTrainingExperience,
            selectedTrainingDays: from,
          })
          await me.changeDays(START, to)
          const found = await broken(me, START, targetDate)
          if (found.length) wrong.push(`${days} days, ${from} to ${to}: ${found}`)
        }
      expect(wrong).toEqual([])
    }
  )

  it.each([
    // Friday to Monday, Tuesday, Thursday and Friday: Tuesday the 5th has both behind it
    ['2027-01-05', 35, [5], [1, 2, 4, 5], 2, '2027-01-11'],
    // Thursday is ahead, so this week takes the new days
    ['2027-01-05', 35, [5], [4, 6], 1, '2027-01-07'],
    ['2027-01-04', 30, [3, 5], [2, 4, 6], 1, '2027-01-05'],
  ])(
    'on %s start in a week whose workouts are all ahead',
    async (on, days, from, to, week, starts) => {
      const targetDate = plus(START, days)
      const me = await athlete({ targetDate, selectedTrainingDays: from })
      expect(await me.changeDays(on, to)).toMatchObject({ phase: 'GPP', week, startDate: starts })
      expect(await broken(me, on, targetDate)).toEqual([])
    }
  )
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
