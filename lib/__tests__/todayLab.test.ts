import {
  BIG_WORD_RANGE,
  HEADLINE_RANGE,
  POSTER_PRESETS,
  parsePosterSettings,
  posterLight,
  posterStatSize,
  presetOf,
  rulesBroken,
  rulesLine,
  settingsSummary,
  liveClockText,
  mondayOf,
  playDrawnShare,
  playLengths,
  playPath,
  playStops,
  posterFontSize,
  pregameWord,
  reachedStop,
  stopsFrom,
  todayLabFrom,
  upcomingFrom,
  upcomingFromUpNext,
  weekDaysFrom,
} from '../todayLab'
import type { CalendarDataInput, TodayData, TodayPausedData } from '../trainingScreens'

const NOW = new Date(2026, 10, 25, 9, 0) // Wednesday, Nov 25, 2026

const SCOREBUG = { week: 4, phase: 'Build' as const, phaseStep: 1, phaseOf: 3 }

const TODAY: TodayData = {
  dateLabel: 'Wednesday, Nov 25',
  scorebug: SCOREBUG,
  workout: { name: 'Lower Body Foundation', minutes: 45, exerciseCount: 5, done: false },
  upNext: {
    dayShort: 'FRI',
    dayName: 'Friday',
    date: 27,
    name: 'Upper Push/Pull',
    meta: '40 min · 5 exercises',
  },
  checkIn: null,
}

const PAUSED: TodayPausedData = {
  dateLabel: 'Wednesday, Nov 25',
  scorebug: SCOREBUG,
  workoutName: 'Lower Body Foundation',
  doneCount: 2,
  total: 3,
  elapsedMinutes: 18,
  lifts: [
    { id: 'a', name: 'Back Squat', prescription: '4 × 6', status: 'done' },
    { id: 'b', name: 'Trap Bar Deadlift', prescription: '3 × 5', status: 'done' },
    { id: 'c', name: 'Walking Lunge', prescription: '3 × 10', status: 'next' },
  ],
}

function workout(templateId: string, name: string, isCompleted = false, isLocked = false) {
  return {
    templateId,
    name,
    phase: 'GPP',
    week: 4,
    day: 1,
    exerciseCount: 5,
    estimatedDurationMinutes: 40,
    isCompleted,
    isLocked,
  }
}

const CALENDAR: CalendarDataInput = {
  '2026-11-23': { workouts: [workout('t0', 'Power & Conditioning', true)] },
  '2026-11-25': { workouts: [workout('t1', 'Lower Body Foundation')] },
  '2026-11-27': { workouts: [workout('t2', 'Upper Push/Pull')] },
  '2026-11-28': { workouts: [workout('t3', 'Locked Day', false, true)] },
  '2026-11-30': { workouts: [workout('t4', 'Total Body')] },
  '2026-12-02': { workouts: [workout('t5', 'Later Still')] },
}

