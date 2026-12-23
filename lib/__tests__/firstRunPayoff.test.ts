import { programShape, type SkillLevel } from '../../convex/programShape'
import { EXERCISES } from '../../convex/seedData'
import { trainingSchedule } from '../../convex/trainingDays'
import { FIGURE_CLIP_BY_SLUG } from '../exerciseFigure/clips'
import {
  seasonStartForWeeks,
  seasonWeeksArg,
  toIsoDate,
  yearsForChoice,
  type YearsChoice,
} from '../firstRun'
import {
  buildPhaseSpecs,
  buildRunwaySummary,
  buildWeek1Sessions,
  buildWeekdaySchedule,
  categoryFor,
  CATEGORY_LABELS,
  identityLine,
  payoffCueLine,
  PAYOFF_EXERCISES,
  weekChanges,
  type CategoryId,
} from '../firstRunPayoff'
import { payoffChainFor } from '../exerciseFigure/chalk/payoffSequence'
import { ALL_SPORTS } from '../sportTokens'
import { HOME_GEAR, type EquipmentPreset } from '../trainingEquipment'

// A Tuesday.
const NOW = new Date(2026, 11, 22, 9)
const CATEGORIES: readonly CategoryId[] = [1, 2, 3, 4]
const PRESETS: readonly EquipmentPreset[] = ['gym', 'home', 'bodyweight']
const MWF = [1, 3, 5]
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

describe('buildRunwaySummary', () => {
  it('always agrees with the program that is saved', () => {
    const wrong: string[] = []
    for (const years of ['new', '1-2', '3+'] as YearsChoice[])
      for (const weeks of [null, 1, 5, 6, 10, 12, 20, 52])
        for (const days of [[2], MWF, EVERY_DAY]) {
          const seasonStart = weeks === null ? null : seasonStartForWeeks(weeks, NOW)
          const saved = programShape({
            yearsOfExperience: yearsForChoice(years),
            weeksUntilSeason: seasonWeeksArg(seasonStart, NOW),
            trainingDaysPerWeek: days.length,
          })
          const shown = buildRunwaySummary({
            sport: 'soccer',
            seasonStart,
            trainingDays: days,
            years,
            now: NOW,
          })
          const same = Object.entries(saved).every(
            ([key, value]) => shown[key as keyof typeof shown] === value
          )
          if (!same) wrong.push(`${years} ${weeks} ${days}`)
        }
    expect(wrong).toEqual([])
  })

  it('counts to the first game on its date', () => {
    const summary = buildRunwaySummary({
      sport: 'basketball',
      seasonStart: '2027-03-16',
      trainingDays: MWF,
      years: '1-2',
      now: NOW,
    })
    expect(summary).toMatchObject({
      sessionCount: 36,
      programWeeks: 12,
      skillLevel: 'Moderate',
      noSeason: false,
      endsInTime: true,
      eventDate: 'Mar 16',
      countLead: 'sessions to first game',
      countTail: 'Mar 16 · 12 wks',
      headline: '36 sessions to first game',
    })
  })

  it('names a block with no season, and when the plan outlasts the first game', () => {
    const base = { sport: 'swimming', trainingDays: MWF, now: NOW }
    expect(buildRunwaySummary({ ...base, seasonStart: null })).toMatchObject({
      noSeason: true,
      endsInTime: false,
      eventDate: null,
      countLead: 'sessions',
      countTail: '12-week block',
      headline: '36 sessions · 12-week block',
    })
    const soon = buildRunwaySummary({ ...base, seasonStart: seasonStartForWeeks(3, NOW) })
    expect(soon.programWeeks).toBeGreaterThan(3)
    expect(soon.countTail).toBe(`${soon.programWeeks}-week block`)
    expect(soon.endsInTime).toBe(false)
  })

  it('promises no more workouts than fit before the first game', () => {
    // 36 days out rounds up to six weeks, and six weeks of every day is 42.
    const base = { sport: 'basketball', trainingDays: EVERY_DAY, now: NOW }
    const short = buildRunwaySummary({ ...base, seasonStart: '2027-01-27' })
    expect(short).toMatchObject({
      sessionCount: 42,
      programWeeks: 6,
      endsInTime: false,
      countLead: 'sessions',
      countTail: '6-week block',
      headline: '42 sessions · 6-week block',
    })
    // The 42nd workout is on Feb 1. A game that day is too soon; the day after isn't.
    const fits = (seasonStart: string) => buildRunwaySummary({ ...base, seasonStart }).endsInTime
    expect(fits('2027-02-01')).toBe(false)
    expect(fits('2027-02-02')).toBe(true)
  })

  it('goes by the last workout’s own date, whatever the days', () => {
    const wrong: string[] = []
    for (let out = 1; out <= 200; out++)
      for (const days of [[2], [1], MWF, [0, 6], EVERY_DAY]) {
        const seasonStart = toIsoDate(new Date(2026, 11, 22 + out))
        const { sessionCount, endsInTime } = buildRunwaySummary({
          sport: 'soccer',
          seasonStart,
          trainingDays: days,
          now: NOW,
        })
        let fits = 0
        for (let i = 0; i < out; i++) if (days.includes(new Date(2026, 11, 22 + i).getDay())) fits++
        if (endsInTime !== sessionCount <= fits) wrong.push(`${out} ${days}`)
      }
    expect(wrong).toEqual([])
  })

  it('reads no days as none, not as the default week', () => {
    expect(
      buildRunwaySummary({ sport: 'golf', seasonStart: null, trainingDays: [], now: NOW })
    ).toMatchObject({ daysPerWeek: 0, sessionCount: 0 })
  })

  it('names the first event of every sport', () => {
    const named = ALL_SPORTS.map(
      (sport) =>
        buildRunwaySummary({
          sport,
          seasonStart: seasonStartForWeeks(12, NOW),
          trainingDays: MWF,
          now: NOW,
        }).countLead
    )
    expect(named.filter((lead) => !/^sessions to first (game|meet)$/.test(lead))).toEqual([])
  })
})

