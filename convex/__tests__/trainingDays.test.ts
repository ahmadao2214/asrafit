import fixture from '../../jest/trainingDatesFixture.json'
import { isoDate } from '../athleteClock'
import {
  calendarWeeks,
  daysAfterCheckIn,
  defaultTrainingDays,
  PHASES,
  trainingSchedule,
  workoutCounts,
  type Phase,
  type TrainingDaySet,
  type WorkoutSlot,
} from '../trainingDays'
import { dateToDayNumber, plannedIn, weekOf } from '../../lib/weeksOnPlan'

/** January 2030: the 7th is a Monday, and the 21st starts week 3. */
const date = (day: number, hour = 0) => new Date(2030, 0, day, hour)
const iso = (day: number) => isoDate(date(day))
const at = (phase: Phase, week: number, day = 1): WorkoutSlot => ({ phase, week, day })
const set = (phase: Phase, week: number, start: number, days: number[]): TrainingDaySet => ({
  phase,
  week,
  startDate: iso(start),
  days,
})
const intake = (days: number[]) => ({
  preferredTrainingDaysPerWeek: days.length,
  selectedTrainingDays: days,
})
const MON_WED_FRI = intake([1, 3, 5])

type Program = Parameters<typeof trainingSchedule>[0]
const program = (over: Partial<Program> = {}): Program => ({
  currentPhase: 'GPP',
  createdAt: date(7, 9).getTime(),
  weeksPerPhase: 4,
  ...over,
})

/** The day of January each workout of a week falls on (32 is February 1). */
const datesOf = (schedule: ReturnType<typeof trainingSchedule>, phase: Phase, week: number) =>
  schedule.slots
    .filter((s) => s.phase === phase && s.week === week)
    .map((s) => Math.round((schedule.dateOf(s).getTime() - date(0).getTime()) / 86_400_000))