describe('todayLabFrom', () => {
  it('is ready when today has a workout to start', () => {
    const model = todayLabFrom({ now: NOW, today: TODAY, liftNames: ['Back Squat', 'Lunge'] })
    expect(model.state).toBe('ready')
    expect(model.weekday).toBe('Wednesday')
    expect(model.month).toBe('Nov')
    expect(model.day).toBe(25)
    expect(model.week).toBe(4)
    expect(model.workout).toEqual({ name: 'Lower Body Foundation', minutes: 45, exerciseCount: 5 })
    expect(model.stops.map((s) => s.status)).toEqual(['later', 'later'])
    expect(model.upcoming[0].name).toBe('Upper Push/Pull')
  })

  it('is done once today is logged, with every stop done', () => {
    const today = { ...TODAY, workout: { ...TODAY.workout!, done: true } }
    const model = todayLabFrom({ now: NOW, today, liftNames: ['A', 'B'], finalSeconds: 2830 })
    expect(model.state).toBe('done')
    expect(model.stops.every((s) => s.status === 'done')).toBe(true)
    expect(model.final).toEqual({ exerciseCount: 5, durationSeconds: 2830 })
  })

  it('is rest with no workout today', () => {
    expect(todayLabFrom({ now: NOW, today: { ...TODAY, workout: null } }).state).toBe('rest')
  })

  it('is setup with no program', () => {
    const model = todayLabFrom({ now: NOW, today: { ...TODAY, scorebug: null, workout: null } })
    expect(model.state).toBe('setup')
    expect(model.week).toBeNull()
  })

  it('is locked when the workout is in a closed phase, and keeps the reason', () => {
    const locked = { text: 'Train opens after your check-in.', actionLabel: 'Check in' }
    const model = todayLabFrom({ now: NOW, today: TODAY, locked })
    expect(model.state).toBe('locked')
    expect(model.locked).toEqual(locked)
  })

  it('is live with a paused session, whatever today holds', () => {
    const clock = { startedAt: 1000, pausedAt: 61_000, pausedSeconds: 0 }
    const model = todayLabFrom({ now: NOW, today: TODAY, paused: PAUSED, clock })
    expect(model.state).toBe('live')
    expect(model.live).toEqual({
      doneCount: 2,
      total: 3,
      elapsedMinutes: 18,
      clock,
      nextName: 'Walking Lunge',
    })
    expect(model.stops.map((s) => s.status)).toEqual(['done', 'done', 'next'])
  })
})

describe('liveClockText', () => {
  it('stands still at the pause', () => {
    const model = todayLabFrom({
      now: NOW,
      paused: PAUSED,
      clock: { startedAt: 0, pausedAt: 1_122_000, pausedSeconds: 0 },
    })
    expect(liveClockText(model, 9_999_999)).toBe('18:42')
  })

  it('falls back to the elapsed minutes', () => {
    expect(liveClockText(todayLabFrom({ now: NOW, paused: PAUSED }), 0)).toBe('18:00')
  })
})

describe('the week and what is next', () => {
  it('starts the week on Monday', () => {
    expect(mondayOf(NOW).getDate()).toBe(23)
    expect(mondayOf(new Date(2026, 10, 29)).getDate()).toBe(23) // a Sunday
  })

  it('reads Monday to Sunday with planned, done and today', () => {
    const days = weekDaysFrom(CALENDAR, NOW)
    expect(days.map((d) => d.letter).join('')).toBe('MTWTFSS')
    expect(days.map((d) => d.date)).toEqual([23, 24, 25, 26, 27, 28, 29])
    expect(days.find((d) => d.isToday)?.date).toBe(25)
    expect(days.filter((d) => d.training).map((d) => d.date)).toEqual([23, 25, 27, 28])
    expect(days.filter((d) => d.done).map((d) => d.date)).toEqual([23])
    expect(weekDaysFrom(null, NOW)).toEqual([])
  })

  it('lists the next two open sessions, skipping today and locked ones', () => {
    const next = upcomingFrom(CALENDAR, NOW, 't1')
    expect(next.map((u) => `${u.dayShort} ${u.date} ${u.name}`)).toEqual([
      'FRI 27 Upper Push/Pull',
      'MON 30 Total Body',
    ])
    expect(next[0].meta).toBe('40 min · 5 exercises')
  })

  it('reads the shipping Up next row', () => {
    const [one] = upcomingFromUpNext(TODAY.upNext)
    expect(one.exerciseCount).toBe(5)
    expect(one.minutes).toBe(40)
    expect(upcomingFromUpNext(null)).toEqual([])
  })

  it('marks lifts done up to the count, then next when live', () => {
    expect(stopsFrom(['a', 'b', 'c'], 1, true).map((s) => s.status)).toEqual(['done', 'next', 'later'])
    expect(stopsFrom(['a', 'b'], 0, false).map((s) => s.status)).toEqual(['later', 'later'])
  })
})