describe('categories and levels', () => {
  it('labels each category and falls back to power', () => {
    expect(CATEGORIES.map((id) => CATEGORY_LABELS[id])).toEqual([
      'ENDURANCE',
      'POWER',
      'ROTATION',
      'STRENGTH',
    ])
    expect([1, 2, 3, 4, 0, 9, undefined, null].map(categoryFor)).toEqual([1, 2, 3, 4, 2, 2, 2, 2])
    expect(identityLine(2, 'Novice')).toBe('POWER · NOVICE')
    expect(identityLine(3, 'Advanced')).toBe('ROTATION · ADVANCED')
  })
})

describe('payoffCueLine', () => {
  it('takes basketball to the rim, with a season or not', () => {
    const lines = (sport: string) =>
      (['build', 'train', 'sharpen', 'ready'] as const).map((cue) => payoffCueLine(sport, cue))
    expect(lines('basketball')).toEqual([
      'Master the base.',
      'Add speed.',
      'Take it to the rim.',
      'Week 1 starts here.',
    ])
    expect(payoffCueLine('basketball', 'sharpen', false)).toBe('Take it to the rim.')
  })

  it('names the move of every sport that has its own, with a season or not', () => {
    const lines = {
      soccer: 'Put it in the upper 90.',
      volleyball: 'Rise above the net.',
      pickleball: 'Drop it in the kitchen.',
      football: 'Go up and get it.',
      weightlifting: 'Lock it overhead.',
      'general-fitness': 'Explode onto the box.',
      'track-sprints-jumps': 'Explode out of the blocks.',
      'track-distance': 'Finish through the line.',
      tennis: 'Hit the winner.',
      baseball: 'Send it over the fence.',
      softball: 'Send it over the fence.',
      badminton: 'Smash it down.',
    }
    for (const endsInTime of [true, false])
      expect(
        Object.fromEntries(
          Object.keys(lines).map((sport) => [sport, payoffCueLine(sport, 'sharpen', endsInTime)])
        )
      ).toEqual(lines)
  })

  it('has a line of its own for exactly the sports with a move of their own', () => {
    for (const slug of ALL_SPORTS) {
      const own = !/^(Take it to your first|Bring it to game)/.test(payoffCueLine(slug, 'sharpen'))
      const chain = payoffChainFor(slug, 1)
      expect({ slug, own }).toEqual({ slug, own: chain !== 'endurance' })
    }
  })

  it('takes every other sport to its first event', () => {
    expect(payoffCueLine('lacrosse', 'sharpen', true)).toBe('Take it to your first game.')
    expect(payoffCueLine('swimming', 'sharpen', true)).toBe('Take it to your first meet.')
  })

  it('names no event the plan doesn’t end before', () => {
    const line = (seasonStart: string | null) => {
      const { endsInTime } = buildRunwaySummary({
        sport: 'lacrosse',
        seasonStart,
        trainingDays: MWF,
        now: NOW,
      })
      return payoffCueLine('lacrosse', 'sharpen', endsInTime)
    }
    expect(line(null)).toBe('Bring it to game speed.')
    // The plan is longer than three weeks, so it outlasts the first game.
    expect(line(seasonStartForWeeks(3, NOW))).toBe('Bring it to game speed.')
    expect(line(seasonStartForWeeks(20, NOW))).toBe('Take it to your first game.')
  })
})

