import {
  applyScheduleMove,
  canMove,
  calendarWeekOffset,
  fixedReason,
  isoDate,
  monthCellLabel,
  monthScheduleFrom,
  moveDoneSpoken,
  moveFailureNotice,
  moveRefusal,
  phaseStartsFrom,
  phaseUnlockNote,
  pickedWorkout,
  programNotice,
  scheduleDays,
  scheduleTargets,
  scorebugFrom,
  sessionMeta,
  shortDateLabel,
  todayFrom,
  todayPausedFrom,
  todayWorkoutFrom,
  todayFinalFrom,
  firstLiftOf,
  upcomingFrom,
  weekRangeLabel,
  weekScheduleFrom,
  weekStart,
  checkInFrom,
  type CalendarDataInput,
  type UnfinishedWorkoutInput,
  type CalendarWorkoutInput,
  type PrescriptionInput,
  type ScheduleDay,
  type SessionInput,
} from '../trainingScreens'
import { dateToDayNumber } from '../weeksOnPlan'

// Wednesday, Nov 25, 2026, mid-morning local time.
const NOW = new Date(2026, 10, 25, 9, 30)
const DAY_MS = 24 * 60 * 60 * 1000

function workout(overrides: Partial<CalendarWorkoutInput> = {}): CalendarWorkoutInput {
  return {
    templateId: 't-default',
    name: 'Lower Body Foundation',
    phase: 'GPP',
    week: 4,
    day: 3,
    exerciseCount: 5,
    estimatedDurationMinutes: 45,
    isCompleted: false,
    ...overrides,
  }
}

/** Nov 22–28, 2026: Mon and Tue done, Wed today, Fri and Sat to come; Sun and Thu rest. */
const WEEK: CalendarDataInput = {
  '2026-11-22': { workouts: [] },
  '2026-11-23': {
    workouts: [
      workout({
        templateId: 't1',
        name: 'Power & Conditioning',
        day: 1,
        estimatedDurationMinutes: 35,
        isCompleted: true,
      }),
    ],
  },
  '2026-11-24': {
    workouts: [
      workout({
        templateId: 't2',
        name: 'Upper Push/Pull',
        day: 2,
        estimatedDurationMinutes: 40,
        isCompleted: true,
      }),
    ],
  },
  '2026-11-25': { workouts: [workout({ templateId: 't3', day: 3 })] },
  '2026-11-26': { workouts: [] },
  '2026-11-27': {
    workouts: [
      workout({
        templateId: 't4',
        name: 'Upper Push/Pull',
        day: 4,
        estimatedDurationMinutes: 40,
      }),
    ],
  },
  '2026-11-28': {
    workouts: [
      workout({
        templateId: 't5',
        name: 'Power & Conditioning',
        day: 5,
        estimatedDurationMinutes: 35,
      }),
    ],
  },
}

const STATE = {
  phase: 'GPP',
  week: 4,
  day: 3,
  weeksPerPhase: 4,
  seasonStartsAt: NOW.getTime() + 56 * DAY_MS,
}

const PRESCRIPTIONS: PrescriptionInput[] = [
  {
    exerciseId: 'foam',
    sets: 1,
    reps: '60s',
    orderIndex: 0,
    section: 'warmup',
    exercise: { name: 'Foam Roll' },
  },
  {
    exerciseId: 'rdl',
    sets: 3,
    reps: '8',
    orderIndex: 3,
    section: 'main',
    exercise: { name: 'Single-Leg RDL' },
  },
  {
    exerciseId: 'squat',
    sets: 4,
    reps: '6',
    orderIndex: 1,
    section: 'main',
    exercise: { name: 'Back Squat' },
  },
  {
    exerciseId: 'trap',
    sets: 3,
    reps: '5',
    orderIndex: 2,
    section: 'main',
    exercise: { name: 'Trap Bar Deadlift' },
  },
]

describe('dates', () => {
  it('writes the week range within a month and across months, with no year', () => {
    expect(weekRangeLabel(new Date(2026, 10, 22))).toBe('Nov 22 – 28')
    expect(weekRangeLabel(new Date(2026, 10, 29))).toBe('Nov 29 – Dec 5')
    expect(weekRangeLabel(new Date(2026, 11, 27))).toBe('Dec 27 – Jan 2')
  })

  it('starts the week on Sunday and writes local ISO dates', () => {
    expect(isoDate(weekStart(NOW))).toBe('2026-11-22')
    expect(shortDateLabel(NOW)).toBe('Wed, Nov 25')
  })
})

describe('small pieces', () => {
  it('leaves zero parts out of the session meta', () => {
    expect(sessionMeta({ minutes: 45, exerciseCount: 5 })).toBe('45 min · 5 exercises')
    expect(sessionMeta({ minutes: 0, exerciseCount: 1 })).toBe('1 exercise')
    expect(sessionMeta({ minutes: 40 })).toBe('40 min')
  })

  it('labels a month cell with the first word of the name', () => {
    expect(monthCellLabel('Upper Push/Pull')).toBe('Upper')
    expect(monthCellLabel('Lower Body A - Strength')).toBe('Lower')
  })
})

describe('scorebugFrom', () => {
  it('counts plan weeks and the phase step of three, with no season cell even when a first game is dated', () => {
    expect(scorebugFrom(STATE)).toEqual({
      week: 4,
      phase: 'Build',
      phaseStep: 1,
      phaseOf: 3,
    })
  })

  it('reads the plan week from the phase length in the data', () => {
    const bug = scorebugFrom({
      phase: 'SPP',
      week: 1,
      day: 1,
      weeksPerPhase: 3,
      seasonStartsAt: null,
    })
    expect(bug).toEqual({ week: 4, phase: 'Train', phaseStep: 2, phaseOf: 3 })
  })

  it('counts the weeks each phase really has, when the server says', () => {
    const uneven = { ...STATE, weeksPerPhase: 5, phaseWeeks: { GPP: 3, SPP: 4, SSP: 5 } }
    expect(scorebugFrom({ ...uneven, phase: 'SPP', week: 2 }).week).toBe(5)
    expect(scorebugFrom({ ...uneven, phase: 'SSP', week: 5 }).week).toBe(12)
  })
})