describe('direction helpers', () => {
  it('sizes the poster to the longest word, within bounds', () => {
    const short = posterFontSize('Upper Push/Pull', 370)
    const long = posterFontSize('Lower Body Foundation', 370)
    const longest = posterFontSize('Total Body Power, Conditioning & Single-Leg Stability', 370)
    expect(short).toBeGreaterThan(long)
    expect(long).toBeGreaterThanOrEqual(longest)
    expect(longest).toBeGreaterThanOrEqual(44)
    expect(posterFontSize('Go', 370)).toBe(96)
    // The longest word fits the width at the estimated advance.
    expect('FOUNDATION'.length * long * 0.5).toBeLessThanOrEqual(370)
  })

  it('has a start word for the pilot sports and a plain one otherwise', () => {
    expect(pregameWord('basketball')).toBe('Tip-off')
    expect(pregameWord('soccer')).toBe('Kickoff')
    expect(pregameWord('track-sprints-jumps')).toBe('On your marks')
    expect(pregameWord('weightlifting')).toBe('Pre-game')
  })

  it('lays one stop per exercise inside the board, top to bottom', () => {
    const stops = playStops(5, 340, 400)
    expect(stops).toHaveLength(5)
    for (const p of stops) {
      expect(p.x >= 36 && p.x <= 304 && p.y >= 36 && p.y <= 364).toBe(true)
    }
    expect(stops.map((p) => p.y)).toEqual([...stops.map((p) => p.y)].sort((a, b) => a - b))
    expect(playStops(0, 340, 400)).toHaveLength(1)
  })

  it('draws a path through the stops and measures it', () => {
    const stops = playStops(4, 340, 400)
    expect(playPath(stops).match(/Q/g)).toHaveLength(3)
    const lengths = playLengths(stops)
    expect(lengths.at).toHaveLength(4)
    expect(lengths.at[0]).toBe(0)
    expect(lengths.at[3]).toBeCloseTo(lengths.total)
  })

  it('draws the pen up to the reached stop', () => {
    const live = todayLabFrom({ now: NOW, paused: PAUSED })
    expect(reachedStop(live, 3)).toBe(2)
    expect(reachedStop({ state: 'ready', live: null }, 3)).toBe(-1)
    expect(reachedStop({ state: 'done', live: null }, 3)).toBe(2)
    const lengths = playLengths(playStops(3, 340, 400))
    expect(playDrawnShare(lengths, -1)).toBe(0)
    expect(playDrawnShare(lengths, 2)).toBe(1)
    expect(playDrawnShare(lengths, 1)).toBeGreaterThan(0)
  })
})

