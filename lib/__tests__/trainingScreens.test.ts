import {
  applyScheduleMove,
  calendarWeekOffset,
  fixedReason,
  isoDate,
  monthCellLabel,
  MONTH_MOVE_HINT,
  MONTH_NO_FREE_DAY,
  monthScheduleFrom,
  moveDoneSpoken,
  moveFailureNotice,
  moveRefusal,
  phaseUnlockNote,
  phaseUnlockWhy,
  phaseWeekOf,
  planWeekSchedule,
  programFrom,
  programNotice,
  scheduleTargets,
  scorebugFrom,
  seasonFrom,
  seasonRangeLabel,
  seasonWeekCard,
  sessionMeta,
  shortDateLabel,
  todayFrom,
  todayPausedFrom,
  todayWorkoutDone,
  todayWorkoutFrom,
  todayFinalFrom,
  firstLiftOf,
  upcomingFrom,
  upNextFrom,
  weekRangeLabel,
  weekScheduleFrom,
  weekOffsetFor,
  weekStart,
  workoutSlotsDone,
  checkInFrom,
  type CalendarDataInput,
  type CalendarWorkoutInput,
  type PrescriptionInput,
  type ScheduleDay,
  type SessionInput,
} from '../trainingScreens'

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
    }
    const card = todayWorkoutFrom(template, STATE, null)
    expect(card).toMatchObject({
      name: 'Lower Body Foundation',
      minutes: 45,
      exerciseCount: 3,
      done: false,
    })
    // Option C: the card names the workout and counts its lifts; it lists none
    expect(card).not.toHaveProperty('lifts')
    // The week is on Today's date row, not the card: no week line, no week bars
    expect(card).not.toHaveProperty('weekLabel')
    expect(card).not.toHaveProperty('segments')
    expect(todayWorkoutFrom(template, STATE, { status: 'completed' }).done).toBe(true)
    expect(
      todayWorkoutFrom({ ...template, estimatedDurationMinutes: 0 }, STATE, null).minutes
    ).toBeNull()
  })

  // Review round 2, B: complete the focused workout, start it again from the
  // detail, discard that attempt. The latest session is the abandoned redo,
  // but the workout's slot is done, so Today must not offer Start (a redo).
  it('reads done from the program slots, so a discarded redo leaves the workout done', () => {
    const template = {
      _id: 't1',
      name: 'Power & Conditioning',
      exercises: PRESCRIPTIONS,
    }
    expect(todayWorkoutFrom(template, STATE, { status: 'abandoned' }, WEEK).done).toBe(true)
    expect(
      todayFrom({
        now: NOW,
        state: STATE,
        workout: template,
        todaySession: { status: 'abandoned' },
        calendar: WEEK,
      }).workout?.done
    ).toBe(true)
    // No session at all (the server hides a completion from an earlier run) still reads the slot
    expect(todayWorkoutFrom(template, STATE, null, WEEK).done).toBe(true)
  })

  it('keeps a workout under way open, and an undone slot open unless its session is completed', () => {
    const done = {
      _id: 't1',
      name: 'Power & Conditioning',
      exercises: PRESCRIPTIONS,
    }
    expect(todayWorkoutDone(done, STATE, { status: 'in_progress' }, WEEK)).toBe(false)
    const open = {
      _id: 't3',
      name: 'Lower Body Foundation',
      exercises: PRESCRIPTIONS,
    }
    expect(todayWorkoutDone(open, STATE, { status: 'abandoned' }, WEEK)).toBe(false)
    expect(todayWorkoutDone(open, STATE, null, WEEK)).toBe(false)
    // Never a redo from Start: a completed session counts even if the calendar lags
    expect(todayWorkoutDone(open, STATE, { status: 'completed' }, WEEK)).toBe(true)
  })

  it('reads the session alone while the calendar is missing or does not hold the workout', () => {
    const template = {
      _id: 'elsewhere',
      name: 'Upper Push/Pull',
      exercises: PRESCRIPTIONS,
    }
    expect(todayWorkoutDone(template, STATE, { status: 'completed' }, WEEK)).toBe(true)
    expect(todayWorkoutDone(template, STATE, { status: 'abandoned' }, WEEK)).toBe(false)
    expect(todayWorkoutDone(template, STATE, { status: 'completed' }, null)).toBe(true)
    expect(todayWorkoutDone(template, STATE, { status: 'abandoned' }, undefined)).toBe(false)
  })

  it('needs every slot of a repeated workout due by this week, as the server does', () => {
    const calendar: CalendarDataInput = {
      '2026-11-02': {
        workouts: [workout({ templateId: 'rep', week: 1, day: 1, isCompleted: true })],
      },
      '2026-11-09': {
        workouts: [workout({ templateId: 'rep', week: 2, day: 1 })],
      },
      '2026-11-16': {
        workouts: [workout({ templateId: 'rep', week: 5, day: 1 })],
      },
    }
    expect(workoutSlotsDone(calendar, 'rep', { phase: 'GPP', week: 1 })).toBe(true)
    expect(workoutSlotsDone(calendar, 'rep', { phase: 'GPP', week: 2 })).toBe(false)
    // Another phase than the athlete's: done once its first slot is
    expect(workoutSlotsDone(calendar, 'rep', { phase: 'SPP', week: 1 })).toBe(true)
    expect(workoutSlotsDone(calendar, 'missing', { phase: 'GPP', week: 1 })).toBeUndefined()
  })

  it("reads only the copy the server names, not the workout's other weeks", () => {
    const calendar: CalendarDataInput = {
      '2026-11-09': {
        workouts: [workout({ templateId: 'rep', week: 2, day: 1, isCompleted: true })],
      },
      '2026-11-16': { workouts: [workout({ templateId: 'rep', week: 3, day: 1 })] },
    }
    const copy = (week: number) => ({
      _id: 'rep',
      slot: { phase: 'GPP' as const, week, day: 1 },
    })
    const week2 = { phase: 'GPP', week: 2 }
    expect(todayWorkoutDone(copy(2), week2, null, calendar)).toBe(true)
    expect(todayWorkoutDone(copy(3), week2, null, calendar)).toBe(false)
    // An older backend names no copy: done for where the athlete is now
    expect(todayWorkoutDone({ _id: 'rep' }, week2, null, calendar)).toBe(true)
  })

  it('reads slots in program order, wherever done ones show, and not history rows', () => {
    // Week 2's workout was done after the day week 3 repeats it
    const calendar: CalendarDataInput = {
      '2026-11-21': { workouts: [workout({ templateId: 'rep', week: 3, day: 1 })] },
      '2026-11-22': {
        workouts: [workout({ templateId: 'rep', week: 2, day: 1, isCompleted: true })],
      },
    }
    expect(workoutSlotsDone(calendar, 'rep', { phase: 'GPP', week: 1 })).toBe(true)
    const redone: CalendarDataInput = {
      '2026-11-20': {
        workouts: [
          workout({ templateId: 'rep', week: 1, day: 1, isCompleted: true, loggedOnly: true }),
        ],
      },
      '2026-11-21': { workouts: [workout({ templateId: 'rep', week: 3, day: 1 })] },
    }
    expect(workoutSlotsDone(redone, 'rep', { phase: 'GPP', week: 1 })).toBe(false)
  })

  it("finds Up next after today, skipping today's workout, done ones, and locked phases", () => {
    const calendar: CalendarDataInput = {
      ...WEEK,
      '2026-11-26': { workouts: [workout({ templateId: 't3' })] },
      '2026-11-27': {
        workouts: [workout({ templateId: 'locked', isLocked: true })],
      },
    }
    expect(upNextFrom(calendar, NOW, 't3')).toEqual({
      dayShort: 'SAT',
      dayName: 'Saturday',
      date: 28,
      name: 'Power & Conditioning',
      meta: '35 min · 5 exercises',
      templateId: 't5',
      slot: { phase: 'GPP', week: 4, day: 5 },
      exerciseCount: 5,
    })
    expect(upNextFrom(WEEK, NOW, 't3')?.date).toBe(27)
    expect(upNextFrom(null, NOW)).toBeNull()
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
    expect(today.upcoming?.map((u) => `${u.dayShort} ${u.date}`)).toEqual(
      upcomingFrom(WEEK, NOW).map((u) => `${u.dayShort} ${u.date}`)
    )
    expect(today.upcoming?.length).toBeLessThanOrEqual(2)
    expect(today.upcoming?.[0]).toEqual(today.upNext)
    expect(upcomingFrom(WEEK, NOW, undefined, 5).length).toBeGreaterThanOrEqual(
      today.upcoming!.length
    )
    expect(upcomingFrom(null, NOW)).toEqual([])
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
    expect(today.upNext?.name).toBe('Upper Push/Pull')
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

  it('keeps a moved session in its plan week, and stretches the dates to it', () => {
    const calendar = { ...seasonCalendar() } as Record<string, { workouts: CalendarWorkoutInput[] }>
    // Week 4's Friday (Dec 4) moved to Sunday Dec 6
    const moved = calendar['2026-12-04']
    calendar['2026-12-04'] = { workouts: [] }
    calendar['2026-12-06'] = moved
    const shifted = seasonFrom({ today: NOW, state: SEASON_STATE, calendar })
    const card = seasonWeekCard(shifted, 4)
    expect(card.sessions.map((s) => `${s.day} ${s.date}`)).toEqual(['MON 30', 'WED 2', 'SUN 6'])
    expect(card.label).toBe('Week 4 · Nov 30 – Dec 6')
    // A slot listed twice (an older backend also lists a done session on its
    // planned date) counts once
    calendar['2026-12-01'] = { workouts: [moved.workouts[0]] }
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
  it('opens a plan week on the calendar week of its first workout', () => {
    const calendar: CalendarDataInput = {
      '2026-12-07': { workouts: [workout({ phase: 'SPP', week: 1, day: 1 })] },
      '2026-12-09': { workouts: [workout({ phase: 'SPP', week: 1, day: 2 })] },
    }
    // Nov 22 week is today's; Dec 6 week is two weeks on
    expect(
      weekOffsetFor({
        calendar,
        phase: 'SPP',
        planWeek: 5,
        weeksPerPhase: 4,
        today: NOW,
      })
    ).toBe(2)
    expect(
      weekOffsetFor({
        calendar: WEEK,
        phase: 'GPP',
        planWeek: 4,
        weeksPerPhase: 4,
        today: NOW,
      })
    ).toBe(0)
    // Nothing on the calendar for that week yet
    expect(
      weekOffsetFor({
        calendar,
        phase: 'SSP',
        planWeek: 9,
        weeksPerPhase: 4,
        today: NOW,
      })
    ).toBeNull()
  })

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
 * The program calendar as convex getDateForWorkout lays it out: every slot,
 * Build to Sharpen, on the next training day from the program's start,
 * never shifting when the athlete falls behind. (The reviewer's probe.)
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
  const { offset, phaseWeek } = planWeekSchedule({
    season,
    planWeek,
    calendar,
    weeksPerPhase,
    today,
  })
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
      // A session moved past the week still stretches it
      const moved = { ...calendar, '2026-12-14': { workouts: [] } }
      moved['2026-12-16'] = {
        workouts: [...calendar['2026-12-14'].workouts, ...calendar['2026-12-16'].workouts],
      }
      const stretched = seasonFrom({ today, state, calendar: moved, weekStarts })
      expect(seasonWeekCard(stretched, 3).label).toBe('Week 3 · Dec 8 – Dec 16')
      const early = { ...calendar, '2026-12-09': { workouts: [] } }
      early['2026-12-07'] = {
        workouts: [...calendar['2026-12-07'].workouts, ...calendar['2026-12-09'].workouts],
      }
      const sooner = seasonFrom({ today, state, calendar: early, weekStarts })
      expect(seasonWeekCard(sooner, 3).label).toBe('Week 3 · Dec 7 – Dec 14')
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
        calendar: partDone,
        weeksPerPhase: 4,
        today,
      })
      expect(offset).toBe(1)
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

describe('weekScheduleFrom', () => {
  it('lays out the calendar week with rest days, done days, and today', () => {
    const week = weekScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      weeksPerPhase: 4,
    })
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

  it('dates every day, frees rest days from today on, and says why a workout stays put', () => {
    const week = weekScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      weeksPerPhase: 4,
    })
    expect(
      week.days.map((d) =>
        d.kind === 'rest'
          ? [d.dateLabel, d.free]
          : [d.dateLabel, d.canMove, d.fixed ?? null, d.dateISO]
      )
    ).toEqual([
      ['Sun, Nov 22', false],
      ['Mon, Nov 23', false, 'done', '2026-11-23'],
      ['Tue, Nov 24', false, 'done', '2026-11-24'],
      ['Wed, Nov 25', true, null, '2026-11-25'],
      ['Thu, Nov 26', true],
      ['Fri, Nov 27', true, null, '2026-11-27'],
      ['Sat, Nov 28', true, null, '2026-11-28'],
    ])
    expect(week.moving).toBe(false)
    expect(week.noTarget).toBe(false)
  })

  it('keeps a locked, past, or in-progress workout on its day', () => {
    const calendar: CalendarDataInput = {
      ...WEEK,
      '2026-11-24': { workouts: [workout({ templateId: 'missed', day: 2 })] },
      '2026-11-25': {
        workouts: [workout({ templateId: 't3', isInProgress: true })],
      },
      '2026-11-27': {
        workouts: [workout({ templateId: 'next', phase: 'SPP', isLocked: true })],
      },
    }
    const week = weekScheduleFrom({
      calendar,
      anchor: NOW,
      today: NOW,
      weeksPerPhase: 4,
    })
    const fixed = week.days
      .filter((d) => d.kind === 'session')
      .map((d) => d.kind === 'session' && d.fixed)
    expect(fixed).toEqual(['done', 'past', 'in-progress', 'locked', undefined])
    // The workout under way keeps the Today word: it is still today's
    expect(week.days.find((d) => d.key === '2026-11-25')).toMatchObject({
      status: 'today',
    })
  })

  it('picks a workout up with Move, and flags when nothing this week can take it', () => {
    const week = weekScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      weeksPerPhase: 4,
      movingKey: '2026-11-25',
    })
    expect(week).toMatchObject({
      moving: true,
      movingKey: '2026-11-25',
      noTarget: false,
    })
    // A done workout can't be picked up
    const done = weekScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      weeksPerPhase: 4,
      movingKey: '2026-11-23',
    })
    expect(done).toMatchObject({ moving: false, movingKey: null })
    // Saturday: the week's last day, nothing after it
    const saturday = new Date(2026, 10, 28, 9, 0)
    const last = weekScheduleFrom({
      calendar: WEEK,
      anchor: saturday,
      today: saturday,
      weeksPerPhase: 4,
      movingKey: '2026-11-28',
    })
    expect(last).toMatchObject({ moving: true, noTarget: true })
  })
})