describe('weekChanges', () => {
  const week = (trainingDays: readonly number[]) =>
    buildWeek1Sessions({ categoryId: 2, equipmentPreset: 'gym', trainingDays, now: NOW })
  // From Tuesday: Lower Body A on Wed 23, Upper Body A on Fri 25, Power on Mon 28.
  const before = week(MWF)

  it('says nothing about a week that is the same', () => {
    expect(weekChanges(before, week(MWF))).toEqual({ notes: {}, dropped: [] })
  })

  it('says where a moved workout was', () => {
    const { notes, dropped } = weekChanges(before, week([1, 4, 5]))
    expect(notes).toEqual({ 0: { change: 'was Wed', caption: 'Dec 24, was Wed' } })
    expect(dropped).toEqual([])
  })

  it('marks the workout an extra day adds', () => {
    const { notes } = weekChanges(before, week([1, 3, 5, 6]))
    expect(notes).toEqual({
      2: { change: 'was Mon', caption: 'Dec 26, was Mon' },
      3: { change: 'added to your week', caption: 'Dec 28, added to your week' },
    })
  })

  it('names the workouts that no longer fit, in order', () => {
    expect(weekChanges(before, week([3])).dropped).toEqual(['Upper Body A', 'Power & Conditioning'])
    expect(weekChanges(before, week([3])).notes).toEqual({})
  })
})