describe('Today', () => {
  it('builds the card from the workout and the session, with no week on it', () => {
    const template = {
      _id: 't3',
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 45,
      exercises: PRESCRIPTIONS,
      done: false,
    }
    const card = todayWorkoutFrom(template, null)
    expect(card).toMatchObject({
      name: 'Lower Body Foundation',
      minutes: 45,
      exerciseCount: 3,
      done: false,
    })
    // The card names the workout and counts its lifts; it lists none
    expect(card).not.toHaveProperty('lifts')
    // The week is on Today's date row, not the card: no week line, no week bars
    expect(card).not.toHaveProperty('weekLabel')
    expect(card).not.toHaveProperty('segments')
    expect(todayWorkoutFrom({ ...template, estimatedDurationMinutes: 0 }, null).minutes).toBeNull()
  })

  it('takes done from the server, whatever the session says', () => {
    const template = { _id: 't1', name: 'Power & Conditioning', exercises: PRESCRIPTIONS }
    const done = (serverSays: boolean, session: { status: string } | null | undefined) =>
      todayWorkoutFrom({ ...template, done: serverSays }, session).done
    // A redo the athlete discarded, no session at all, or one still loading
    for (const session of [{ status: 'abandoned' }, null, undefined])
      expect(done(true, session)).toBe(true)
    expect(done(false, { status: 'completed' })).toBe(false)
  })

  describe('Up next', () => {
    const rows = (...args: Parameters<typeof upcomingFrom>) =>
      upcomingFrom(...args).map((u) => `${u.dayShort} ${u.date} ${u.name}`)

    it("skips today's workout, done ones, and locked phases", () => {
      const calendar: CalendarDataInput = {
        ...WEEK,
        '2026-11-27': {
          workouts: [workout({ templateId: 'locked', phase: 'SPP', isLocked: true })],
        },
      }
      expect(
        upcomingFrom(calendar, NOW, { phase: 'GPP' }, { phase: 'GPP', week: 4, day: 3 })
      ).toEqual([
        {
          dayShort: 'SAT',
          dayName: 'Saturday',
          date: 28,
          month: null,
          dateISO: '2026-11-28',
          name: 'Power & Conditioning',
          meta: '35 min · 5 exercises',
          templateId: 't5',
          slot: { phase: 'GPP', week: 4, day: 5 },
          exerciseCount: 5,
        },
      ])
      expect(upcomingFrom(null, NOW, { phase: 'GPP' })).toEqual([])
    })

    it("starts with today's own workout when the one finished today was Monday's", () => {
      const next = upcomingFrom(WEEK, NOW, { phase: 'GPP' }, { phase: 'GPP', week: 4, day: 1 })
      expect(next.map((u) => [u.dayShort, u.date, u.meta])).toEqual([
        ['WED', 25, '45 min · 5 exercises · Today'],
        ['FRI', 27, '40 min · 5 exercises'],
      ])
    })

    it('puts a missed workout before later ones, and before one due today', () => {
      const missed = {
        ...WEEK,
        '2026-11-24': { workouts: [workout({ name: 'Missed', day: 2 })] },
      }
      expect(rows(missed, NOW, { phase: 'GPP' }, null, 3)).toEqual([
        'TUE 24 Missed',
        'WED 25 Lower Body Foundation',
        'FRI 27 Upper Push/Pull',
      ])
    })

    it('leaves out a missed workout from the free day before the date on', () => {
      const calendar: CalendarDataInput = {
        '2026-11-23': { workouts: [workout({ name: 'Missed' })] },
        '2026-11-25': { workouts: [workout({ name: 'Moved to today', day: 2 })] },
        '2026-11-30': { workouts: [workout({ name: 'After the date', day: 3 })] },
      }
      const names = (freeFrom?: string) =>
        upcomingFrom(calendar, NOW, { phase: 'GPP', freeFrom }, null, 3).map((u) => u.name)
      const all = ['Missed', 'Moved to today', 'After the date']
      expect(names()).toEqual(all)
      expect(names('2026-11-26')).toEqual(all)
      expect(names('2026-11-25')).toEqual(all.slice(1))
    })

    it("keeps the other week's copy of today's workout: a different slot is a different workout", () => {
      const repeated: CalendarDataInput = {
        '2026-11-25': { workouts: [workout({ templateId: 'rep', week: 2, day: 1 })] },
        '2026-12-02': { workouts: [workout({ templateId: 'rep', week: 3, day: 1 })] },
      }
      const next = upcomingFrom(repeated, NOW, { phase: 'GPP' }, { phase: 'GPP', week: 2, day: 1 })
      expect(next.map((u) => u.slot)).toEqual([{ phase: 'GPP', week: 3, day: 1 }])
    })

    it('lists both workouts of a day that has two', () => {
      const two: CalendarDataInput = {
        '2026-11-26': { workouts: [workout({ name: 'A' }), workout({ name: 'B', day: 4 })] },
      }
      expect(rows(two, NOW, { phase: 'GPP' })).toEqual(['THU 26 A', 'THU 26 B'])
    })

    it('leaves out what a finished phase left undone, except where the athlete moved it ahead', () => {
      const calendar: CalendarDataInput = {
        '2026-11-20': { workouts: [workout({ name: 'Left undone', week: 4, day: 5 })] },
        '2026-11-23': { workouts: [workout({ name: 'Moved, missed', movedFrom: '2026-11-18' })] },
        '2026-11-27': { workouts: [workout({ name: 'Moved ahead', movedFrom: '2026-11-19' })] },
        '2026-11-28': { workouts: [workout({ name: 'Not due yet', week: 4, day: 6 })] },
        '2026-11-30': { workouts: [workout({ name: 'Train', phase: 'SPP', week: 1, day: 1 })] },
      }
      expect(rows(calendar, NOW, { phase: 'SPP' })).toEqual(['FRI 27 Moved ahead', 'MON 30 Train'])
    })

    it('says the month of a workout a week or more away, either way', () => {
      const calendar: CalendarDataInput = {
        '2026-11-18': { workouts: [workout({ day: 1 })] },
        '2026-12-01': { workouts: [workout({ day: 2 })] },
        '2026-12-02': { workouts: [workout({ day: 3 })] },
      }
      expect(upcomingFrom(calendar, NOW, { phase: 'GPP' }, null, 3).map((u) => u.month)).toEqual([
        'Nov',
        null,
        'Dec',
      ])
    })
  })

  it('has no scorebug, workout, or Up next before there is a program', () => {
    expect(
      todayFrom({
        now: NOW,
        state: null,
        workout: null,
        todaySession: null,
        calendar: WEEK,
      })
    ).toEqual({
      dateLabel: 'Wednesday, Nov 25',
      scorebug: null,
      workout: null,
      upNext: null,
      upcoming: [],
      checkIn: null,
      streak: null,
    })
  })

  it('lists the next two sessions under the board, the first being Up next', () => {
    const today = todayFrom({
      now: NOW,
      state: STATE,
      workout: null,
      todaySession: null,
      calendar: WEEK,
    })
    expect(today.upcoming?.map((u) => `${u.dayShort} ${u.date}`)).toEqual(['WED 25', 'FRI 27'])
    expect(today.upcoming?.[0]).toEqual(today.upNext)
  })

  it('is a rest day when there is no workout, and carries the check-in in words', () => {
    const today = todayFrom({
      now: NOW,
      state: STATE,
      workout: null,
      todaySession: null,
      calendar: WEEK,
      checkInPhase: 'GPP',
    })
    expect(today.workout).toBeNull()
    expect(today.upNext?.name).toBe('Lower Body Foundation')
    expect(today.checkIn).toMatchObject({ phase: 'Build', next: 'Train' })
  })
})