describe('monthScheduleFrom (a workout under way)', () => {
  it('cannot reschedule the workout in progress', () => {
    const calendar: CalendarDataInput = {
      ...WEEK,
      '2026-11-25': {
        workouts: [workout({ templateId: 't3', isInProgress: true })],
      },
    }
    const month = monthScheduleFrom({
      calendar,
      anchor: NOW,
      today: NOW,
      phase: 'GPP',
      selectedDate: 25,
    })
    expect(month.selected).toMatchObject({
      name: 'Lower Body Foundation',
      canMove: false,
    })
    const moving = monthScheduleFrom({
      calendar,
      anchor: NOW,
      today: NOW,
      phase: 'GPP',
      selectedDate: 25,
      moving: true,
    })
    expect(moving.moving).toBe(false)
    // Friday's is free to move
    expect(
      monthScheduleFrom({
        calendar,
        anchor: NOW,
        today: NOW,
        phase: 'GPP',
        selectedDate: 27,
      }).selected?.canMove
    ).toBe(true)
  })
})

describe('scheduleTargets', () => {
  const days = weekScheduleFrom({
    calendar: WEEK,
    anchor: NOW,
    today: NOW,
    weeksPerPhase: 4,
  }).days

  it('offers the free days from today on as moves and the movable workouts as swaps', () => {
    const targets = scheduleTargets(days, '2026-11-25')
    expect(Object.values(targets).map((t) => [t.key, t.kind, t.label, t.spoken])).toEqual([
      ['2026-11-26', 'move', 'Move to Thu, Nov 26', 'Move Lower Body Foundation to Thu, Nov 26'],
      [
        '2026-11-27',
        'swap',
        'Swap with Upper Push/Pull',
        'Swap Lower Body Foundation with Upper Push/Pull, on Fri, Nov 27',
      ],
      [
        '2026-11-28',
        'swap',
        'Swap with Power & Conditioning',
        'Swap Lower Body Foundation with Power & Conditioning, on Sat, Nov 28',
      ],
    ])
    // Never "Drop here": the words say what happens
    expect(JSON.stringify(targets)).not.toMatch(/drop/i)
  })

  it('offers nothing for a workout that stays put', () => {
    expect(scheduleTargets(days, '2026-11-23')).toEqual({})
    expect(scheduleTargets(days, '2026-11-26')).toEqual({})
    expect(scheduleTargets(days, 'nope')).toEqual({})
  })

  it('swaps only within a phase, never with a workout that stays put, and only one alone on its date', () => {
    const calendar: CalendarDataInput = {
      ...WEEK,
      '2026-11-26': {
        workouts: [
          workout({ templateId: 'a', name: 'A', day: 4 }),
          workout({ templateId: 'b', name: 'B', day: 5 }),
        ],
      },
      '2026-11-27': {
        workouts: [
          workout({
            templateId: 'spp',
            name: 'Train 1',
            phase: 'SPP',
            week: 1,
            day: 1,
          }),
        ],
      },
      '2026-11-28': {
        workouts: [workout({ templateId: 'live', isInProgress: true, day: 6 })],
      },
    }
    const week = weekScheduleFrom({
      calendar,
      anchor: NOW,
      today: NOW,
      weeksPerPhase: 4,
    }).days
    expect(scheduleTargets(week, '2026-11-25')).toEqual({})
    expect(moveRefusal(week, '2026-11-25', '2026-11-27')).toBe('Workouts swap only within a phase.')
    expect(moveRefusal(week, '2026-11-25', '2026-11-28')).toBe(
      'Lower Body Foundation is in progress. Finish or end it before moving it.'
    )
    expect(moveRefusal(week, '2026-11-25', '2026-11-26')).toBe(
      'Thu, Nov 26 already has two workouts.'
    )
  })
})

