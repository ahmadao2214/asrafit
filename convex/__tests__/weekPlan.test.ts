import { anchorsAfterCheckIn, programLayout, slotKey } from '../blockCompletion'
import { isoDate } from '../athleteClock'
import { mapUserWeekToTemplateWeek } from '../weekMapping'
import {
  longestPhase,
  phasesIn,
  phaseWeeks,
  templateWeekAt,
  weeksBefore,
  weeksOf,
} from '../weekPlan'
import {
  daysAfterCheckIn,
  defaultTrainingDays,
  PHASES,
  trainingSchedule,
  workoutCounts,
  type DaysProgram,
  type Phase,
} from '../trainingDays'
import { api, internal } from '../_generated/api'
import { at, clock, dayOf, iso, set, setup, useClock } from '../../jest/trainingDaysFixture'

const LENGTHS = [2, 3, 4, 5, 6, 7, 8]
const DAY_MS = 24 * 60 * 60 * 1000

/** Seven workouts for each of the four template weeks, named by their slot. */
const templates = PHASES.flatMap((phase) =>
  [1, 2, 3, 4].flatMap((week) =>
    [1, 2, 3, 4, 5, 6, 7].map((day) => ({ _id: `${phase}-W${week}D${day}`, phase, week, day }))
  )
)
const intakeOf = (days: number[]) => ({
  preferredTrainingDaysPerWeek: days.length,
  selectedTrainingDays: days,
})

/**
 * The arithmetic every reader did before `weeksOf`, kept as it was: one length
 * for all three phases. Not to be updated with the code.
 */
const before = {
  layout: (weeksPerPhase: number) =>
    PHASES.flatMap((phase) =>
      Array.from({ length: weeksPerPhase }, (_, i) => i + 1).flatMap((week) =>
        [1, 2, 3, 4, 5, 6, 7].map((day) => ({
          phase,
          week,
          day,
          templateId: `${phase}-W${mapUserWeekToTemplateWeek(week, weeksPerPhase)}D${day}`,
        }))
      )
    ),
  anchor: (from: number, startedAt: number, weeksPerPhase: number, previous: number) =>
    Math.max(startedAt - from * weeksPerPhase * 7 * DAY_MS, previous),
  /** Workout 1 is the first training day on or after the week's first date. */
  dateOf: (
    anchor: number,
    days: number[],
    weeksPerPhase: number,
    slot: { phase: Phase; week: number; day: number }
  ) => {
    const start = new Date(anchor)
    const weeks = PHASES.indexOf(slot.phase) * weeksPerPhase + slot.week - 1
    const first = new Date(start.getFullYear(), start.getMonth(), start.getDate() + weeks * 7)
    const dates = Array.from(
      { length: 7 },
      (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i)
    ).filter((date) => days.includes(date.getDay()))
    return isoDate(dates[slot.day - 1])
  },
  /** `phaseStartsFrom` in the copies of the app from before `phases`. */
  phaseStarts: ({ weekStarts, weeksPerPhase }: { weekStarts: string[]; weeksPerPhase: number }) =>
    PHASES.flatMap((phase, index) => {
      const start = weekStarts[index * weeksPerPhase]
      if (!start) return []
      return [{ phase, start }]
    }),
}

useClock()