describe('poster tuning settings', () => {
  const { strict, asBuilt, boldest } = POSTER_PRESETS

  it('names each preset, and calls anything else custom', () => {
    expect(presetOf(strict)).toBe('strict')
    expect(presetOf(asBuilt)).toBe('asBuilt')
    expect(presetOf(boldest)).toBe('boldest')
    expect(presetOf({ ...asBuilt, headline: 84 })).toBe('custom')
  })

  it('keeps Strict rules by the book: no rule broken', () => {
    expect(rulesBroken(strict)).toEqual([])
    expect(rulesLine(strict)).toBe('Breaks no rules')
    expect(strict.headline).toBe(28)
    expect(strict.court).toBe('off')
    expect(strict.accent).toBe('outline')
    expect(strict.backing).toBe('solid')
    expect(strict.date).toBe('row')
  })

  it('lists each rule a dial breaks, in plain words', () => {
    // The court with Strict's solid backing breaks only the court rule.
    expect(rulesBroken({ ...strict, court: 'faint' })).toEqual(['court on Today'])
    expect(rulesBroken({ ...strict, court: 'faint', backing: 'dimmed' })).toEqual([
      'court on Today',
      'type on court lines without a backing',
    ])
    expect(rulesBroken({ ...strict, bigWord: 29 })).toEqual(['headline over 28pt'])
    expect(rulesBroken({ ...strict, accent: 'wash' })).toEqual(['accent used as light (a fill)'])
    expect(rulesBroken({ ...strict, accent: 'none' })).toEqual([])
    expect(rulesBroken({ ...strict, date: 'ruler' })).toEqual(['week ruler instead of the date row'])
    expect(rulesBroken({ ...strict, midWorkout: 'clock' })).toEqual([])
    expect(rulesBroken({ ...strict, midWorkout: 'routeClock' })).toEqual(['a play on Today'])
    // A solid backing has nothing to back with the court off.
    expect(rulesBroken({ ...strict, backing: 'none' })).toEqual([])
    expect(rulesLine({ ...strict, court: 'full', backing: 'none', headline: 84 })).toBe(
      'Breaks 3 rules: court on Today, headline over 28pt, type on court lines without a backing'
    )
    expect(rulesLine({ ...strict, date: 'ruler' })).toBe('Breaks 1 rule: week ruler instead of the date row')
    expect(rulesBroken(boldest)).toHaveLength(6)
  })

  it('summarises every dial in one readable line', () => {
    const line = settingsSummary({
      ...asBuilt,
      court: 'faint',
      backing: 'dimmed',
      lineStrength: 0.4,
      headline: 84,
      washStrength: 0.45,
      midWorkout: 'routeClock',
    })
    expect(line).toContain('Poster · court Faint · type dimmed lines (lines 40%) · headline 84 / big word 132')
    expect(line).toContain('accent Wash 45% by state')
    expect(line).toContain('hero both · date ruler · mid-workout route+clock · below Up next · entrance on')
    expect(line).toContain('\nBreaks 6 rules:')
    expect(settingsSummary(strict)).toMatch(/^Poster \(Strict rules\) · court Off/)
    expect(/1[23] weeks|\$35/.test(settingsSummary(boldest))).toBe(false)
  })

  it('reads settings back safely: bad or missing dials fall back to As built', () => {
    expect(parsePosterSettings(null)).toEqual(asBuilt)
    expect(parsePosterSettings('not json')).toEqual(asBuilt)
    expect(parsePosterSettings('[1]')).toEqual(asBuilt)
    const round = { ...boldest, headline: 70, lineStrength: 0.3 }
    expect(parsePosterSettings(JSON.stringify(round))).toEqual(round)
    const bad = parsePosterSettings(JSON.stringify({ court: 'huge', headline: 400, washStrength: -2, entrance: 'yes' }))
    expect(bad.court).toBe(asBuilt.court)
    expect(bad.headline).toBe(HEADLINE_RANGE.max)
    expect(bad.washStrength).toBe(0)
    expect(bad.entrance).toBe(asBuilt.entrance)
  })

  it('lights the ground from the dials and the state', () => {
    expect(posterLight(strict, 'ready')).toEqual({ board: 0, wash: 0, lines: 0 })
    expect(posterLight(asBuilt, 'ready')).toEqual({ board: 1, wash: 0.6, lines: 0.6 })
    expect(posterLight(asBuilt, 'live').wash).toBeCloseTo(0.84)
    expect(posterLight(asBuilt, 'done').wash).toBe(0)
    expect(posterLight(asBuilt, 'rest').board).toBe(0)
    // Light fixed: every state keeps a workout day's light.
    expect(posterLight({ ...asBuilt, lightByState: false }, 'rest')).toEqual(posterLight(asBuilt, 'ready'))
    expect(posterLight({ ...boldest }, 'live').wash).toBe(1)
  })

  it('scales the stats with the headline, Title size at the system Display', () => {
    expect(posterStatSize(28)).toBe(24)
    expect(posterStatSize(96)).toBe(58)
    expect(posterStatSize(40)).toBe(28)
  })

  it('never sizes the name past the point where its longest word fits', () => {
    for (const max of [28, 44, 60, 96]) {
      const size = posterFontSize('Conditioning', 343, max, 28)
      expect('CONDITIONING'.length * size * 0.5 <= 343 && size <= max).toBe(true)
    }
  })
})