describe('moveRefusal', () => {
  const days = weekScheduleFrom({
    calendar: WEEK,
    anchor: NOW,
    today: NOW,
    weeksPerPhase: 4,
  }).days

  it('says nothing for a place it can go, or for its own row', () => {
    expect(moveRefusal(days, '2026-11-25', '2026-11-26')).toBeNull()
    expect(moveRefusal(days, '2026-11-25', '2026-11-28')).toBeNull()
    expect(moveRefusal(days, '2026-11-25', '2026-11-25')).toBeNull()
  })

  it('says why a place refuses it', () => {
    expect(moveRefusal(days, '2026-11-25', '2026-11-22')).toBe('Sun, Nov 22 has passed.')
    expect(moveRefusal(days, '2026-11-25', '2026-11-24')).toBe(
      'Upper Push/Pull is done, so it stays on its day.'
    )
    expect(moveRefusal(days, '2026-11-23', '2026-11-26')).toBe(
      'Power & Conditioning is done, so it stays on its day.'
    )
  })

  it('says why each kind of workout stays put', () => {
    const named = (fixed: 'done' | 'locked' | 'past' | 'in-progress') =>
      fixedReason({
        kind: 'session',
        key: 'k',
        day: 'WED',
        date: 25,
        name: 'Upper Push/Pull',
        meta: '40 min',
        status: 'scheduled',
        fixed,
      })
    expect([named('done'), named('locked'), named('past'), named('in-progress')]).toEqual([
      'Upper Push/Pull is done, so it stays on its day.',
      'Upper Push/Pull is locked until its phase opens.',
      'Upper Push/Pull was on a day that has passed.',
      'Upper Push/Pull is in progress. Finish or end it before moving it.',
    ])
    expect(fixedReason(days[0])).toBeNull()
  })
})

