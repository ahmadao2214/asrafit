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
  phaseUnlockNote,
  phaseUnlockWhy,
  phaseWeekOf,
  pickedWorkout,
  planWeekSchedule,
  programFrom,
  programNotice,
  scheduleDays,
  scheduleTargets,
  scorebugFrom,
  seasonFrom,
  seasonRangeLabel,
  seasonWeekCard,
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
  it('writes the week range within a month, across months, and across years', () => {
    expect(weekRangeLabel(new Date(2026, 10, 22))).toBe('Nov 22 – 28, 2026')
    expect(weekRangeLabel(new Date(2026, 10, 29))).toBe('Nov 29 – Dec 5, 2026')
    expect(weekRangeLabel(new Date(2026, 11, 27))).toBe('Dec 27, 2026 – Jan 2, 2027')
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
      expect(upcomingFrom(calendar, NOW, 'GPP', { phase: 'GPP', week: 4, day: 3 })).toEqual([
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
      expect(upcomingFrom(null, NOW, 'GPP')).toEqual([])
    })

    it("starts with today's own workout when the one finished today was Monday's", () => {
      const next = upcomingFrom(WEEK, NOW, 'GPP', { phase: 'GPP', week: 4, day: 1 })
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
      expect(rows(missed, NOW, 'GPP', null, 3)).toEqual([
        'TUE 24 Missed',
        'WED 25 Lower Body Foundation',
        'FRI 27 Upper Push/Pull',
      ])
    })

    it("keeps the other week's copy of today's workout: a different slot is a different workout", () => {
      const repeated: CalendarDataInput = {
        '2026-11-25': { workouts: [workout({ templateId: 'rep', week: 2, day: 1 })] },
        '2026-12-02': { workouts: [workout({ templateId: 'rep', week: 3, day: 1 })] },
      }
      const next = upcomingFrom(repeated, NOW, 'GPP', { phase: 'GPP', week: 2, day: 1 })
      expect(next.map((u) => u.slot)).toEqual([{ phase: 'GPP', week: 3, day: 1 }])
    })

    it('lists both workouts of a day that has two', () => {
      const two: CalendarDataInput = {
        '2026-11-26': { workouts: [workout({ name: 'A' }), workout({ name: 'B', day: 4 })] },
      }
      expect(rows(two, NOW, 'GPP')).toEqual(['THU 26 A', 'THU 26 B'])
    })

    it('leaves out what a finished phase left undone, except where the athlete moved it ahead', () => {
      const calendar: CalendarDataInput = {
        '2026-11-20': { workouts: [workout({ name: 'Left undone', week: 4, day: 5 })] },
        '2026-11-23': { workouts: [workout({ name: 'Moved, missed', movedFrom: '2026-11-18' })] },
        '2026-11-27': { workouts: [workout({ name: 'Moved ahead', movedFrom: '2026-11-19' })] },
        '2026-11-28': { workouts: [workout({ name: 'Not due yet', week: 4, day: 6 })] },
        '2026-11-30': { workouts: [workout({ name: 'Train', phase: 'SPP', week: 1, day: 1 })] },
      }
      expect(rows(calendar, NOW, 'SPP')).toEqual(['FRI 27 Moved ahead', 'MON 30 Train'])
    })

    it('says the month of a workout a week or more away, either way', () => {
      const calendar: CalendarDataInput = {
        '2026-11-18': { workouts: [workout({ day: 1 })] },
        '2026-12-01': { workouts: [workout({ day: 2 })] },
        '2026-12-02': { workouts: [workout({ day: 3 })] },
      }
      expect(upcomingFrom(calendar, NOW, 'GPP', null, 3).map((u) => u.month)).toEqual([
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
      state: STATE,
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
    expect(paused.scorebug?.week).toBe(4)
  })

  it('carries the clock honestly: paused when pausedAt is set, running when it is not', () => {
    const paused = todayPausedFrom({
      now: NOW,
      state: STATE,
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
      state: STATE,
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
      state: STATE,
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

  it('never writes a fixed season length', () => {
    const program = programFrom({
      now: NOW,
      state: { ...STATE, weeksPerPhase: 4, phase: 'SSP' },
      calendar: WEEK,
    })
    expect(JSON.stringify(program)).not.toMatch(/\b1[23]\s*weeks\b/i)
    expect(JSON.stringify(program)).not.toMatch(/\$35\b/)
    expect(program.season.weeks).toHaveLength(12)
    expect(program.season.currentWeek).toBe(12)
  })

  it('names the check-in that opens each locked phase', () => {
    expect(phaseUnlockNote('SPP')).toBe('Unlocks after your Build check-in.')
    expect(phaseUnlockNote('SSP')).toBe('Unlocks after your Train check-in.')
  })

  it('says why a phase is locked in one plain sentence, naming the phase and its check-in', () => {
    expect(phaseUnlockWhy('SPP')).toBe(
      'Each phase builds on the one before, so Train opens once you finish your Build check-in.'
    )
    expect(phaseUnlockWhy('SSP')).toBe(
      'Each phase builds on the one before, so Sharpen opens once you finish your Train check-in.'
    )
    for (const phase of ['SPP', 'SSP']) {
      expect(phaseUnlockWhy(phase)).not.toMatch(/\b[GS]PP\b|\bSSP\b|\bweeks?\b/)
    }
  })
})

describe('seasonFrom', () => {
  const season = seasonFrom({
    today: NOW,
    state: SEASON_STATE,
    calendar: seasonCalendar(),
    unlockedPhases: ['GPP'],
  })

  it('lays out Build, Train and Sharpen in plan weeks, locking the ones not unlocked', () => {
    expect(season.currentWeek).toBe(3)
    expect(season.phases).toEqual([
      {
        phase: 'GPP',
        word: 'Build',
        from: 1,
        to: 3,
        current: true,
        locked: false,
        lockNote: null,
      },
      {
        phase: 'SPP',
        word: 'Train',
        from: 4,
        to: 6,
        current: false,
        locked: true,
        lockNote: 'Unlocks after your Build check-in.',
      },
      {
        phase: 'SSP',
        word: 'Sharpen',
        from: 7,
        to: 9,
        current: false,
        locked: true,
        lockNote: 'Unlocks after your Train check-in.',
      },
    ])
    expect(season.weeks.map((w) => [w.week, w.word, w.status, w.locked])).toEqual([
      [1, 'Build', 'done', false],
      [2, 'Build', 'done', false],
      [3, 'Build', 'current', false],
      [4, 'Train', 'upcoming', true],
      [5, 'Train', 'upcoming', true],
      [6, 'Train', 'upcoming', true],
      [7, 'Sharpen', 'upcoming', true],
      [8, 'Sharpen', 'upcoming', true],
      [9, 'Sharpen', 'upcoming', true],
    ])
  })

  it('follows the server when it has unlocked a phase', () => {
    const open = seasonFrom({
      today: NOW,
      state: SEASON_STATE,
      calendar: seasonCalendar(),
      unlockedPhases: ['GPP', 'SPP'],
    })
    expect(open.phases.map((p) => p.locked)).toEqual([false, false, true])
    // Without the server's list, every phase after the athlete's own is locked
    const guessed = seasonFrom({
      today: NOW,
      state: SEASON_STATE,
      calendar: seasonCalendar(),
    })
    expect(guessed.phases.map((p) => p.locked)).toEqual([false, true, true])
  })

  it("gives the current week's card its dates, sessions, Done and Today", () => {
    const card = seasonWeekCard(season, 3)
    expect(card).toMatchObject({
      week: 3,
      thisWeek: true,
      title: 'This week · Nov 23 – Nov 29',
      word: 'Build',
      status: 'current',
      locked: false,
      lockNote: null,
      lockWhy: null,
      spoken: 'Week 3, Build, this week',
    })
    expect(card.sessions.map((s) => [s.day, s.date, s.name, s.meta, s.status])).toEqual([
      ['MON', 23, 'Lower Body Foundation', '45 min · 5 exercises', 'done'],
      ['WED', 25, 'Upper Push/Pull', '40 min · 5 exercises', 'today'],
      ['FRI', 27, 'Power & Conditioning', '35 min · 4 exercises', null],
    ])
    expect(card.sessions[1]).toMatchObject({
      templateId: 't3-2',
      dateLabel: 'Wed, Nov 25',
    })
  })

  it('marks a past week done, with every session Done', () => {
    const card = seasonWeekCard(season, 1)
    expect(card).toMatchObject({
      label: 'Week 1 · Nov 9 – Nov 15',
      title: 'Nov 9 – Nov 15',
      thisWeek: false,
      status: 'done',
      locked: false,
      spoken: 'Week 1, Build',
    })
    expect(card.sessions.map((s) => s.status)).toEqual(['done', 'done', 'done'])
  })

  it('locks a week of a phase not unlocked yet, and says which check-in opens it', () => {
    const card = seasonWeekCard(season, 7)
    expect(card).toMatchObject({
      label: 'Week 7 · Dec 21 – Dec 27',
      title: 'Dec 21 – Dec 27',
      status: 'upcoming',
      locked: true,
      lockNote: 'Unlocks after your Train check-in.',
      lockWhy:
        'Each phase builds on the one before, so Sharpen opens once you finish your Train check-in.',
      spoken: 'Week 7, Sharpen, locked',
    })
    expect(card.sessions).toHaveLength(3)
    expect(card.sessions.every((s) => s.status === null)).toBe(true)
  })

  it('writes both months for a week that runs into the next, and across the year', () => {
    expect(seasonWeekCard(season, 4).label).toBe('Week 4 · Nov 30 – Dec 6')
    expect(seasonWeekCard(season, 4).sessions.map((s) => `${s.day} ${s.date}`)).toEqual([
      'MON 30',
      'WED 2',
      'FRI 4',
    ])
    expect(seasonWeekCard(season, 9).label).toBe('Week 9 · Jan 4 – Jan 10')
    // The scorebug carries the number, so the visible title is the dates alone
    expect(seasonWeekCard(season, 9).title).toBe('Jan 4 – Jan 10')
    expect(seasonRangeLabel(new Date(2026, 11, 28), new Date(2027, 0, 3))).toBe('Dec 28 – Jan 3')
  })

  it('dates a week with no sessions from its neighbours, with nothing listed', () => {
    const gap = seasonFrom({
      today: NOW,
      state: SEASON_STATE,
      calendar: seasonCalendar({ skip: [5] }),
      unlockedPhases: ['GPP'],
    })
    const card = seasonWeekCard(gap, 5)
    expect(card.label).toBe('Week 5 · Dec 7 – Dec 13')
    expect(card.sessions).toEqual([])
    expect(card.locked).toBe(true)
    // No calendar at all: the week has no dates to give
    const bare = seasonFrom({
      today: NOW,
      state: SEASON_STATE,
      calendar: null,
    })
    expect(seasonWeekCard(bare, 2).title).toBe('Week 2')
    expect(seasonWeekCard(bare, 3).title).toBe('This week')
  })

  it('keeps the longest real names whole', () => {
    const longest = [
      'Total Body Power, Conditioning & Single-Leg Stability',
      'Upper Body Push/Pull Strength & Anti-Rotation Core',
    ]
    const named = seasonFrom({
      today: NOW,
      state: SEASON_STATE,
      calendar: seasonCalendar({ names: longest }),
    })
    expect(seasonWeekCard(named, 3).sessions.map((s) => s.name)).toEqual([
      longest[0],
      longest[1],
      longest[0],
    ])
  })

  it('keeps its own seven dates when a workout moves away, and lists it with its new date', () => {
    const calendar = { ...seasonCalendar() } as Record<string, { workouts: CalendarWorkoutInput[] }>
    // Week 4 is planned for Nov 30, Dec 2 and Dec 4. Monday's went to Wednesday Dec 16,
    // Friday's to Sunday Dec 6, which is still inside its dates
    const move = (from: string, to: string) => {
      const [w] = calendar[from].workouts
      calendar[from] = { workouts: [] }
      calendar[to] = {
        workouts: [...(calendar[to]?.workouts ?? []), { ...w, movedFrom: from }],
      }
    }
    move('2026-11-30', '2026-12-16')
    move('2026-12-04', '2026-12-06')
    const season = seasonFrom({ today: NOW, state: SEASON_STATE, calendar })
    const card = seasonWeekCard(season, 4)
    expect(card.label).toBe('Week 4 · Nov 30 – Dec 6')
    expect(card.sessions.map((s) => [s.day, s.date, s.month, s.dateISO])).toEqual([
      ['WED', 2, null, '2026-12-02'],
      ['SUN', 6, null, '2026-12-06'],
      ['WED', 16, 'Dec', '2026-12-16'],
    ])
    // The week it went to keeps its own three
    expect(seasonWeekCard(season, 6).sessions).toHaveLength(3)
    // A slot listed twice (an older backend also lists a done session on its
    // planned date) counts once
    calendar['2026-12-20'] = { workouts: [calendar['2026-12-02'].workouts[0]] }
    expect(
      seasonWeekCard(seasonFrom({ today: NOW, state: SEASON_STATE, calendar }), 4).sessions
    ).toHaveLength(3)
  })

  it("keeps a week's dates when its workouts were done early or late", () => {
    const calendar = { ...seasonCalendar() } as Record<string, { workouts: CalendarWorkoutInput[] }>
    // Week 2 is planned for Nov 16, 18 and 20. The first was done the day
    // before, the last the Monday after, next to week 3's own workout
    const doneOn = (planned: string, on: string) => {
      const [done] = calendar[planned].workouts
      calendar[planned] = { workouts: [] }
      calendar[on] = {
        workouts: [
          ...(calendar[on]?.workouts ?? []),
          { ...done, isCompleted: true, plannedDate: planned },
        ],
      }
    }
    doneOn('2026-11-16', '2026-11-15')
    doneOn('2026-11-20', '2026-11-23')
    const shown = seasonFrom({ today: NOW, state: SEASON_STATE, calendar })
    const card = seasonWeekCard(shown, 2)
    expect(card.label).toBe('Week 2 · Nov 16 – Nov 22')
    expect(card.sessions.map((s) => `${s.day} ${s.date}`)).toEqual(['SUN 15', 'WED 18', 'MON 23'])
    // Outside the card's dates, so the row says which month
    expect(card.sessions.map((s) => s.month)).toEqual(['Nov', null, 'Nov'])
    expect(seasonWeekCard(shown, 3).sessions).toHaveLength(3)
  })

  it('lists only the plan’s own workouts, not a Redo logged that week', () => {
    const calendar = { ...seasonCalendar() } as Record<string, { workouts: CalendarWorkoutInput[] }>
    // Week 2's first two workouts were swapped, the first redone on the 17th
    const [first] = calendar['2026-11-16'].workouts
    calendar['2026-11-17'] = {
      workouts: [{ ...first, name: 'Redo', day: 2, isCompleted: true, loggedOnly: true }],
    }
    const card = seasonWeekCard(seasonFrom({ today: NOW, state: SEASON_STATE, calendar }), 2)
    expect(card.sessions.map((s) => s.name)).toEqual([
      'Lower Body Foundation',
      'Upper Push/Pull',
      'Power & Conditioning',
    ])
  })

  it('clamps a week outside the season to its ends', () => {
    expect(seasonWeekCard(season, 0).week).toBe(1)
    expect(seasonWeekCard(season, 40).week).toBe(9)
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

/** What "Week schedule" on a plan week's card opens: the hook's own steps. */
function openFromCard(
  season: ReturnType<typeof seasonFrom>,
  planWeek: number,
  calendar: CalendarDataInput,
  weeksPerPhase: number,
  today: Date
) {
  const { offset, phaseWeek } = planWeekSchedule({ season, planWeek, weeksPerPhase, today })
  const anchor = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset * 7)
  return weekScheduleFrom({
    calendar,
    anchor,
    today,
    weeksPerPhase,
    phaseWeek,
  })
}

const sessionDays = (week: { days: readonly ScheduleDay[] }) =>
  week.days.flatMap((d) => (d.kind === 'session' ? [`${d.day} ${d.name} ${d.status}`] : []))

describe('Program week card and Week schedule agree', () => {
  describe('a program started midweek (Mon/Wed/Fri from Wed Nov 25)', () => {
    // Mon Nov 30; Build week 1 done, the athlete is on week 2
    const today = new Date(2026, 10, 30, 9)
    const calendar = laidOut(new Date(2026, 10, 25), [1, 3, 5], 4, (p, w) => p === 'GPP' && w === 1)
    const season = seasonFrom({
      today,
      state: { phase: 'GPP', week: 2, day: 1, weeksPerPhase: 4 },
      calendar,
      unlockedPhases: ['GPP'],
    })

    it("dates a plan week by its own sessions: Wednesday to the next week's Monday", () => {
      const card = seasonWeekCard(season, 3)
      expect(card.label).toBe('Week 3 · Dec 9 – Dec 15')
      expect(card.sessions.map((s) => s.dateLabel)).toEqual([
        'Wed, Dec 9',
        'Fri, Dec 11',
        'Mon, Dec 14',
      ])
    })

    it('dates a plan week from the day it starts when the calendar says so', () => {
      // Weeks start on Tuesday the 24th, the day before the first session
      const start = new Date(2026, 10, 24)
      const weekStarts = Array.from({ length: 12 }, (_, i) =>
        isoDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7 * i))
      )
      const state = { phase: 'GPP', week: 2, day: 1, weeksPerPhase: 4 }
      const dated = seasonFrom({ today: new Date(2026, 11, 1, 9), state, calendar, weekStarts })
      expect(seasonWeekCard(dated, 3).label).toBe('Week 3 · Dec 8 – Dec 14')
      // Its first day is a rest day, and already this week
      expect(seasonWeekCard(dated, 2).label).toBe('This week · Dec 1 – Dec 7')
      // A workout moved past the week, or before it, leaves its dates alone
      const later = { ...calendar, '2026-12-14': { workouts: [] } }
      later['2026-12-16'] = {
        workouts: [...calendar['2026-12-14'].workouts, ...calendar['2026-12-16'].workouts],
      }
      const early = { ...calendar, '2026-12-09': { workouts: [] } }
      early['2026-12-07'] = {
        workouts: [...calendar['2026-12-07'].workouts, ...calendar['2026-12-09'].workouts],
      }
      for (const moved of [later, early]) {
        const card = seasonWeekCard(seasonFrom({ today, state, calendar: moved, weekStarts }), 3)
        expect(card.label).toBe('Week 3 · Dec 8 – Dec 14')
        expect(card.sessions).toHaveLength(3)
      }
      // A week with nothing on the calendar has its own dates too
      const empty = seasonFrom({ today, state, calendar: {}, weekStarts })
      expect(seasonWeekCard(empty, 12).label).toBe('Week 12 · Feb 9 – Feb 15')
    })

    it("opens a later week's schedule on the calendar week of its first session, labelled as that week", () => {
      const week = openFromCard(season, 3, calendar, 4, today)
      expect(week.title).toBe('Dec 6 – 12, 2026')
      expect(week.supporting).toBe('Week 3 of 4')
      expect(sessionDays(week)).toContain('WED GPP W3 D1 scheduled')
    })

    it("opens a done week's schedule on its first session, and the athlete's own on its first not done", () => {
      const done = openFromCard(season, 1, calendar, 4, today)
      expect([done.title, done.supporting]).toEqual(['Nov 22 – 28, 2026', 'Week 1 of 4'])
      const own = openFromCard(season, 2, calendar, 4, today)
      expect([own.title, own.supporting]).toEqual(['Nov 29 – Dec 5, 2026', 'Week 2 of 4'])
    })

    it('opens on the calendar week of the first session not done when the week is part done', () => {
      const partDone = laidOut(
        new Date(2026, 10, 25),
        [1, 3, 5],
        4,
        (p, w, d) => p === 'GPP' && (w === 1 || (w === 2 && d < 3))
      )
      // Week 2 runs Wed Dec 2 – Mon Dec 7; only its Monday is left
      const { offset } = planWeekSchedule({
        season: seasonFrom({
          today,
          state: { phase: 'GPP', week: 2, day: 3, weeksPerPhase: 4 },
          calendar: partDone,
        }),
        planWeek: 2,
        weeksPerPhase: 4,
        today,
      })
      expect(offset).toBe(1)
    })

    it('opens on the first unfinished workout inside the dates, not one moved out of them', () => {
      const open = (workouts: CalendarDataInput) =>
        planWeekSchedule({
          season: seasonFrom({
            today,
            state: { phase: 'GPP', week: 2, day: 1, weeksPerPhase: 4 },
            calendar: workouts,
          }),
          planWeek: 2,
          weeksPerPhase: 4,
          today,
        }).offset
      // Week 2 is Wed Dec 2, Fri Dec 4 and Mon Dec 7. Two of them go to January
      const slot = (day: number) => ({ phase: 'GPP' as const, week: 2, day })
      let moved = applyScheduleMove(calendar, { slot: slot(1), toISO: '2027-01-19' })
      moved = applyScheduleMove(moved, { slot: slot(2), toISO: '2027-01-21' })
      expect(open(moved)).toBe(1)
      // With all three gone, the card's first date
      expect(open(applyScheduleMove(moved, { slot: slot(3), toISO: '2027-01-23' }))).toBe(0)
    })

    it('labels the Week view by its first workout once the athlete steps to another week', () => {
      const anchor = new Date(2026, 11, 7)
      const stepped = weekScheduleFrom({
        calendar,
        anchor,
        today,
        weeksPerPhase: 4,
      })
      expect([stepped.title, stepped.supporting]).toEqual(['Dec 6 – 12, 2026', 'Week 2 of 4'])
    })

    it('reads "This week" only while today falls in the week\'s dates', () => {
      // Week 2 runs Dec 2 – Dec 7: the athlete is a week ahead, today is in week 1's dates
      expect(seasonWeekCard(season, 2).label).toBe('Week 2 · Dec 2 – Dec 8')
      expect(seasonWeekCard(season, 2).thisWeek).toBe(true)
      const onTime = seasonFrom({
        today: new Date(2026, 11, 3),
        state: { phase: 'GPP', week: 2, day: 2, weeksPerPhase: 4 },
        calendar,
      })
      expect(seasonWeekCard(onTime, 2)).toMatchObject({
        title: 'This week · Dec 2 – Dec 8',
        spoken: 'Week 2, Build, this week',
      })
    })
  })

  describe('an athlete behind the calendar (Mon/Wed/Fri from Sun Nov 1, only week 1 done, today Mon Nov 30)', () => {
    const today = new Date(2026, 10, 30, 9)
    const calendar = laidOut(new Date(2026, 10, 1), [1, 3, 5], 4, (p, w) => p === 'GPP' && w === 1)
    const season = seasonFrom({
      today,
      state: { phase: 'GPP', week: 2, day: 1, weeksPerPhase: 4 },
      calendar,
      unlockedPhases: ['GPP'],
    })

    it("names the athlete's own week by number, with no Today on its rows", () => {
      const card = seasonWeekCard(season, season.currentWeek)
      expect(card).toMatchObject({
        week: 2,
        thisWeek: true,
        label: 'Week 2 · Nov 9 – Nov 15',
        title: 'Nov 9 – Nov 15',
        spoken: 'Week 2, Build',
      })
      expect(card.sessions.map((s) => [s.dateLabel, s.status])).toEqual([
        ['Mon, Nov 9', null],
        ['Wed, Nov 11', null],
        ['Fri, Nov 13', null],
      ])
    })

    it("opens the athlete's own Week schedule on the week of its first session not done", () => {
      const week = openFromCard(season, 2, calendar, 4, today)
      expect([week.title, week.supporting]).toEqual(['Nov 8 – 14, 2026', 'Week 2 of 4'])
      expect(sessionDays(week)).toEqual([
        'MON GPP W2 D1 scheduled',
        'WED GPP W2 D2 scheduled',
        'FRI GPP W2 D3 scheduled',
      ])
    })

    it("never marks a locked session Today: not on today's calendar week, not on a scrubbed card", () => {
      // Today's calendar week holds Train's locked first week
      const thisCalendarWeek = weekScheduleFrom({
        calendar,
        anchor: today,
        today,
        weeksPerPhase: 4,
      })
      expect(sessionDays(thisCalendarWeek)).toEqual([
        'MON SPP W1 D1 scheduled',
        'WED SPP W1 D2 scheduled',
        'FRI SPP W1 D3 scheduled',
      ])
      const locked = seasonWeekCard(season, 5)
      expect(locked).toMatchObject({
        locked: true,
        label: 'Week 5 · Nov 30 – Dec 6',
        title: 'Nov 30 – Dec 6',
      })
      expect(locked.sessions.map((s) => s.status)).toEqual([null, null, null])
      // Every row of every week: Today only ever on today's own date
      for (const week of season.weeks) {
        for (const s of week.sessions) {
          if (s.status === 'today') expect(s.dateLabel).toBe('Mon, Nov 30')
        }
      }
    })

    it("keeps Today on an unlocked session on today's date", () => {
      const unlocked = laidOut(
        new Date(2026, 10, 1),
        [1, 3, 5],
        4,
        (p, w) => p === 'GPP' && w === 1,
        ['GPP', 'SPP']
      )
      const open = seasonFrom({
        today,
        state: { phase: 'GPP', week: 2, day: 1, weeksPerPhase: 4 },
        calendar: unlocked,
        unlockedPhases: ['GPP', 'SPP'],
      })
      expect(seasonWeekCard(open, 5).sessions.map((s) => s.status)).toEqual(['today', null, null])
      const week = weekScheduleFrom({
        calendar: unlocked,
        anchor: today,
        today,
        weeksPerPhase: 4,
      })
      expect(sessionDays(week)[0]).toBe('MON SPP W1 D1 today')
    })
  })

  it("counts the slider's weeks with the calendar's weeks per phase when given", () => {
    const today = new Date(2026, 11, 28)
    const calendar = laidOut(new Date(2026, 11, 7), [1, 3, 5], 5)
    // The program state still says 4 a phase; the calendar lays out 5
    const state = { phase: 'GPP' as const, week: 4, day: 1, weeksPerPhase: 4 }
    const season = seasonFrom({ today, state, calendar, weeksPerPhase: 5 })
    expect(season.weeks).toHaveLength(15)
    expect(season.phases[1]).toMatchObject({ from: 6, to: 10 })
    expect(seasonWeekCard(season, 5).label).toBe('Week 5 · Jan 4 – Jan 10')
    const board = programFrom({
      now: today,
      state,
      calendar,
      weeksPerPhase: 5,
    })
    expect(board.season.weeks).toHaveLength(15)
    expect(phaseWeekOf(6, 'SPP', 5)).toBe(1)
  })
})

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
    expect(week.title).toBe('Nov 22 – 28, 2026')
    expect(week.supporting).toBe('Week 4 of 4')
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
    expect(said(new Date(2026, 10, 29))).toBe('Week 1 of 4')
    expect(said(new Date(2026, 11, 15))).toBe('Week 2 of 4')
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
    expect(week.supporting).toBe('Week 4 of 5')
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
    monthScheduleFrom({ calendar: SEASON, today: NOW, month: NOVEMBER, selectedDay: null, ...over })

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
      state: STATE,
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