describe('a plan with one length for every phase', () => {
  it('trains the same template weeks as before, and four weeks when none is saved', () => {
    for (const weeksPerPhase of LENGTHS)
      for (const phase of PHASES) {
        const old = Array.from({ length: weeksPerPhase }, (_, i) =>
          mapUserWeekToTemplateWeek(i + 1, weeksPerPhase)
        )
        expect(weeksOf({ weeksPerPhase }, phase)).toEqual(old)
        // A week outside the phase, as a client can ask for one
        for (let week = -1; week <= weeksPerPhase + 2; week++)
          expect(templateWeekAt({ weeksPerPhase }, { phase, week })).toBe(
            mapUserWeekToTemplateWeek(week, weeksPerPhase)
          )
      }
    expect(PHASES.map((phase) => weeksOf({}, phase))).toEqual([
      [1, 2, 3, 4],
      [1, 2, 3, 4],
      [1, 2, 3, 4],
    ])
  })

  it('counts finished phases as before', () => {
    for (const weeksPerPhase of LENGTHS)
      for (let weeks = 0; weeks <= 60; weeks++)
        expect(phasesIn({ weeksPerPhase }, weeks)).toBe(Math.floor(weeks / weeksPerPhase))
  })

  it('holds the same workout in every slot as before', () => {
    for (const weeksPerPhase of LENGTHS)
      expect(programLayout(templates, [], { weeksPerPhase })).toEqual(before.layout(weeksPerPhase))
  })

  it('falls on the same dates as before, whenever each check-in was done', () => {
    let compared = 0
    const wrong: string[] = []
    for (const weeksPerPhase of LENGTHS)
      for (const perWeek of [1, 2, 3, 4, 5, 6, 7])
        for (const late of [-9, 0, 5, 30]) {
          const days = defaultTrainingDays(perWeek)
          const intake = intakeOf(days)
          let program: DaysProgram = {
            currentPhase: 'GPP',
            createdAt: at(9),
            weeksPerPhase,
          }
          const anchors = { GPP: at(9), SPP: at(9), SSP: at(9) }
          for (const [index, phase] of PHASES.entries()) {
            if (index > 0) {
              const checkIn = at(9 + index * weeksPerPhase * 7 + late)
              const previous = anchors[PHASES[index - 1]]
              const anchor = before.anchor(index, checkIn, weeksPerPhase, previous)
              for (const later of PHASES.slice(index)) anchors[later] = anchor
              expect(anchorsAfterCheckIn(program, phase, checkIn)).toEqual(anchors)
              program = {
                ...program,
                ...daysAfterCheckIn(program, intake, phase, checkIn),
                currentPhase: phase,
              }
            }
            const schedule = trainingSchedule(program, intake)
            expect(schedule.slots).toHaveLength(weeksPerPhase * 3 * perWeek)
            for (const slot of schedule.slots) {
              const old = before.dateOf(anchors[slot.phase], days, weeksPerPhase, slot)
              const now = isoDate(schedule.dateOf(slot))
              if (now !== old)
                wrong.push(`${weeksPerPhase} ${days} ${slotKey(slot)}: ${old} ${now}`)
              compared++
            }
          }
        }
    expect(wrong).toEqual([])
    expect(compared).toBe(35280)
  })

  it('reads the same with its weeks written out', async () => {
    const written = { GPP: [1, 2, 4], SPP: [1, 2, 4], SSP: [1, 2, 4] }
    const answers = async (weekPlan?: typeof written) => {
      const s = await setup(undefined, { weeksPerPhase: 3, weekPlan })
      await s.train('W1D1', 7)
      await s.move(2, 1, 15, 8)
      const overview = PHASES.map((phase) =>
        s.me.query(api.scheduleOverrides.getPhaseOverviewWithOverrides, { phase })
      )
      return [
        await s.calendar(8),
        await s.today(9),
        await s.summary(9),
        await Promise.all(overview),
      ]
    }
    expect(await answers(written)).toEqual(await answers())
  })
})