describe('checkInFrom', () => {
  const slot = (phase: string, week: number, day: number, name: string) => ({
    templateId: `${phase}-${week}-${day}`,
    name,
    phase,
    week,
    day,
    exerciseCount: 5,
    estimatedDurationMinutes: 40,
    isCompleted: false,
    isLocked: true,
  })
  const calendar = {
    '2026-12-07': { workouts: [slot('SPP', 1, 2, 'Speed & Agility')] },
    '2026-12-06': { workouts: [slot('SPP', 1, 1, 'Lower Body Power')] },
    '2026-12-13': { workouts: [slot('SPP', 2, 1, 'Lower Body Power')] },
    '2026-12-01': { workouts: [slot('GPP', 4, 4, 'Conditioning')] },
  }

  it("previews the next phase's first week in day order, and nothing after it", () => {
    const checkIn = checkInFrom('GPP', calendar)
    expect(checkIn.phase).toBe('Build')
    expect(checkIn.next).toBe('Train')
    expect(checkIn.preview.map((row) => row.name)).toEqual(['Lower Body Power', 'Speed & Agility'])
    expect(checkIn.preview[0].meta).toBe('40 min · 5 exercises')
  })

  it('has no next phase after Sharpen, and no preview without a calendar', () => {
    expect(checkInFrom('SSP', calendar)).toEqual({ phase: 'Sharpen', next: null, preview: [] })
    expect(checkInFrom('GPP', null).preview).toEqual([])
  })

  it('follows the server where a plan for a date skips a phase or starts over', () => {
    const calendar = { '2026-12-06': { workouts: [slot('SSP', 1, 1, 'Speed')] } }
    expect(checkInFrom('GPP', calendar, 'SSP')).toMatchObject({
      next: 'Sharpen',
      preview: [{ name: 'Speed' }],
    })
    expect(checkInFrom('SPP', calendar, null)).toEqual({ phase: 'Train', next: null, preview: [] })
  })
})

describe('todayPausedFrom', () => {
  const template = {
    _id: 't3',
    name: 'Lower Body Foundation',
    estimatedDurationMinutes: 45,
    exercises: PRESCRIPTIONS,
  }
  const session: SessionInput = {
    _id: 's1',
    templateId: 't3',
    status: 'in_progress',
    startedAt: NOW.getTime() - 30 * 60 * 1000,
    pausedAt: NOW.getTime() - 5 * 60 * 1000,
    pausedSeconds: 7 * 60,
    exercises: [
      { completed: true, skipped: false },
      { completed: false, skipped: false },
      { completed: true, skipped: false },
      { completed: false, skipped: true },
    ],
    exerciseOrder: [0, 2, 3, 1],
  }

  it("follows the session's order: logged or skipped lifts are done, then the next one", () => {
    const paused = todayPausedFrom({
      now: NOW,
      session,
      workout: template,
    })
    expect(paused.lifts.map((l) => `${l.name}: ${l.status}`)).toEqual([
      'Back Squat: done',
      'Trap Bar Deadlift: done',
      'Single-Leg RDL: next',
    ])
    expect([paused.doneCount, paused.total]).toEqual([2, 3])
    // 25 minutes to the pause, less 7 paused earlier.
    expect(paused.elapsedMinutes).toBe(18)
    expect(paused.workoutName).toBe('Lower Body Foundation')
  })

  it('carries the clock honestly: paused when pausedAt is set, running when it is not', () => {
    const paused = todayPausedFrom({
      now: NOW,
      session,
      workout: template,
    })
    expect(paused.clock).toEqual({
      startedAt: session.startedAt,
      pausedAt: session.pausedAt,
      pausedSeconds: 7 * 60,
    })
    const running = todayPausedFrom({
      now: NOW,
      session: { ...session, pausedAt: undefined },
      workout: template,
    })
    expect(running.clock).toEqual({
      startedAt: session.startedAt,
      pausedSeconds: 7 * 60,
    })
    expect(running.clock && 'pausedAt' in running.clock).toBe(false)
  })

  it("falls back to the session's own name when today's workout is another one", () => {
    const paused = todayPausedFrom({
      now: NOW,
      session: { ...session, templateSnapshot: { name: 'Upper Push/Pull' } },
      workout: { ...template, _id: 'other' },
    })
    expect(paused.workoutName).toBe('Upper Push/Pull')
    expect(paused.lifts).toEqual([])
  })
})

/**
 * A season on the calendar: three-week phases from Mon Nov 9, sessions Mon,
 * Wed and Fri, every one before today done. Week 3 (Nov 23 – 29) holds today.
 */
function seasonCalendar(
  overrides: {
    weeksPerPhase?: number
    skip?: readonly number[]
    names?: readonly string[]
  } = {}
): CalendarDataInput {
  const weeksPerPhase = overrides.weeksPerPhase ?? 3
  const names = overrides.names ?? [
    'Lower Body Foundation',
    'Upper Push/Pull',
    'Power & Conditioning',
  ]
  const calendar: Record<string, { workouts: CalendarWorkoutInput[] }> = {}
  const phases = ['GPP', 'SPP', 'SSP']
  for (let i = 0; i < 3 * weeksPerPhase; i++) {
    if (overrides.skip?.includes(i + 1)) continue
    ;[0, 2, 4].forEach((offset, d) => {
      const iso = isoDate(new Date(2026, 10, 9 + i * 7 + offset))
      calendar[iso] = {
        workouts: [
          workout({
            templateId: `t${i + 1}-${d + 1}`,
            name: names[d % names.length],
            phase: phases[Math.floor(i / weeksPerPhase)],
            week: (i % weeksPerPhase) + 1,
            day: d + 1,
            estimatedDurationMinutes: [45, 40, 35][d],
            exerciseCount: [5, 5, 4][d],
            isCompleted: iso < isoDate(NOW),
          }),
        ],
      }
    })
  }
  return calendar
}
const SEASON_STATE = { phase: 'GPP', week: 3, day: 2, weeksPerPhase: 3 }

describe('Program', () => {
  it('writes the welcome line once, and only on the welcome visit', () => {
    expect(
      programNotice({
        welcome: false,
        kept: false,
        next: 'Tomorrow',
        upNextName: 'Lower Body A',
      })
    ).toBeNull()
    expect(
      programNotice({
        welcome: true,
        kept: false,
        next: 'Tomorrow',
        upNextName: 'Lower Body A',
      })
    ).toBe('Up next · Tomorrow · Lower Body A')
    expect(programNotice({ welcome: true, kept: true })).toMatch(/kept it and its history/)
  })

  it('names the check-in that opens each locked phase', () => {
    expect(phaseUnlockNote('SPP')).toBe('Unlocks after your Build check-in.')
    expect(phaseUnlockNote('SSP')).toBe('Unlocks after your Train check-in.')
    expect(phaseUnlockNote('SSP', true)).toBe('Sharpen unlocks after your Train check-in.')
  })
})

describe('Program week offsets', () => {
  it("counts calendar weeks from today's week to a date's week, either way", () => {
    // Today is Wed Nov 25: its week runs Sun Nov 22 – Sat Nov 28
    expect(calendarWeekOffset(NOW, new Date(2026, 10, 22))).toBe(0)
    expect(calendarWeekOffset(NOW, new Date(2026, 10, 28))).toBe(0)
    expect(calendarWeekOffset(NOW, new Date(2026, 10, 29))).toBe(1)
    expect(calendarWeekOffset(NOW, new Date(2026, 11, 9))).toBe(2)
    expect(calendarWeekOffset(NOW, new Date(2026, 10, 21))).toBe(-1)
    // Across the year and a clock change
    expect(calendarWeekOffset(NOW, new Date(2027, 2, 17))).toBe(16)
  })
})