describe('applyScheduleMove', () => {
  it('moves the open repeat, not the same workout already done that day', () => {
    const done = workout({ templateId: 'rep', week: 2, isCompleted: true })
    const open = workout({ templateId: 'rep', week: 3 })
    const next = applyScheduleMove(
      { '2026-11-25': { workouts: [done, open] } },
      { fromISO: '2026-11-25', toISO: '2026-11-26', templateId: 'rep' }
    )
    expect(next['2026-11-25'].workouts).toEqual([done])
    expect(next['2026-11-26'].workouts).toEqual([open])
  })

  it('moves a workout to a free day', () => {
    const next = applyScheduleMove(WEEK, {
      fromISO: '2026-11-25',
      toISO: '2026-11-26',
      templateId: 't3',
    })
    expect(next['2026-11-25'].workouts).toEqual([])
    expect(next['2026-11-26'].workouts.map((w) => w.templateId)).toEqual(['t3'])
    // The rest of the week is the same object
    expect(next['2026-11-27']).toBe(WEEK['2026-11-27'])
  })

  it('trades two workouts on a swap', () => {
    const next = applyScheduleMove(WEEK, {
      fromISO: '2026-11-25',
      toISO: '2026-11-28',
      templateId: 't3',
      swapTemplateId: 't5',
    })
    expect(next['2026-11-25'].workouts.map((w) => w.templateId)).toEqual(['t5'])
    expect(next['2026-11-28'].workouts.map((w) => w.templateId)).toEqual(['t3'])
  })

  it('leaves the calendar alone when the workout is not where it says', () => {
    expect(
      applyScheduleMove(WEEK, {
        fromISO: '2026-11-26',
        toISO: '2026-11-27',
        templateId: 't3',
      })
    ).toBe(WEEK)
  })
})