describe('a program with no record', () => {
  // Every date of a three-week-a-phase program, in days from its start, read
  // from getFullProgramCalendar before training days had a record (09d8f474)
  it.each([
    ['monday', 7],
    ['thursday', 10],
  ] as const)('keeps every date it had, for all 127 choices from a %s', (name, start) => {
    const choices = Object.entries(fixture[name])
    expect(choices).toHaveLength(127)
    const wrong: string[] = []
    for (const [key, dates] of choices) {
      const days = [...key].map(Number)
      const schedule = trainingSchedule(
        program({ createdAt: date(start, 9).getTime(), weeksPerPhase: 3 }),
        intake(days)
      )
      const expected = dates.split(' ').map((n) => iso(start + Number(n)))
      if (schedule.slots.map((s) => isoDate(schedule.dateOf(s))).join() !== expected.join())
        wrong.push(`${key}: dates`)
      // And back: the slot on each date, and none on the days between
      for (let d = -1; d <= 70; d++) {
        const index = expected.indexOf(iso(start + d))
        const slot = schedule.slotOn(date(start + d, 15))
        if ((slot ? schedule.position(slot) : -1) !== index) wrong.push(`${key}: day ${d}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('takes the usual days for a number of days a week, three when it is unknown', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => defaultTrainingDays(n).length)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ])
    expect(defaultTrainingDays(0)).toEqual([1, 3, 5])
    expect(trainingSchedule(program(), null).trainingDays(at('GPP', 1))).toEqual([1, 3, 5])
  })

  it('counts progress by the number of days, and dates by the days themselves', () => {
    const mismatch = { preferredTrainingDaysPerWeek: 4, selectedTrainingDays: [1, 3, 5] }
    expect(workoutCounts(program(), mismatch).workoutsInPhase('GPP')).toBe(16)
    expect(trainingSchedule(program(), mismatch).workoutsInPhase('GPP')).toBe(12)
    expect(workoutCounts(program(), null).workoutsInPhase('GPP')).toBe(16)
  })

  it('reads a date with the anchor that owns its phase, current phase first', () => {
    const anchors = (spp: number) => ({
      GPP: date(7).getTime(),
      SPP: date(spp).getTime(),
      SSP: date(spp).getTime(),
    })
    // Conditioning two weeks late: January 30 is still Build's week 4
    const late = program({ currentPhase: 'SPP', calendarAnchors: anchors(21) })
    expect(trainingSchedule(late, MON_WED_FRI).slotOn(date(30))).toEqual(at('GPP', 4, 2))
    // Where both hold the date, the current phase wins
    const shared = program({ currentPhase: 'SPP', calendarAnchors: anchors(0) })
    expect(trainingSchedule(shared, MON_WED_FRI).slotOn(date(30))).toMatchObject({ phase: 'SPP' })
    expect(trainingSchedule(late, MON_WED_FRI).slotOn(date(1))).toBeNull()
  })
})

describe('a record of days', () => {
  const change = (days: number[], over: Partial<Program> = {}) =>
    trainingSchedule(program({ trainingDaySets: [set('GPP', 3, 21, days)], ...over }), MON_WED_FRI)

  it.each([
    ['more days', [1, 2, 4, 6], [21, 22, 24, 26], [28, 29, 31, 33]],
    ['fewer days', [1, 5], [21, 25], [28, 32]],
    ['different days', [2, 4, 6], [22, 24, 26], [29, 31, 33]],
  ])('%s: past weeks keep their dates, the change starts in its week', (_, days, w3, w4) => {
    const schedule = change(days)
    expect(datesOf(schedule, 'GPP', 1)).toEqual([7, 9, 11])
    expect(datesOf(schedule, 'GPP', 2)).toEqual([14, 16, 18])
    expect(datesOf(schedule, 'GPP', 3)).toEqual(w3)
    expect(datesOf(schedule, 'GPP', 4)).toEqual(w4)
    // And carries on through the later phases
    expect(datesOf(schedule, 'SPP', 1)).toEqual(w3.map((d) => d + 14))
    expect(datesOf(schedule, 'SSP', 4)).toEqual(w3.map((d) => d + 63))
    expect(schedule.lastSlot).toEqual(at('SSP', 4, days.length))
  })

  it('all 127 choices: right dates after the change, untouched dates before it', () => {
    const wrong: string[] = []
    // A Monday start, and a Thursday start whose weeks run Fri, Mon, Wed
    for (const [start, weekStart] of [
      [7, 21],
      [10, 25],
    ]) {
      const created = { createdAt: date(start, 9).getTime() }
      const before = trainingSchedule(program(created), MON_WED_FRI)
      for (let mask = 1; mask < 128; mask++) {
        const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => mask & (1 << d))
        const after = trainingSchedule(
          program({ ...created, trainingDaySets: [set('GPP', 3, weekStart, days)] }),
          MON_WED_FRI
        )
        const name = `${start}: ${days}`
        for (const week of [1, 2])
          if (datesOf(after, 'GPP', week).join() !== datesOf(before, 'GPP', week).join())
            wrong.push(`${name}: week ${week} moved`)
        // Every date from the start of week 3 to the end of the program
        const expected: string[] = []
        for (let d = weekStart; d < weekStart + 70; d++)
          if (days.includes(date(d).getDay())) expected.push(iso(d))
        const planned = after.slots.slice(6).map((s) => isoDate(after.dateOf(s)))
        if (planned.join() !== expected.join()) wrong.push(`${name}: dates`)
        const total = 6 + days.length * 10
        if (after.slots.length !== total) wrong.push(`${name}: total`)
        if (after.workoutsInPhase('GPP') !== 6 + days.length * 2) wrong.push(`${name}: phase`)
        after.slots.forEach((s, i) => {
          if (after.position(s) !== i) wrong.push(`${name}: position ${i}`)
        })
      }
    }
    expect(wrong).toEqual([])
  })

  it('a week that starts on a Friday runs from Friday', () => {
    const schedule = trainingSchedule(
      program({
        createdAt: date(10, 9).getTime(),
        trainingDaySets: [set('GPP', 3, 25, [1, 4, 5])],
      }),
      MON_WED_FRI
    )
    expect(datesOf(schedule, 'GPP', 2)).toEqual([18, 21, 23])
    expect(datesOf(schedule, 'GPP', 3)).toEqual([25, 28, 31])
  })

  it('finds places and slots in a phase that mixes three and four a week', () => {
    const schedule = change([1, 2, 4, 6])
    expect(schedule.workoutsInPhase('GPP')).toBe(14)
    expect(schedule.workoutsInPhase('SPP')).toBe(16)
    expect(schedule.slotAt('GPP', 5)).toEqual(at('GPP', 2, 3))
    expect(schedule.slotAt('GPP', 9)).toEqual(at('GPP', 3, 4))
    expect(schedule.slotAt('GPP', 10)).toEqual(at('GPP', 4, 1))
    expect(schedule.slotOn(date(26))).toEqual(at('GPP', 3, 4))
    expect(schedule.slotOn(date(23))).toBeNull()
  })

  it('an entry that names no days changes nothing', () => {
    const before = trainingSchedule(program(), MON_WED_FRI)
    const empty = trainingSchedule(
      program({ trainingDaySets: [set('GPP', 3, 21, [])], nextPhaseDays: [] }),
      MON_WED_FRI
    )
    expect(empty.slots.map((s) => isoDate(empty.dateOf(s)))).toEqual(
      before.slots.map((s) => isoDate(before.dateOf(s)))
    )
  })

  it('days chosen for the next phase leave the current one alone', () => {
    const schedule = trainingSchedule(program({ nextPhaseDays: [2, 4] }), MON_WED_FRI)
    expect(datesOf(schedule, 'GPP', 4)).toEqual([28, 30, 32])
    expect(schedule.workoutsInPhase('GPP')).toBe(12)
    expect(datesOf(schedule, 'SPP', 1)).toEqual([36, 38])
    expect(datesOf(schedule, 'SSP', 1)).toEqual([64, 66])
    // In the last phase they are for the next cycle, which isn't on this calendar
    const last = { currentPhase: 'SSP' as const, trainingDaySets: [set('GPP', 3, 21, [1, 4])] }
    const before = trainingSchedule(program(last), MON_WED_FRI)
    const after = trainingSchedule(program({ ...last, nextPhaseDays: [2] }), MON_WED_FRI)
    expect(after.slots.map(after.dateOf)).toEqual(before.slots.map(before.dateOf))
  })

  it('the later of two sets for the same week wins', () => {
    const schedule = trainingSchedule(
      program({ trainingDaySets: [set('GPP', 3, 21, [1, 2]), set('GPP', 3, 21, [4])] }),
      MON_WED_FRI
    )
    expect(datesOf(schedule, 'GPP', 3)).toEqual([24])
  })

  it('counts progress by the record, whatever number the intake holds', () => {
    const recorded = program({ trainingDaySets: [set('GPP', 1, 7, [2, 4])] })
    expect(workoutCounts(recorded, MON_WED_FRI).workoutsInPhase('GPP')).toBe(8)
  })
})

/** The entry a check-in adds also says when it was done. */
const checkedIn = (day: number, entry: TrainingDaySet) => ({
  ...entry,
  checkInAt: date(day, 18).getTime(),
})

describe('a check-in with a record', () => {
  const change = set('GPP', 3, 21, [1, 2, 4, 6])
  /** The program after a check-in on a day of January. */
  const checkIn = (before: Program, next: Phase, day: number): Program => ({
    ...before,
    currentPhase: next,
    ...daysAfterCheckIn(before, MON_WED_FRI, next, date(day, 18).getTime()),
  })

  it('without a record, stores none', () => {
    expect(daysAfterCheckIn(program(), MON_WED_FRI, 'SPP', date(35).getTime())).not.toHaveProperty(
      'trainingDaySets'
    )
  })

  it('late: the next phase counts from the check-in and keeps the days', () => {
    // Conditioning was due on February 4 (35) and starts on the 13th (44)
    const spp = checkIn(program({ trainingDaySets: [change] }), 'SPP', 44)
    expect(spp.trainingDaySets).toEqual([change])
    const schedule = trainingSchedule(spp, MON_WED_FRI)
    expect(datesOf(schedule, 'GPP', 2)).toEqual([14, 16, 18])
    expect(datesOf(schedule, 'GPP', 3)).toEqual([21, 22, 24, 26])
    expect(datesOf(schedule, 'SPP', 1)).toEqual([45, 47, 49, 50])
    // The phase still to come follows the late one
    expect(datesOf(schedule, 'SSP', 1)).toEqual([73, 75, 77, 78])
  })

  it('early: the next phase follows the last week, even one that starts on another weekday', () => {
    // Weeks start on Thursdays by the anchor and on Fridays by the record;
    // the last one runs February 1 (32) to February 7 (38)
    const before = program({
      createdAt: date(10, 9).getTime(),
      trainingDaySets: [set('GPP', 3, 25, [1, 4])],
    })
    expect(datesOf(trainingSchedule(before, MON_WED_FRI), 'GPP', 4)).toEqual([35, 38])
    const spp = trainingSchedule(checkIn(before, 'SPP', 36), MON_WED_FRI)
    expect(datesOf(spp, 'SPP', 1)).toEqual([42, 45])
  })

  it('a repeat runs the new days from week 1, on its own dates', () => {
    const again = checkIn(program({ trainingDaySets: [change] }), 'GPP', 42)
    expect(again.trainingDaySets).toEqual([change, checkedIn(42, set('GPP', 1, 42, change.days))])
    const schedule = trainingSchedule(again, MON_WED_FRI)
    expect(datesOf(schedule, 'GPP', 1)).toEqual([42, 43, 45, 47])
    expect(datesOf(schedule, 'GPP', 3)).toEqual([56, 57, 59, 61])
    expect(schedule.workoutsInPhase('GPP')).toBe(16)
  })

  it('a repeat before the changed week’s planned date still starts from week 1', () => {
    // Ahead of the calendar: finished on the 18th, the change was for the 21st
    const schedule = trainingSchedule(
      checkIn(program({ trainingDaySets: [change] }), 'GPP', 18),
      MON_WED_FRI
    )
    expect(datesOf(schedule, 'GPP', 1)).toEqual([19, 21, 22, 24])
    expect(datesOf(schedule, 'GPP', 3)).toEqual([33, 35, 36, 38])
  })

  it('repeating a later phase leaves the phase before it alone', () => {
    const before = program({
      currentPhase: 'SPP',
      trainingDaySets: [change, set('SPP', 2, 42, [3])],
    })
    const schedule = trainingSchedule(checkIn(before, 'SPP', 70), MON_WED_FRI)
    expect(datesOf(schedule, 'GPP', 2)).toEqual([14, 16, 18])
    expect(datesOf(schedule, 'GPP', 4)).toEqual([28, 29, 31, 33])
    expect(datesOf(schedule, 'SPP', 1)).toEqual([72])
    expect(datesOf(schedule, 'SPP', 2)).toEqual([79])
  })

  it('a new cycle after Sharpen starts Build with the latest days', () => {
    const before = program({
      currentPhase: 'SSP',
      trainingDaySets: [change, set('SSP', 2, 70, [0, 3])],
    })
    const next = checkIn(before, 'GPP', 98)
    const schedule = trainingSchedule(next, MON_WED_FRI)
    for (const phase of PHASES) expect(schedule.workoutsInPhase(phase)).toBe(8)
    // April 8, a Monday: Wednesday, then Sunday
    expect(datesOf(schedule, 'GPP', 1)).toEqual([100, 104])
    expect(datesOf(schedule, 'GPP', 3)).toEqual([114, 118])
    // A change in the new cycle, and its own repeat
    const changed = {
      ...next,
      trainingDaySets: [...next.trainingDaySets!, set('GPP', 2, 105, [1])],
    }
    expect(trainingSchedule(changed, MON_WED_FRI).workoutsInPhase('GPP')).toBe(5)
    expect(trainingSchedule(checkIn(changed, 'GPP', 130), MON_WED_FRI).workoutsInPhase('GPP')).toBe(
      4
    )
  })

  it('days chosen for the next phase start on the check-in date', () => {
    const saved = program({ trainingDaySets: [change], nextPhaseDays: [2, 4] })
    const spp = checkIn(saved, 'SPP', 44)
    expect(spp.trainingDaySets).toEqual([change, checkedIn(44, set('SPP', 1, 44, [2, 4]))])
    expect(spp.nextPhaseDays).toBeUndefined()
    const schedule = trainingSchedule(spp, MON_WED_FRI)
    expect(datesOf(schedule, 'GPP', 4)).toEqual([28, 29, 31, 33])
    expect(datesOf(schedule, 'SPP', 1)).toEqual([45, 50])
    // Repeating the phase instead, or starting a new cycle: they apply there
    const again = checkIn(saved, 'GPP', 44)
    expect(again.trainingDaySets).toEqual([change, checkedIn(44, set('GPP', 1, 44, [2, 4]))])
    expect(trainingSchedule(again, MON_WED_FRI).workoutsInPhase('GPP')).toBe(8)
    const cycle = checkIn({ ...saved, currentPhase: 'SSP' }, 'GPP', 98)
    expect(cycle.trainingDaySets).toEqual([change, checkedIn(98, set('GPP', 1, 98, [2, 4]))])
  })

  it('a first choice made for the next phase starts the record', () => {
    const spp = checkIn(program({ nextPhaseDays: [2, 4] }), 'SPP', 44)
    expect(spp.trainingDaySets).toEqual([checkedIn(44, set('SPP', 1, 44, [2, 4]))])
    expect(datesOf(trainingSchedule(spp, MON_WED_FRI), 'GPP', 4)).toEqual([28, 30, 32])
  })
})

describe('workouts planned in a Sunday-to-Saturday week', () => {
  const planned = (over: Partial<Program>, day: number) =>
    calendarWeeks(program(over), MON_WED_FRI)!.due(weekOf(dateToDayNumber(iso(day))))

  it('says nothing without a record', () => {
    expect(calendarWeeks(program(), MON_WED_FRI)).toBeUndefined()
  })

  it('counts the days in force on each date', () => {
    const trainingDaySets = [set('GPP', 3, 21, [1, 2, 4, 6])]
    expect([7, 14, 21, 28].map((day) => planned({ trainingDaySets }, day))).toEqual([3, 3, 4, 4])
    // From Friday the 25th: Monday and Wednesday of the old days, then Friday
    const midWeek = [set('GPP', 3, 25, [2, 5])]
    expect([14, 21, 28].map((day) => planned({ trainingDaySets: midWeek }, day))).toEqual([3, 3, 2])
  })

  it('keeps the weeks of an earlier run after a repeat and a new cycle', () => {
    const repeated = [set('GPP', 3, 21, [1, 2, 4, 6]), set('GPP', 1, 42, [1, 2, 4, 6])]
    expect([14, 21, 42].map((d) => planned({ trainingDaySets: repeated }, d))).toEqual([3, 4, 4])
    const cycle = [set('SSP', 1, 63, [1]), set('GPP', 1, 98, [1])]
    expect([56, 63, 98].map((d) => planned({ trainingDaySets: cycle }, d))).toEqual([3, 1, 1])
  })

  it('says the same as a list, for every week before, between and after the changes', () => {
    const records = [
      [set('GPP', 3, 25, [2, 5])],
      [set('SSP', 1, 63, [1]), set('GPP', 1, 98, [1, 3, 5, 6])],
      [set('GPP', 1, 32, [5, 6, 0])],
    ]
    for (const trainingDaySets of records) {
      const weeks = calendarWeeks(program({ trainingDaySets }), MON_WED_FRI)!
      const list = weeks.list()
      const all = Array.from({ length: 30 }, (_, i) => weekOf(dateToDayNumber(iso(1))) - 3 + i)
      expect(all.map((week) => plannedIn(list, week))).toEqual(all.map(weeks.due))
    }
  })

  it('says nothing for days that only wait for the next phase', () => {
    expect(calendarWeeks(program({ nextPhaseDays: [2] }), MON_WED_FRI)).toBeUndefined()
  })

  it('a week belongs to new days that start before its first workout', () => {
    // Saturdays, then Monday, Wednesday, Thursday and Friday from Tuesday the 15th
    const early = [set('GPP', 1, 7, [6]), set('GPP', 2, 15, [1, 3, 4, 5])]
    expect(planned({ trainingDaySets: early }, 15)).toBe(3)
    // Sundays, then the same from Monday the 14th: Sunday's came first
    const late = [set('GPP', 1, 7, [0]), set('GPP', 2, 14, [1, 3, 4, 5])]
    expect([15, 21].map((day) => planned({ trainingDaySets: late }, day))).toEqual([1, 4])
  })

  it('a change after a workout can lower what its week asks for, never raise it', () => {
    // From Friday, February 1 (32): Friday, Saturday and Sunday
    expect(planned({ trainingDaySets: [set('GPP', 1, 32, [5, 6, 0])] }, 28)).toBe(3)
    // From Friday: Mondays only, so just the Monday and Wednesday before it
    expect(planned({ trainingDaySets: [set('GPP', 1, 32, [1])] }, 28)).toBe(2)
  })
})