/**
 * A program calendar: every slot, Build to Sharpen, on the next training day
 * from the program's start, never shifting when the athlete falls behind.
 */
function laidOut(
  start: Date,
  trainingDays: number[],
  weeksPerPhase: number,
  done: (phase: string, week: number, day: number) => boolean = () => false,
  unlocked: readonly string[] = ['GPP']
): CalendarDataInput {
  const calendar: Record<string, { workouts: CalendarWorkoutInput[] }> = {}
  const slots: { phase: string; week: number; day: number }[] = []
  for (const phase of ['GPP', 'SPP', 'SSP'])
    for (let week = 1; week <= weeksPerPhase; week++)
      for (let day = 1; day <= trainingDays.length; day++) slots.push({ phase, week, day })
  let date = new Date(start)
  let i = 0
  while (i < slots.length) {
    if (trainingDays.includes(date.getDay())) {
      const { phase, week, day } = slots[i++]
      ;(calendar[isoDate(date)] ??= { workouts: [] }).workouts.push({
        templateId: `${phase}-${week}-${day}`,
        name: `${phase} W${week} D${day}`,
        phase: phase as CalendarWorkoutInput['phase'],
        week,
        day,
        exerciseCount: 5,
        estimatedDurationMinutes: 45,
        isCompleted: done(phase, week, day),
        isLocked: !unlocked.includes(phase),
      })
    }
    date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
  }
  return calendar
}

/** WEEK's rows, and the workouts in it a move can start from. */
const rowsOf = (calendar: CalendarDataInput, from = new Date(2026, 10, 22), count = 7) =>
  scheduleDays({ calendar, from, count, today: NOW })
const slotIn = (day: number, week = 4, phase: 'GPP' | 'SPP' | 'SSP' = 'GPP') => ({
  phase,
  week,
  day,
})
const pick = (calendar: CalendarDataInput, slot = slotIn(3)) => {
  const picked = pickedWorkout(calendar, slot, NOW)
  if (!picked) throw new Error(`nothing to pick up at ${JSON.stringify(slot)}`)
  return picked
}

describe('weekScheduleFrom', () => {
  it('lays out the calendar week with rest days, done days, and today', () => {
    const week = weekScheduleFrom({ calendar: WEEK, anchor: NOW, today: NOW, weeksPerPhase: 4 })
    expect(week.title).toBe('Nov 22 – 28')
    expect(week.supporting).toBe('Build · Week 4 of 4')
    expect(
      week.days.map((d) =>
        d.kind === 'session'
          ? `${d.day} ${d.date} ${d.status} ${d.meta}`
          : `${d.day} ${d.date} ${d.kind}`
      )
    ).toEqual([
      'SUN 22 rest',
      'MON 23 done 35 min',
      'TUE 24 done 40 min',
      'WED 25 today 45 min · 5 exercises',
      'THU 26 rest',
      'FRI 27 scheduled 40 min',
      'SAT 28 scheduled 35 min',
    ])
  })

  it('names the length of the week’s own phase, when the server says', () => {
    const phases = [
      { phase: 'GPP' as const, start: '2026-11-02', weeks: 5 },
      { phase: 'SPP' as const, start: '2026-12-07', weeks: 3 },
    ]
    const week = { calendar: WEEK, anchor: NOW, today: NOW, phases, weeksPerPhase: 8 }
    expect(weekScheduleFrom(week).supporting).toBe('Build · Week 4 of 5')
  })

  it('counts the workouts planned for the week, not the ones moved in or out', () => {
    // Week 1 of Train is planned for Nov 30; Build's last workout was moved beside it
    const calendar: CalendarDataInput = {
      '2026-11-29': {
        workouts: [workout({ templateId: 't5', week: 4, day: 5, movedFrom: '2026-11-28' })],
      },
      '2026-11-30': { workouts: [workout({ phase: 'SPP', week: 1, day: 1 })] },
      // Its own week has nothing left in it
      '2026-12-08': {
        workouts: [workout({ phase: 'SPP', week: 2, day: 1, movedFrom: '2026-12-15' })],
      },
    }
    const said = (date: Date) =>
      weekScheduleFrom({ calendar, anchor: date, today: NOW, weeksPerPhase: 4 }).supporting
    expect(said(new Date(2026, 10, 29))).toBe('Train · Week 1 of 4')
    expect(said(new Date(2026, 11, 15))).toBe('Train · Week 2 of 4')
    // Only a moved workout there: no plan week to name
    expect(said(new Date(2026, 11, 8))).toBeNull()
    expect(said(new Date(2026, 11, 22))).toBe('No sessions this week')
  })

  it('counts by the planned day of a workout done early, and skips a Redo', () => {
    const calendar: CalendarDataInput = {
      '2026-11-22': {
        workouts: [workout({ week: 1, isCompleted: true, loggedOnly: true })],
      },
      '2026-11-23': {
        workouts: [workout({ week: 5, isCompleted: true, plannedDate: '2026-11-30' })],
      },
      '2026-11-25': { workouts: [workout({ week: 4 })] },
    }
    const week = weekScheduleFrom({ calendar, anchor: NOW, today: NOW, weeksPerPhase: 5 })
    expect(week.supporting).toBe('Build · Week 4 of 5')
  })
})

/** What each calendar week from `from` says under its dates, and when it unlocks. */
const weeksFrom = (from: Date, calendar: CalendarDataInput, count: number) =>
  Array.from({ length: count }, (_, i) => {
    const anchor = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i * 7)
    const week = weekScheduleFrom({ calendar, anchor, today: from, weeksPerPhase: 4 })
    return [week.title, week.supporting, week.lockNote]
  })