describe('buildPhaseSpecs', () => {
  it('splits the weeks and every session over the three phases', () => {
    const specs = buildPhaseSpecs({
      categoryId: 2,
      weeksPerPhase: 4,
      sessionCount: 36,
      equipmentPreset: 'gym',
    })
    expect(specs.map(({ name, weeks, ticks }) => [name, weeks, ticks])).toEqual([
      ['Build', 'Wks 1–4', 12],
      ['Train', 'Wks 5–8', 12],
      ['Sharpen', 'Wks 9–12', 12],
    ])
    const short = buildPhaseSpecs({
      categoryId: 2,
      weeksPerPhase: 1,
      sessionCount: 7,
      equipmentPreset: 'gym',
    })
    expect(short.map(({ weeks }) => weeks)).toEqual(['Wk 1', 'Wk 2', 'Wk 3'])
    expect(short.reduce((sum, { ticks }) => sum + ticks, 0)).toBe(7)
  })

  describe('dates', () => {
    const phases = (weeksPerPhase: number, trainingDays: readonly number[], now = NOW) =>
      buildPhaseSpecs({
        categoryId: 2,
        weeksPerPhase,
        sessionCount: weeksPerPhase * 3 * trainingDays.length,
        equipmentPreset: 'gym',
        trainingDays,
        now,
      })
    const ranges = (...args: Parameters<typeof phases>) => phases(...args).map((p) => p.dateRange)

    // No plan has fewer than two weeks a phase, so a game a week away still gets six.
    it.each([
      ['a week away', 1, ['Dec 23–Jan 5', 'Jan 6–19', 'Jan 20–Feb 1']],
      ['six weeks away', 6, ['Dec 23–Jan 5', 'Jan 6–19', 'Jan 20–Feb 1']],
      ['twelve weeks away', 12, ['Dec 23–Jan 19', 'Jan 20–Feb 16', 'Feb 17–Mar 15']],
      ['not set', null, ['Dec 23–Jan 19', 'Jan 20–Feb 16', 'Feb 17–Mar 15']],
    ] as const)('are the plan’s own with a first game %s', (_when, weeks, expected) => {
      const seasonStart = weeks === null ? null : seasonStartForWeeks(weeks, NOW)
      const { weeksPerPhase } = buildRunwaySummary({
        sport: 'soccer',
        seasonStart,
        trainingDays: MWF,
        now: NOW,
      })
      expect(ranges(weeksPerPhase, MWF)).toEqual(expected)
    })

    it('hold every workout of the saved calendar, and open on its phases’ first weeks', () => {
      const KEYS = ['GPP', 'SPP', 'SSP'] as const
      const text = (date: Date) =>
        date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      const wrong: string[] = []
      for (const weeksPerPhase of [2, 4, 8])
        for (const days of [[2], [1], MWF, [0, 6], EVERY_DAY])
          for (let day = 22; day < 29; day++) {
            const now = new Date(2026, 11, day, 21)
            // `completeIntake` anchors the calendar on the athlete's day.
            const saved = trainingSchedule(
              { currentPhase: 'GPP', createdAt: now.getTime(), weeksPerPhase },
              { preferredTrainingDaysPerWeek: days.length, selectedTrainingDays: days }
            )
            const start = saved.dateOf(saved.slots[0])
            phases(weeksPerPhase, days, now).forEach(({ dateRange, ticks }, i) => {
              const from = new Date(start)
              from.setDate(start.getDate() + i * weeksPerPhase * 7)
              const to = new Date(from)
              to.setDate(from.getDate() + weeksPerPhase * 7 - 1)
              const dates = saved.slots
                .filter(({ phase }) => phase === KEYS[i])
                .map((slot) => saved.dateOf(slot))
              const end = i === 2 ? dates[dates.length - 1] : to
              const at = `${weeksPerPhase} ${days} ${day} ${KEYS[i]}`
              if (text(dates[0]) !== dateRange.split('–')[0]) wrong.push(`${at}: opens`)
              if (dates.some((date) => date < from || date > to)) wrong.push(`${at}: outside`)
              if (!dateRange.endsWith(String(end.getDate()))) wrong.push(`${at}: ends`)
              if (dates.length !== ticks) wrong.push(`${at}: sessions`)
            })
          }
      expect(wrong).toEqual([])
    })

    it('never ends Sharpen on or after the first game when the headline promises in time', () => {
      const parseShownDate = (label: string, now: Date) => {
        const [mon, dayStr] = label.split(' ')
        const month = [
          'Jan',
          'Feb',
          'Mar',
          'Apr',
          'May',
          'Jun',
          'Jul',
          'Aug',
          'Sep',
          'Oct',
          'Nov',
          'Dec',
        ].indexOf(mon)
        const year = month < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear()
        return new Date(year, month, Number(dayStr))
      }
      const sharpenEnd = (dateRange: string, now: Date) => {
        const [fromPart, toPart] = dateRange.split('–')
        if (!toPart) return parseShownDate(fromPart, now)
        if (/^[A-Z]/.test(toPart)) return parseShownDate(toPart, now)
        const start = parseShownDate(fromPart, now)
        return new Date(start.getFullYear(), start.getMonth(), Number(toPart))
      }
      const bad: string[] = []
      const daySets = [[2], [1], [0, 6], MWF, [1, 2, 4, 5, 6], EVERY_DAY]
      const repros: Array<{ now: Date; days: readonly number[]; seasonStart: string }> = [
        { now: new Date(2026, 11, 22, 9), days: MWF, seasonStart: '2027-03-16' },
        { now: new Date(2026, 11, 26, 9), days: MWF, seasonStart: '2027-03-20' },
        { now: new Date(2026, 11, 22, 9), days: [2], seasonStart: '2027-01-27' },
      ]
      for (const days of daySets)
        for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
          const now = new Date(2026, 11, 22 + dayOffset, 9)
          for (let gameOffset = 30; gameOffset < 130; gameOffset += 3) {
            const g = new Date(2026, 11, 22 + gameOffset)
            const seasonStart = `${g.getFullYear()}-${String(g.getMonth() + 1).padStart(2, '0')}-${String(g.getDate()).padStart(2, '0')}`
            repros.push({ now, days, seasonStart })
          }
        }
      for (const { now, days, seasonStart } of repros) {
        const runway = buildRunwaySummary({
          sport: 'soccer',
          seasonStart,
          trainingDays: days,
          now,
        })
        if (!runway.endsInTime) continue
        const sharpen = buildPhaseSpecs({
          categoryId: 1,
          weeksPerPhase: runway.weeksPerPhase,
          sessionCount: runway.sessionCount,
          equipmentPreset: 'gym',
          trainingDays: days,
          now,
        })[2]
        const [y, m, d] = seasonStart.split('-').map(Number)
        const game = new Date(y, m - 1, d)
        const end = sharpenEnd(sharpen.dateRange, now)
        if (end >= game)
          bad.push(`${now.toDateString()} ${days} ${seasonStart}: ${sharpen.dateRange}`)
      }
      expect(bad).toEqual([])
    })

    it('name the month once inside one month', () => {
      expect(ranges(1, MWF, new Date(2027, 5, 1))).toEqual(['Jun 2–8', 'Jun 9–15', 'Jun 16–21'])
    })

    it('keep their day over a clock change', () => {
      // US clocks change on March 14, 2027.
      expect(ranges(1, [1], new Date(2027, 2, 8, 23, 30))).toEqual([
        'Mar 8–14',
        'Mar 15–21',
        'Mar 22',
      ])
    })

    it('fall back to the default week from today', () => {
      const plan = { categoryId: 2, weeksPerPhase: 4, sessionCount: 36 } as const
      expect(buildPhaseSpecs({ ...plan, equipmentPreset: 'gym', now: NOW })[0].dateRange).toBe(
        'Dec 23–Jan 19'
      )
      for (const { dateRange } of buildPhaseSpecs({ ...plan, equipmentPreset: 'gym' }))
        expect(dateRange).toMatch(/^[A-Z][a-z]{2} \d+–([A-Z][a-z]{2} )?\d+$/)
    })
  })
})