describe('a plan whose phases differ', () => {
  const UNEVEN = { GPP: [1, 2, 4], SPP: [1, 2, 3, 4], SSP: [1, 2, 3, 4] }
  const NO_BUILD = { GPP: [], SPP: [1, 2, 3, 4], SSP: [1, 2, 4, 4] }

  it('counts each phase by its own weeks', () => {
    expect(phaseWeeks({ weekPlan: UNEVEN })).toEqual({ GPP: 3, SPP: 4, SSP: 4 })
    expect(PHASES.map((phase) => weeksBefore({ weekPlan: UNEVEN }, phase))).toEqual([0, 3, 7])
    expect(PHASES.map((phase) => weeksBefore({ weekPlan: NO_BUILD }, phase))).toEqual([0, 0, 4])
    expect(longestPhase({ weekPlan: UNEVEN })).toBe(4)
    expect(templateWeekAt({ weekPlan: NO_BUILD }, { phase: 'GPP', week: 1 })).toBeUndefined()
    // The written weeks win over what the length alone would give
    expect(templateWeekAt({ weekPlan: NO_BUILD }, { phase: 'SSP', week: 3 })).toBe(4)
  })

  it('counts a phase as finished after its own weeks, round after round', () => {
    const finished = (weekPlan: typeof UNEVEN, weeks: number[]) =>
      weeks.map((week) => phasesIn({ weekPlan }, week))
    expect(finished(UNEVEN, [2, 3, 6, 7, 10, 11, 13, 14])).toEqual([0, 1, 1, 2, 2, 3, 3, 4])
    expect(finished(NO_BUILD, [3, 4, 8, 12])).toEqual([0, 1, 2, 3])
  })

  it('counts its workouts by the calendar, not by the number of days on the intake', () => {
    const program: DaysProgram = { currentPhase: 'GPP', createdAt: at(7), weekPlan: UNEVEN }
    const intake = { preferredTrainingDaysPerWeek: 5, selectedTrainingDays: [1, 3] }
    expect(PHASES.map(workoutCounts(program, intake).workoutsInPhase)).toEqual([6, 8, 8])
  })

  // 3 weeks of Build from January 7, 4 of Train from the 28th, 4 of Sharpen from February 25
  it('lays the phases end to end, for new copies of the app and old ones', async () => {
    const s = await setup(undefined, { weekPlan: UNEVEN })
    const calendar = await s.calendar(7)
    expect(calendar.phases).toEqual([
      { phase: 'GPP', start: iso(7), weeks: 3 },
      { phase: 'SPP', start: iso(28), weeks: 4 },
      { phase: 'SSP', start: iso(56), weeks: 4 },
    ])
    expect(before.phaseStarts(calendar)).toEqual([
      { phase: 'GPP', start: iso(7) },
      { phase: 'SPP', start: iso(28) },
      { phase: 'SSP', start: iso(56) },
    ])
    expect(calendar.weekStarts).toHaveLength(12)
    expect(calendar.totalWorkouts).toBe(33)
    expect(calendar.programEndDate).toBe(iso(81))
    expect(await s.lines(7)).toEqual([
      '7 W1D1',
      '9 W1D2',
      '11 W1D3',
      '14 W2D1',
      '16 W2D2',
      '18 W2D3',
      '21 W4D1',
      '23 W4D2',
      '25 W4D3',
    ])
    expect((await s.lines(7, 'SPP'))[0]).toBe('28 SPP W1D1')
  })

  it('leaves out a phase it has no weeks for, for new copies of the app and old ones', async () => {
    const s = await setup(undefined, { weekPlan: NO_BUILD })
    const calendar = await s.calendar(7)
    expect(calendar.phases).toEqual([
      { phase: 'SPP', start: iso(7), weeks: 4 },
      { phase: 'SSP', start: iso(35), weeks: 4 },
    ])
    expect(before.phaseStarts(calendar)).toEqual([
      { phase: 'SPP', start: iso(7) },
      { phase: 'SSP', start: iso(35) },
    ])
    expect(await s.lines(7)).toEqual([])
    expect((await s.today(7))?.name).toBe('SPP W1D1')
    const outline = await s.me.query(api.gppWorkoutSessions.getHistoryOutline, {
      timezoneOffsetMinutes: dayOf(7).timezoneOffsetMinutes,
    })
    expect(outline?.phases.map(({ phase, from, to }) => [phase, from, to])).toEqual([
      ['SPP', iso(7), iso(34)],
      ['SSP', iso(35), iso(62)],
    ])
    const build = { phase: 'GPP' as const }
    expect(await s.me.query(api.scheduleOverrides.getPhaseOverviewWithOverrides, build)).toEqual([])
    expect(await s.me.query(api.scheduleOverrides.getWeekSchedule, { ...build, week: 1 })).toEqual(
      []
    )
  })

  it('brings up the check-in after its own last week, and starts the next phase there', async () => {
    const s = await setup(undefined, { weekPlan: UNEVEN })
    const build = (await s.lines(7)).map((line) => line.split(' '))
    for (const [day, name] of build) {
      expect(await s.status()).toMatchObject({ reassessmentPending: false })
      await s.train(name, Number(day))
    }
    expect(await s.status()).toMatchObject({
      reassessmentPending: true,
      completionStats: { expected: 9, completed: 9, weeksPerPhase: 3 },
    })
    // Early: Train still waits for Build's three weeks to end
    await s.checkIn(25)
    expect((await s.lines(26, 'SPP')).slice(0, 2)).toEqual(['28 SPP W1D1', '30 SPP W1D2'])
    expect((await s.lines(26, 'SSP'))[0]).toBe('56 SSP W1D1')
    expect(await s.me.query(api.userPrograms.getCurrentProgramState, {})).toMatchObject({
      phase: 'SPP',
      week: 1,
      phaseWeeks: { GPP: 3, SPP: 4, SSP: 4 },
    })
  })

  it('changes days only in the weeks a phase has', async () => {
    const s = await setup(undefined, { weekPlan: UNEVEN })
    clock.now = at(15)
    const change = { ...dayOf(15), days: [1, 2, 4] }
    const seen = await s.me.query(api.trainingDaysChange.previewTrainingDays, change)
    // Build's third week is its last: two old weeks and one new one
    expect(seen).toMatchObject({
      preview: {
        firstWeek: { phase: 'GPP', week: 3 },
        phaseTotal: { workouts: 9, endDate: iso(24) },
      },
    })
    // From inside that last week the change waits for Train, which has four
    clock.now = at(22)
    const waits = await s.me.query(api.trainingDaysChange.previewTrainingDays, {
      ...change,
      ...dayOf(22),
    })
    expect(waits).toMatchObject({
      preview: {
        waitsForCheckIn: true,
        firstWeek: { phase: 'SPP', week: 1 },
        phaseTotal: { workouts: 12 },
      },
    })
  })

  it('keeps days changed in Build through a shorter Build', () => {
    const program: DaysProgram = {
      currentPhase: 'GPP',
      createdAt: at(7),
      weekPlan: UNEVEN,
      trainingDaySets: [set('GPP', 2, 14, [2, 4])],
    }
    const schedule = trainingSchedule(program, intakeOf([1, 3, 5]))
    expect(isoDate(schedule.weekStart({ phase: 'SPP', week: 1 }))).toBe(iso(28))
    const after = daysAfterCheckIn(program, intakeOf([1, 3, 5]), 'SPP', at(24))
    // Train's first week is the plan's fourth, so it still opens on the 28th
    const { calendarAnchors } = after
    const train = trainingSchedule(
      { ...program, ...after, calendarAnchors, currentPhase: 'SPP' },
      intakeOf([1, 3, 5])
    )
    expect(isoDate(train.weekStart({ phase: 'SPP', week: 1 }))).toBe(iso(28))
  })

  it('tells the assistant about the phase the athlete is in', async () => {
    const s = await setup(undefined, { weekPlan: UNEVEN })
    const who = { clerkId: 'clerk_d' }
    const read = await s.t.query(internal.chatHands.readProgram, { ...who, ...dayOf(7) })
    expect(read?.weeksPerPhase).toBe(3)
    const pastTheEnd = await s.t.query(internal.chatHands.previewSwap, {
      ...who,
      slotA: { phase: 'GPP', week: 1, day: 1 },
      slotB: { phase: 'GPP', week: 4, day: 1 },
    })
    expect(pastTheEnd).toMatchObject({ reason: 'out_of_range' })
  })
})