describe('move notices', () => {
  it("turns the server's refusals into plain words", () => {
    const said = (message: string) =>
      moveFailureNotice(new Error(`[CONVEX M(x)] Uncaught Error: ${message}`))
    expect(said('Workouts can only be moved within the same week')).toBe(
      "A workout moves only within its own week. It's back where it was."
    )
    expect(said('Cannot move workout to a past date')).toBe(
      "That day has passed. It's back where it was."
    )
    expect(said('Cannot swap with a completed workout')).toBe(
      "A done workout stays on its day. It's back where it was."
    )
    expect(said('Swaps must be within the same phase')).toBe(
      "Workouts swap only within a phase. It's back where it was."
    )
    expect(said('Phase SPP is locked')).toBe("That phase is still locked. It's back where it was.")
    expect(moveFailureNotice(new Error('Network down'))).toBe(
      "Couldn't save the move. It's back where it was. Try again."
    )
  })

  it('says what moved, for screen readers', () => {
    const days = weekScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      weeksPerPhase: 4,
    }).days
    const targets = scheduleTargets(days, '2026-11-25')
    expect(moveDoneSpoken('Lower Body Foundation', targets['2026-11-26'])).toBe(
      'Moved Lower Body Foundation to Thu, Nov 26.'
    )
    expect(moveDoneSpoken('Lower Body Foundation', targets['2026-11-28'])).toBe(
      'Swapped Lower Body Foundation with Power & Conditioning.'
    )
  })
})