describe('the exercises shown', () => {
  const shown = (
    equipmentPreset: EquipmentPreset,
    gear: readonly string[] = [],
    level?: SkillLevel
  ) =>
    CATEGORIES.flatMap((categoryId) =>
      [
        ...buildPhaseSpecs({
          categoryId,
          weeksPerPhase: 4,
          sessionCount: 84,
          equipmentPreset,
          gear,
          skillLevel: level,
        }),
        ...buildWeek1Sessions({
          categoryId,
          trainingDays: EVERY_DAY,
          equipmentPreset,
          gear,
          skillLevel: level,
          now: NOW,
        }),
      ].map(({ slug }) => slug)
    )

  it('all have a live figure', () => {
    const slugs = new Set(PRESETS.flatMap((preset) => shown(preset, HOME_GEAR, 'Advanced')))
    expect([...slugs].filter((slug) => !(slug in FIGURE_CLIP_BY_SLUG))).toEqual([])
    expect(Object.keys(PAYOFF_EXERCISES).filter((slug) => !(slug in FIGURE_CLIP_BY_SLUG))).toEqual(
      []
    )
  })

  it('never need gear the athlete does not have', () => {
    const geared = [
      'front_squat',
      'bench_press',
      'goblet_squat',
      'box_jump',
      'med_ball_rotational_throw',
    ]
    const used = (slugs: string[]) => geared.filter((slug) => slugs.includes(slug))
    expect(used(shown('gym', [], 'Advanced'))).toEqual(geared)
    expect(used(shown('bodyweight', HOME_GEAR))).toEqual([])
    expect(used(shown('home'))).toEqual([])
    expect(used(shown('home', ['kettlebell']))).toEqual(['goblet_squat'])
    expect(used(shown('home', HOME_GEAR))).toEqual(geared.slice(2))
  })

  it('are never advanced ones below Advanced, as in the saved plan (#187)', () => {
    const difficulty = new Map<string, string>(EXERCISES.map((e) => [e.slug, e.difficulty]))
    expect(Object.keys(PAYOFF_EXERCISES).filter((slug) => !difficulty.has(slug))).toEqual([])
    const advanced = (level?: SkillLevel) =>
      PRESETS.flatMap((preset) =>
        [[], ...HOME_GEAR.map((item) => [item]), HOME_GEAR].flatMap((gear) =>
          shown(preset, gear, level).filter((slug) => difficulty.get(slug) === 'advanced')
        )
      )
    expect(advanced('Novice')).toEqual([])
    expect(advanced('Moderate')).toEqual([])
    // Nor when the level isn't known yet.
    expect(advanced()).toEqual([])
    expect(new Set(advanced('Advanced'))).toEqual(new Set(['front_squat']))
  })

  it('leave barbell lifts out for a Novice', () => {
    const slugs = shown('gym', [], 'Novice')
    expect(slugs).not.toContain('front_squat')
    expect(slugs).not.toContain('bench_press')
    expect(slugs).toContain('goblet_squat')
  })
})