describe('what a calendar week is called', () => {
  it('names both plan weeks it holds when the plan started midweek, so no two say the same', () => {
    // Mon/Wed/Fri from Wed Dec 23: every plan week runs Wednesday to Tuesday
    const start = new Date(2026, 11, 23)
    const said = weeksFrom(start, laidOut(start, [1, 3, 5], 4), 14)
    expect(said.slice(0, 7)).toEqual([
      ['Dec 20 – 26', 'Build · Week 1 of 4', null],
      ['Dec 27 – Jan 2', 'Build · Weeks 1–2 of 4', null],
      ['Jan 3 – 9', 'Build · Weeks 2–3 of 4', null],
      ['Jan 10 – 16', 'Build · Weeks 3–4 of 4', null],
      [
        'Jan 17 – 23',
        'Build week 4, then Train week 1',
        'Train unlocks after your Build check-in.',
      ],
      ['Jan 24 – 30', 'Train · Weeks 1–2 of 4', 'Unlocks after your Build check-in.'],
      ['Jan 31 – Feb 6', 'Train · Weeks 2–3 of 4', 'Unlocks after your Build check-in.'],
    ])
    expect(said[13]).toEqual(['Mar 21 – 27', 'No sessions this week', null])
    const names = said.map(([, name]) => name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('names one plan week when the plan started on its first training day of a week', () => {
    const start = new Date(2026, 11, 21)
    const said = weeksFrom(start, laidOut(start, [1, 3, 5], 4, undefined, ['GPP', 'SPP']), 9)
    expect(said.map(([, name]) => name)).toEqual([
      ...[1, 2, 3, 4].map((week) => `Build · Week ${week} of 4`),
      ...[1, 2, 3, 4].map((week) => `Train · Week ${week} of 4`),
      'Sharpen · Week 1 of 4',
    ])
    expect(said.map(([, , lock]) => lock)).toEqual([
      ...Array(8).fill(null),
      'Unlocks after your Train check-in.',
    ])
  })

  it('names the locked phase in its own week once an open workout is moved there', () => {
    const start = new Date(2026, 11, 21)
    const calendar = { ...laidOut(start, [1, 3, 5], 4) }
    const lockNote = () =>
      weekScheduleFrom({ calendar, anchor: new Date(2027, 0, 20), today: start, weeksPerPhase: 4 })
        .lockNote
    expect(lockNote()).toBe('Unlocks after your Build check-in.')
    const [moved] = calendar['2026-12-21'].workouts
    calendar['2026-12-21'] = { ...calendar['2026-12-21'], workouts: [] }
    calendar['2027-01-19'] = {
      ...calendar['2027-01-18'],
      workouts: [{ ...moved, movedFrom: '2026-12-21' }],
    }
    expect(lockNote()).toBe('Train unlocks after your Build check-in.')
  })

  it('knows the week with today in it, on its first and last day', () => {
    const on = (anchor: Date, today: Date) =>
      weekScheduleFrom({ calendar: WEEK, anchor, today, weeksPerPhase: 4 }).thisWeek
    expect(on(NOW, new Date(2026, 10, 22))).toBe(true)
    expect(on(NOW, new Date(2026, 10, 28, 23))).toBe(true)
    expect(on(NOW, new Date(2026, 10, 29))).toBe(false)
  })
})

describe('phaseStartsFrom', () => {
  it('takes each phase from the first date of its first week, and says which are locked', () => {
    const weekStarts = Array.from({ length: 9 }, (_, i) => isoDate(new Date(2026, 10, 25 + i * 7)))
    expect(
      phaseStartsFrom({
        weekStarts,
        weeksPerPhase: 3,
        unlockedPhases: ['GPP'],
        currentPhase: 'GPP',
      })
    ).toEqual([
      {
        phase: 'GPP',
        word: 'Build',
        day: dateToDayNumber('2026-11-25'),
        locked: false,
        current: true,
      },
      {
        phase: 'SPP',
        word: 'Train',
        day: dateToDayNumber('2026-12-16'),
        locked: true,
        current: false,
      },
      {
        phase: 'SSP',
        word: 'Sharpen',
        day: dateToDayNumber('2027-01-06'),
        locked: true,
        current: false,
      },
    ])
  })

  it('takes the phases from the server when it sends them, without one the plan leaves out', () => {
    const starts = phaseStartsFrom({
      phases: [
        { phase: 'SPP', start: '2026-11-25', weeks: 3 },
        { phase: 'SSP', start: '2026-12-16', weeks: 4 },
      ],
      weekStarts: ['', '', '', '', '2026-11-25'],
      weeksPerPhase: 4,
      unlockedPhases: ['GPP', 'SPP'],
      currentPhase: 'SPP',
    })
    expect(starts.map(({ word, day, locked }) => [word, day, locked])).toEqual([
      ['Train', dateToDayNumber('2026-11-25'), false],
      ['Sharpen', dateToDayNumber('2026-12-16'), true],
    ])
  })

  it('takes the current phase from the program, not from its first date', () => {
    // The check-in on Dec 12 opened Train, whose first workout is on the 16th
    const weekStarts = ['2026-11-25', '2026-12-16', '2027-01-06']
    const starts = phaseStartsFrom({
      weekStarts,
      weeksPerPhase: 1,
      unlockedPhases: ['GPP', 'SPP'],
      currentPhase: 'SPP',
    })
    expect(starts.filter(({ current }) => current).map(({ word }) => word)).toEqual(['Train'])
  })
})

describe('scheduleDays', () => {
  it('dates every day, and says why a workout stays put', () => {
    expect(
      rowsOf(WEEK).map((d) => [
        d.dateLabel,
        d.dateISO,
        d.past,
        d.kind === 'session' ? (d.fixed ?? canMove(d)) : 'rest',
      ])
    ).toEqual([
      ['Sun, Nov 22', '2026-11-22', true, 'rest'],
      ['Mon, Nov 23', '2026-11-23', true, 'done'],
      ['Tue, Nov 24', '2026-11-24', true, 'done'],
      ['Wed, Nov 25', '2026-11-25', false, true],
      ['Thu, Nov 26', '2026-11-26', false, 'rest'],
      ['Fri, Nov 27', '2026-11-27', false, true],
      ['Sat, Nov 28', '2026-11-28', false, true],
    ])
  })

  it('keeps a locked or in-progress workout on its day, and lets a missed one move', () => {
    const rows = rowsOf({
      ...WEEK,
      '2026-11-24': { workouts: [workout({ templateId: 'missed', day: 2 })] },
      '2026-11-25': { workouts: [workout({ templateId: 't3', isInProgress: true })] },
      '2026-11-27': { workouts: [workout({ templateId: 'next', phase: 'SPP', isLocked: true })] },
    })
    expect(rows.flatMap((d) => (d.kind === 'session' ? [d.fixed ?? canMove(d)] : []))).toEqual([
      'done',
      true,
      'in-progress',
      'locked',
      true,
    ])
    // The workout under way keeps the Today word: it is still today's
    expect(rows.find((d) => d.key === '2026-11-25')).toMatchObject({ status: 'today' })
  })
})

describe('a second season', () => {
  // Train is locked again; last season's finished workouts wait in it, on days to come
  const again = (iso: string, completedOnDate = '2026-05-04'): CalendarDataInput => ({
    ...WEEK,
    [iso]: {
      workouts: [
        workout({
          name: 'Speed',
          phase: 'SPP',
          week: 1,
          day: 1,
          isCompleted: true,
          isLocked: true,
          completedOnDate,
        }),
      ],
    },
  })

  it('gives a move the day of a workout finished last season, as the server does', () => {
    const rows = rowsOf(again('2026-11-26'))
    expect(rows.find((d) => d.dateISO === '2026-11-26')).toMatchObject({
      fixed: 'locked',
      status: 'scheduled',
    })
    expect(scheduleTargets(rows, pick(WEEK))['2026-11-26']).toMatchObject({ kind: 'move' })
    // Today too: a missed workout can go there
    const missed = {
      ...again('2026-11-25'),
      '2026-11-24': { workouts: [workout({ templateId: 't2', name: 'Missed', day: 2 })] },
    }
    expect(scheduleTargets(rowsOf(missed), pick(missed, slotIn(2)))['2026-11-25']).toMatchObject({
      kind: 'move',
    })
  })

  it('still keeps a day it was finished on', () => {
    for (const iso of ['2026-11-22', '2026-11-25']) {
      const row = rowsOf(again(iso, iso)).find((d) => d.kind === 'session' && d.name === 'Speed')
      expect(row).toMatchObject({ fixed: 'done', status: 'done' })
    }
  })
})

describe('pickedWorkout', () => {
  it('finds the workout by its slot, wherever it is on the calendar', () => {
    expect(pickedWorkout(WEEK, slotIn(4), NOW)).toMatchObject({
      name: 'Upper Push/Pull',
      dateISO: '2026-11-27',
    })
    const moved = applyScheduleMove(WEEK, { slot: slotIn(4), toISO: '2027-01-14' })
    expect(pickedWorkout(moved, slotIn(4), NOW)?.dateISO).toBe('2027-01-14')
  })

  it('lets go of one that is done, under way, locked or gone', () => {
    expect(pickedWorkout(WEEK, slotIn(1), NOW)).toBeNull()
    expect(pickedWorkout(WEEK, slotIn(9), NOW)).toBeNull()
    for (const state of [{ isInProgress: true }, { isLocked: true }]) {
      const calendar = { '2026-11-25': { workouts: [workout(state)] } }
      expect(pickedWorkout(calendar, slotIn(3), NOW)).toBeNull()
    }
  })
})

/** Build on Nov 25, 27 and Jan 14; Train, open, on Dec 1; locked Sharpen on Jan 15. */
const SEASON: CalendarDataInput = {
  ...WEEK,
  '2026-12-01': {
    workouts: [workout({ templateId: 's1', name: 'Speed', phase: 'SPP', week: 1, day: 1 })],
  },
  '2027-01-14': {
    workouts: [workout({ templateId: 't9', name: 'Upper Push/Pull', week: 5, day: 1 })],
  },
  '2027-01-15': {
    workouts: [
      workout({ templateId: 'l1', name: 'Taper', phase: 'SSP', week: 1, day: 1, isLocked: true }),
    ],
  },
}
const DAY_ROWS = rowsOf(SEASON, new Date(2026, 10, 1), 92)

describe('scheduleTargets', () => {
  it('offers the free days from today on as moves and the open workouts as swaps', () => {
    const targets = scheduleTargets(rowsOf(WEEK), pick(WEEK))
    expect(Object.entries(targets).map(([date, t]) => [date, t.kind, t.label, t.spoken])).toEqual([
      ['2026-11-26', 'move', 'Move to Thu, Nov 26', 'Move to Thu, Nov 26'],
      ['2026-11-27', 'swap', 'Swap with Upper Push/Pull', 'Swap with Upper Push/Pull, Fri, Nov 27'],
      [
        '2026-11-28',
        'swap',
        'Swap with Power & Conditioning',
        'Swap with Power & Conditioning, Sat, Nov 28',
      ],
    ])
  })

  it('reaches every other week and month, from a source outside the rows it is asked about', () => {
    const source = pick(SEASON)
    const targets = scheduleTargets(DAY_ROWS, source)
    // Another week, another month, another year
    expect(targets['2026-12-02']).toMatchObject({ kind: 'move', label: 'Move to Wed, Dec 2' })
    expect(targets['2027-01-13'].spoken).toBe('Move to Wed, Jan 13')
    expect(targets['2027-01-14'].spoken).toBe('Swap with Upper Push/Pull, Thu, Jan 14')
    // The week shown in January answers the same as the month does
    const january = scheduleTargets(rowsOf(SEASON, new Date(2027, 0, 10)), source)
    expect(january['2027-01-14']).toEqual(targets['2027-01-14'])
    expect(Object.keys(january)).toHaveLength(7)
  })

  it('takes a move onto a day that shows a locked workout', () => {
    expect(scheduleTargets(DAY_ROWS, pick(SEASON))['2027-01-15']).toMatchObject({
      kind: 'move',
      label: 'Move to Fri, Jan 15',
    })
  })

  it('takes nothing on a day with a finished workout, an open one beside it included', () => {
    const calendar: CalendarDataInput = {
      ...WEEK,
      '2026-11-26': {
        workouts: [
          workout({ templateId: 'redo', name: 'Redo', isCompleted: true, loggedOnly: true }),
          workout({ templateId: 'open', name: 'Open', week: 5 }),
        ],
      },
    }
    const rows = rowsOf(calendar)
    expect(scheduleTargets(rows, pick(calendar))['2026-11-26']).toBeUndefined()
    expect(moveRefusal(rows, pick(calendar), '2026-11-26')).toBe(
      'Redo is done, so it stays on its day.'
    )
  })

  it('lets a missed workout go to a free day, and never swap', () => {
    const calendar: CalendarDataInput = {
      ...WEEK,
      '2026-11-24': { workouts: [workout({ templateId: 't2', name: 'Missed', day: 2 })] },
    }
    const rows = rowsOf(calendar)
    const missed = pick(calendar, slotIn(2))
    expect(Object.keys(scheduleTargets(rows, missed))).toEqual(['2026-11-26'])
    expect(moveRefusal(rows, missed, '2026-11-27')).toBe(
      'A missed workout can only go to a free day.'
    )
    // Nor can another workout trade into the day that passed
    expect(moveRefusal(rows, pick(calendar), '2026-11-24')).toBe('Tue, Nov 24 has passed.')
  })
})

it('a workout beside a finished one goes to a free day, and never swaps', () => {
  const calendar: CalendarDataInput = {
    ...WEEK,
    '2026-11-25': {
      workouts: [
        workout({ templateId: 't2', name: 'Late', day: 2, isCompleted: true }),
        ...WEEK['2026-11-25'].workouts,
      ],
    },
  }
  const rows = rowsOf(calendar)
  const source = pick(calendar)
  expect(Object.keys(scheduleTargets(rows, source))).toEqual(['2026-11-26'])
  expect(moveRefusal(rows, source, '2026-11-27')).toBe(
    `Wed, Nov 25 has a finished workout, so ${source.name} can only go to a free day.`
  )
})

describe('moveRefusal', () => {
  it('says nothing for a day that takes it, or for its own', () => {
    for (const date of ['2026-11-25', '2026-11-26', '2026-11-28', '2027-01-15']) {
      expect(moveRefusal(DAY_ROWS, pick(SEASON), date)).toBeNull()
    }
  })

  it('says why a day refuses it', () => {
    const calendar: CalendarDataInput = {
      ...SEASON,
      '2026-11-26': {
        workouts: [workout({ templateId: 'a', day: 6 }), workout({ templateId: 'b', day: 7 })],
      },
      '2026-11-28': { workouts: [workout({ templateId: 'live', isInProgress: true, day: 5 })] },
    }
    const rows = rowsOf(calendar, new Date(2026, 10, 1), 60)
    const why = (date: string) => moveRefusal(rows, pick(calendar), date)
    expect(why('2026-11-22')).toBe('Sun, Nov 22 has passed.')
    expect(why('2026-11-24')).toBe('Upper Push/Pull is done, so it stays on its day.')
    expect(why('2026-12-01')).toBe('Workouts swap only within a phase.')
    expect(why('2026-11-28')).toBe(
      'Lower Body Foundation is in progress. Finish or end it before moving it.'
    )
    expect(why('2026-11-26')).toBe('Thu, Nov 26 already has two workouts.')
  })

  it('says why each kind of workout stays put', () => {
    const [, done] = rowsOf(WEEK)
    if (done.kind !== 'session') throw new Error('Monday has a workout')
    const named = (fixed: 'done' | 'locked' | 'in-progress') => fixedReason({ ...done, fixed })
    expect([named('done'), named('locked'), named('in-progress')]).toEqual([
      'Power & Conditioning is done, so it stays on its day.',
      'Power & Conditioning is locked until its phase opens.',
      'Power & Conditioning is in progress. Finish or end it before moving it.',
    ])
    expect(fixedReason({ ...done, fixed: undefined })).toBeNull()
  })
})

describe('applyScheduleMove', () => {
  it('moves the slot it names, not the same workout done that day', () => {
    const done = workout({ templateId: 'rep', week: 2, isCompleted: true })
    const open = workout({ templateId: 'rep', week: 3 })
    const next = applyScheduleMove(
      { '2026-11-25': { workouts: [done, open] } },
      { slot: slotIn(3, 3), toISO: '2026-11-26' }
    )
    expect(next['2026-11-25'].workouts).toEqual([done])
    expect(next['2026-11-26'].workouts).toEqual([{ ...open, movedFrom: '2026-11-25' }])
  })

  it('moves a workout to another month, and remembers its own day through a second move', () => {
    const once = applyScheduleMove(WEEK, { slot: slotIn(3), toISO: '2027-01-13' })
    expect(once['2026-11-25'].workouts).toEqual([])
    expect(once['2027-01-13'].workouts).toMatchObject([
      { templateId: 't3', movedFrom: '2026-11-25' },
    ])
    // The rest of the week is the same object
    expect(once['2026-11-27']).toBe(WEEK['2026-11-27'])
    const twice = applyScheduleMove(once, { slot: slotIn(3), toISO: '2027-01-20' })
    expect(twice['2027-01-20'].workouts[0].movedFrom).toBe('2026-11-25')
    // Back on its own day it isn't a moved workout any more
    const home = applyScheduleMove(twice, { slot: slotIn(3), toISO: '2026-11-25' })
    expect(home['2026-11-25'].workouts).toEqual(WEEK['2026-11-25'].workouts)
  })

  it('trades two workouts on a swap', () => {
    const next = applyScheduleMove(WEEK, {
      slot: slotIn(3),
      toISO: '2026-11-28',
      swap: slotIn(5),
    })
    expect(next['2026-11-25'].workouts).toMatchObject([
      { templateId: 't5', movedFrom: '2026-11-28' },
    ])
    expect(next['2026-11-28'].workouts).toMatchObject([
      { templateId: 't3', movedFrom: '2026-11-25' },
    ])
  })

  it('takes the day from a locked workout, which the server draws later', () => {
    const next = applyScheduleMove(SEASON, { slot: slotIn(3), toISO: '2027-01-15' })
    expect(next['2027-01-15'].workouts.map((w) => w.templateId)).toEqual(['t3'])
  })

  it('shows a move once when the server has it before its answer arrives', () => {
    const move = { slot: slotIn(3), toISO: '2026-11-28', swap: slotIn(5) }
    const saved = applyScheduleMove(WEEK, move)
    expect(applyScheduleMove(saved, move)).toBe(saved)
  })

  it('leaves the calendar alone when there is no such workout to move', () => {
    expect(applyScheduleMove(WEEK, { slot: slotIn(9), toISO: '2026-11-27' })).toBe(WEEK)
    expect(applyScheduleMove(WEEK, { slot: slotIn(1), toISO: '2026-11-27' })).toBe(WEEK)
  })
})

describe('move notices', () => {
  const REFUSALS: [string, string][] = [
    ['Cannot move workout to a past date', "That day has passed. It's back where it was."],
    [
      'Cannot swap with a completed workout',
      "A done workout stays on its day. It's back where it was.",
    ],
    [
      'Cannot swap a missed workout: the other one would land on a past date',
      "A missed workout can only go to a free day. It's back where it was.",
    ],
    [
      'Swaps must be within the same phase',
      "Workouts swap only within a phase. It's back where it was.",
    ],
    ['This phase is locked', "That phase is still locked. It's back where it was."],
    [
      'Finish or end the workout in progress before moving it',
      "Finish or end the workout in progress first. It's back where it was.",
    ],
  ]

  it.each(REFUSALS)('says "%s" in plain words, from either server', (message, said) => {
    // A ConvexError carries it as data; production hides everything else
    const refusal = Object.assign(new Error('Server Error'), { data: message })
    expect(moveFailureNotice(refusal)).toBe(said)
    // An older server throws a plain error
    expect(moveFailureNotice(new Error(`[CONVEX M(x)] Uncaught Error: ${message}`))).toBe(said)
  })

  it('asks for another try when the move never reached the server', () => {
    expect(moveFailureNotice(new Error('Network down'))).toBe(
      "Couldn't save the move. It's back where it was. Try again."
    )
  })

  it('says what moved, for screen readers', () => {
    const targets = scheduleTargets(rowsOf(WEEK), pick(WEEK))
    expect(moveDoneSpoken('Lower Body Foundation', targets['2026-11-26'])).toBe(
      'Moved Lower Body Foundation to Thu, Nov 26.'
    )
    expect(moveDoneSpoken('Lower Body Foundation', targets['2026-11-28'])).toBe(
      'Swapped Lower Body Foundation with Power & Conditioning.'
    )
  })
})

describe('monthScheduleFrom', () => {
  const NOVEMBER = 2026 * 12 + 10
  const on = (iso: string) => dateToDayNumber(iso)
  const month = (over: Partial<Parameters<typeof monthScheduleFrom>[0]> = {}) =>
    monthScheduleFrom({
      calendar: SEASON,
      today: NOW,
      month: NOVEMBER,
      selectedDay: null,
      phaseStarts: [],
      ...over,
    })

  it('runs from the first workout to the month of the last, with the same rows as the week', () => {
    const shown = month()
    expect(shown).toMatchObject({
      today: on('2026-11-25'),
      firstDay: on('2026-11-23'),
      lastDay: on('2027-01-31'),
      month: NOVEMBER,
    })
    const week = rowsOf(SEASON)
    expect(shown.days.filter((d) => week.some((row) => row.dateISO === d.dateISO))).toEqual(week)
  })

  it('always has one more month to go to, so a workout can go to any month', () => {
    expect(month({ month: NOVEMBER + 2 }).lastDay).toBe(on('2027-02-28'))
    expect(month({ month: NOVEMBER + 5 }).lastDay).toBe(on('2027-05-31'))
  })

  it("picks today's workout, else the month's next one, else no day", () => {
    expect(month().selectedDay).toBe(on('2026-11-25'))
    expect(month({ month: NOVEMBER + 1 }).selectedDay).toBe(on('2026-12-01'))
    expect(month({ month: NOVEMBER + 4 }).selectedDay).toBeNull()
    // The day tapped wins, a rest day too
    expect(month({ selectedDay: on('2026-11-26') }).selectedDay).toBe(on('2026-11-26'))
  })

  describe('what the athlete did', () => {
    const quit = (over: Partial<UnfinishedWorkoutInput> = {}): UnfinishedWorkoutInput => ({
      sessionId: 'q1',
      templateId: 't3',
      name: 'Lower Body Foundation',
      date: '2026-11-25',
      ...over,
    })
    const short = ({ log }: ReturnType<typeof month>) =>
      log.map((w) => [w.id, w.day, w.minutes, w.status, w.sessionId ?? null, !!w.slot])

    it('gives a finished workout its session, the time it took and its plan slot', () => {
      const [monday] = WEEK['2026-11-23'].workouts
      const calendar = {
        ...SEASON,
        '2026-11-23': { workouts: [{ ...monday, sessionId: 's9', totalDurationSeconds: 2520 }] },
        '2026-11-26': {
          workouts: [
            workout({ templateId: 'r', isCompleted: true, loggedOnly: true, sessionId: 's8' }),
          ],
        },
        // Last season's, waiting in a locked phase on a day it wasn't done on
        '2026-12-02': {
          workouts: [workout({ isCompleted: true, isLocked: true, completedOnDate: '2026-06-01' })],
        },
      }
      expect(short(month({ calendar })).sort()).toEqual([
        // An older backend sends no session
        ['2026-11-24-t2-0', on('2026-11-24'), null, 'done', null, true],
        ['s8', on('2026-11-26'), null, 'done', 's8', false],
        ['s9', on('2026-11-23'), 42, 'done', 's9', true],
      ])
    })

    it('puts one not finished on the day it was started, before the first workout too', () => {
      const shown = month({ unfinished: [quit({ date: '2026-10-30' })] })
      expect(short(shown).at(-1)).toEqual([
        'q1',
        on('2026-10-30'),
        null,
        'not-finished',
        null,
        false,
      ])
      expect(shown.firstDay).toBe(on('2026-10-30'))
    })

    it('joins it to its own workout while that is still on the same day, once', () => {
      const [wednesday] = WEEK['2026-11-25'].workouts
      const slot = { phase: 'GPP' as const, week: wednesday.week, day: wednesday.day }
      const plans = (unfinished: UnfinishedWorkoutInput[], calendar: CalendarDataInput = SEASON) =>
        month({ calendar, unfinished })
          .log.filter((w) => w.status === 'not-finished')
          .map((w) => w.plan?.name ?? null)
      expect(plans([quit({ slot }), quit({ slot, sessionId: 'q2' })])).toEqual([
        wednesday.name,
        null,
      ])
      // Another workout, or its own on another day
      expect(plans([quit({ slot: { ...slot, day: 6 } }), quit()])).toEqual([null, null])
      expect(plans([quit({ slot, date: '2026-11-24' })])).toEqual([null])
      // Started again: Today offers to resume that one, so it keeps its word
      const again = { ...wednesday, isInProgress: true }
      expect(plans([quit({ slot })], { ...SEASON, '2026-11-25': { workouts: [again] } })).toEqual([
        null,
      ])
    })
  })
})

describe('redesign regression fixes (Workstream 2)', () => {
  it('keeps saved exerciseOrder in todayPausedFrom even when the template includes warmups', () => {
    const paused = todayPausedFrom({
      now: NOW,
      session: {
        _id: 's1',
        templateId: 't1',
        status: 'in_progress',
        startedAt: NOW.getTime() - 600_000,
        exerciseOrder: [2, 1],
        exercises: [{ completed: true, skipped: true }, { completed: false }, { completed: false }],
      },
      workout: {
        _id: 't1',
        name: 'Lower Body',
        exercises: [
          {
            exerciseId: 'w1',
            sets: 1,
            reps: '30s',
            section: 'warmup',
            exercise: { name: 'Foam Roll' },
          },
          {
            exerciseId: 'e1',
            sets: 3,
            reps: '8',
            scaledSets: 4,
            scaledReps: '6',
            section: 'main',
            exercise: { name: 'Squat' },
          },
          {
            exerciseId: 'e2',
            sets: 3,
            reps: '10',
            scaledSets: 3,
            scaledReps: '12',
            section: 'main',
            exercise: { name: 'Lunge' },
          },
        ],
      },
    })
    expect(paused.lifts.map((l) => [l.name, l.prescription, l.status])).toEqual([
      ['Lunge', '3 × 12', 'next'],
      ['Squat', '4 × 6', 'later'],
    ])
  })

  it('keeps extra workouts on the same day and allows Move on all unlocked upcoming days', () => {
    const calendar: CalendarDataInput = {
      '2026-11-25': {
        workouts: [
          workout({
            templateId: 'done-extra',
            name: 'Bonus Core',
            isCompleted: true,
          }),
          workout({
            templateId: 'today-main',
            name: 'Lower Body',
            isCompleted: false,
          }),
        ],
      },
      '2026-11-27': {
        workouts: [
          workout({
            templateId: 'fri',
            name: 'Upper Body',
            isCompleted: false,
            isLocked: false,
          }),
        ],
      },
      '2026-11-28': {
        workouts: [
          workout({
            templateId: 'sat',
            name: 'Locked Next Phase',
            isCompleted: false,
            isLocked: true,
          }),
        ],
      },
    }
    const week = weekScheduleFrom({
      calendar,
      anchor: NOW,
      today: NOW,
      weeksPerPhase: 4,
    })
    const sessions = week.days.filter((d) => d.kind === 'session')
    expect(sessions.map((s) => [s.name, s.status, canMove(s)])).toEqual([
      ['Bonus Core', 'done', false],
      ['Lower Body', 'today', true],
      ['Upper Body', 'scheduled', true],
      ['Locked Next Phase', 'scheduled', false],
    ])
  })
})

describe("the scoreboard's workout fields", () => {
  const template = {
    _id: 't3',
    name: 'Lower Body A - Build',
    estimatedDurationMinutes: 45,
    exercises: PRESCRIPTIONS,
  }

  it('names the first main lift in the order the session runs', () => {
    // The template's order puts Single-Leg RDL first among the main lifts.
    expect(firstLiftOf(template)).toBe('Single-Leg RDL')
    // A saved order wins.
    expect(firstLiftOf(template, { exerciseOrder: [0, 2, 3, 1] })).toBe('Back Squat')
    expect(firstLiftOf({ exercises: [PRESCRIPTIONS[0]] })).toBeNull()
  })

  it('totals a completed session: time taken and main lifts logged, skips left out', () => {
    expect(todayFinalFrom(template, { status: 'in_progress' })).toBeNull()
    expect(todayFinalFrom(template, null)).toBeNull()
    expect(
      todayFinalFrom(template, {
        status: 'completed',
        totalDurationSeconds: 2830,
        exercises: [
          { completed: true },
          { completed: true },
          { completed: true, skipped: true },
          { completed: true },
        ],
      })
    ).toEqual({ durationSeconds: 2830, exercisesDone: 2, exercisesTotal: 3 })
    expect(
      todayFinalFrom(template, {
        status: 'completed',
        startedAt: 1_000_000,
        completedAt: 1_000_000 + 40 * 60_000,
        exercises: [],
      })
    ).toEqual({ durationSeconds: 2400, exercisesDone: 0, exercisesTotal: 3 })
  })

  it("puts the first lift and, once done, the totals on Today's workout", () => {
    const ready = todayWorkoutFrom({ ...template, done: false }, null)
    expect(ready.firstLift).toBe('Single-Leg RDL')
    expect(ready.final).toBeNull()
    const done = todayWorkoutFrom(
      { ...template, done: true },
      { status: 'completed', totalDurationSeconds: 60, exercises: [] }
    )
    expect(done.done).toBe(true)
    expect(done.final?.durationSeconds).toBe(60)
  })
})