describe('weekScheduleFrom (empty weeks)', () => {
  it('says so when the week has no sessions', () => {
    const week = weekScheduleFrom({
      calendar: {},
      anchor: new Date(2026, 10, 8),
      today: NOW,
      weeksPerPhase: 4,
    })
    expect(week.supporting).toBe('No sessions this week')
    expect(week.days.every((d) => d.kind === 'rest')).toBe(true)
  })
})

describe('monthScheduleFrom', () => {
  it('marks done dates, today, later sessions, and selects today', () => {
    const month = monthScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      phase: 'GPP',
    })
    expect(month).toMatchObject({
      label: 'November 2026',
      monthShort: 'Nov',
      phaseLabel: 'Build phase',
      firstWeekday: 0,
      days: 30,
      today: 25,
      done: [23, 24],
      upcoming: { 27: 'Upper', 28: 'Power' },
      selected: {
        label: 'Wed, Nov 25 · Today',
        name: 'Lower Body Foundation',
        meta: '45 min · 5 exercises',
      },
    })
  })

  it("selects the month's first session in a later month, with no today", () => {
    const calendar: CalendarDataInput = {
      '2026-12-02': {
        workouts: [workout({ templateId: 'd2', name: 'Upper Push/Pull', phase: 'SPP' })],
      },
    }
    const month = monthScheduleFrom({
      calendar,
      anchor: new Date(2026, 11, 1),
      today: NOW,
      phase: 'GPP',
    })
    expect(month.today).toBeNull()
    expect(month.firstWeekday).toBe(2)
    expect(month.phaseLabel).toBe('Train phase')
    expect(month.selected?.label).toBe('Wed, Dec 2')
  })

  it('picks the selected workout up: free dates from today on in its own week become drops, with the slot to move', () => {
    const month = monthScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      phase: 'GPP',
      selectedDate: 27,
      moving: true,
    })
    expect(month.moving).toBe(true)
    expect(month.selected).toMatchObject({
      canMove: true,
      slot: { phase: 'GPP', week: 4, day: 4 },
    })
    // The server moves a workout only within its Sunday-to-Saturday week: Nov 29 and 30 are the next week.
    expect(month.dropDates).toEqual({ 26: '2026-11-26' })
    expect(month.moveHint).toBe(MONTH_MOVE_HINT)
    expect(MONTH_MOVE_HINT).toBe('Tap a free day this week (Sun–Sat) to move it.')
  })

  it("points to the Week view when the week's only free days are in the next or previous month", () => {
    // Week of Nov 29 – Dec 5, seen on December: Nov 29 and 30 are free, every December day has a session.
    const calendar: CalendarDataInput = Object.fromEntries(
      [1, 2, 3, 4, 5].map((date) => [
        `2026-12-0${date}`,
        {
          workouts: [
            workout({
              templateId: `d${date}`,
              phase: 'SPP',
              week: 1,
              day: date,
            }),
          ],
        },
      ])
    )
    const month = monthScheduleFrom({
      calendar,
      anchor: new Date(2026, 11, 1),
      today: NOW,
      phase: 'GPP',
      selectedDate: 2,
      moving: true,
    })
    expect(month.moving).toBe(true)
    expect(month.dropDates).toEqual({})
    expect(month.moveHint).toBe('No free day this week in December.')
    expect(month.moveInWeekView).toBe(true)
  })

  it('says so when the week has no free day left from today on', () => {
    const full: CalendarDataInput = {
      ...WEEK,
      '2026-11-26': {
        workouts: [workout({ templateId: 't6', name: 'Speed', day: 6 })],
      },
    }
    const month = monthScheduleFrom({
      calendar: full,
      anchor: NOW,
      today: NOW,
      phase: 'GPP',
      selectedDate: 27,
      moving: true,
    })
    expect(month.dropDates).toEqual({})
    expect(month.moveHint).toBe(MONTH_NO_FREE_DAY)
    expect(month.moveInWeekView).toBe(false)
    expect(MONTH_NO_FREE_DAY).toBe('No free day left this week.')
  })

  it('has no move line while nothing is picked up', () => {
    expect(
      monthScheduleFrom({
        calendar: WEEK,
        anchor: NOW,
        today: NOW,
        phase: 'GPP',
      }).moveHint
    ).toBeNull()
  })

  it('will not pick up a done workout', () => {
    const month = monthScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      phase: 'GPP',
      selectedDate: 23,
      moving: true,
    })
    expect(month.selected?.canMove).toBe(false)
    expect(month.moving).toBe(false)
    expect(month.dropDates).toEqual({})
  })

  it('selects an explicitly tapped past or future date in the month', () => {
    const past = monthScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      phase: 'GPP',
      selectedDate: 23,
    })
    expect(past.selectedDate).toBe(23)
    expect(past.selected).toMatchObject({
      label: 'Mon, Nov 23 · Done',
      name: 'Power & Conditioning',
    })

    const future = monthScheduleFrom({
      calendar: WEEK,
      anchor: NOW,
      today: NOW,
      phase: 'GPP',
      selectedDate: 27,
    })
    expect(future.selectedDate).toBe(27)
    expect(future.selected).toMatchObject({
      label: 'Fri, Nov 27',
      name: 'Upper Push/Pull',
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
    expect(sessions.map((s) => [s.name, s.status, s.canMove])).toEqual([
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
    const ready = todayWorkoutFrom(template, STATE, null, null)
    expect(ready.firstLift).toBe('Single-Leg RDL')
    expect(ready.final).toBeNull()
    const done = todayWorkoutFrom(
      template,
      STATE,
      { status: 'completed', totalDurationSeconds: 60, exercises: [] },
      null
    )
    expect(done.done).toBe(true)
    expect(done.final?.durationSeconds).toBe(60)
  })
})