describe('buildWeek1Sessions', () => {
  const base = { categoryId: 2 as CategoryId, equipmentPreset: 'gym' as const, now: NOW }

  it('starts on the first training day from today and runs in date order', () => {
    const sessions = buildWeek1Sessions({ ...base, trainingDays: MWF })
    expect(sessions.map((s) => [s.slotIndex, s.day, s.name, s.dateLabel])).toEqual([
      [0, 3, 'Lower Body A', 'Wed, Dec 23'],
      [1, 5, 'Upper Body A', 'Fri, Dec 25'],
      [2, 1, 'Power & Conditioning', 'Mon, Dec 28'],
    ])
    expect(sessions.map(({ whenWord, isSoon }) => [whenWord, isSoon])).toEqual([
      ['Tomorrow', true],
      ['Fri, Dec 25', false],
      ['Mon, Dec 28', false],
    ])
    const all = buildWeek1Sessions({ ...base, trainingDays: EVERY_DAY })
    expect(all).toHaveLength(7)
    expect(all[0].whenWord).toBe('Today')
    const times = all.map(({ date }) => date.getTime())
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  it('uses the real workouts, and fills any gap with its own', () => {
    const sessions = buildWeek1Sessions({
      ...base,
      trainingDays: MWF,
      templates: [
        { day: 3, name: 'Power - Foundation', estimatedDurationMinutes: 31 },
        { day: 1, name: 'Lower Body A - Foundation', estimatedDurationMinutes: 24.6 },
      ],
    })
    expect(sessions.map(({ name, minutes }) => [name, minutes])).toEqual([
      ['Lower Body A', 25],
      ['Upper Body A', 40],
      ['Power', 31],
    ])
  })

  it('stands on its own with no workouts, or rows that are not workouts', () => {
    const bare = buildWeek1Sessions({ ...base, trainingDays: EVERY_DAY })
    expect(bare.map(({ name }) => name)).toEqual([
      'Lower Body A',
      'Upper Body A',
      'Power & Conditioning',
      'Lower Body B',
      'Upper Body B',
      'Full Body Athletic',
      'Active Recovery',
    ])
    expect(bare.filter(({ minutes }) => minutes < 38 || minutes > 45)).toEqual([])
    expect(buildWeek1Sessions({ ...base, trainingDays: EVERY_DAY, templates: [] })).toEqual(bare)
    const junk = [{ _id: 'soccer', name: 'Soccer' }] as never
    expect(buildWeek1Sessions({ ...base, trainingDays: EVERY_DAY, templates: junk })).toEqual(bare)
  })
})

describe('buildWeekdaySchedule', () => {
  const base = { categoryId: 2 as CategoryId, equipmentPreset: 'gym' as const, now: NOW }

  it('lists Monday to Sunday with the same workouts as the week', () => {
    const rows = buildWeekdaySchedule({ ...base, trainingDays: MWF })
    expect(rows.map(({ short, session }) => [short, session?.name ?? 'Rest'])).toEqual([
      ['Mon', 'Power & Conditioning'],
      ['Tue', 'Rest'],
      ['Wed', 'Lower Body A'],
      ['Thu', 'Rest'],
      ['Fri', 'Upper Body A'],
      ['Sat', 'Rest'],
      ['Sun', 'Rest'],
    ])
  })

  it('is all rest with no days', () => {
    const rows = buildWeekdaySchedule({ ...base, trainingDays: [] })
    expect(rows).toHaveLength(7)
    expect(rows.filter(({ session }) => session)).toEqual([])
  })
})
