import { programShape } from '../../convex/programShape'
import { trainingSchedule } from '../../convex/trainingDays'
import { toIsoDate, yearsForChoice, type YearsChoice } from '../firstRun'
import {
  buildPhaseSpecs,
  buildRunwaySummary,
  buildWeek1Sessions,
  buildWeekdaySchedule,
  openingWeek,
  payoffCueLine,
  weekChanges,
} from '../firstRunPayoff'
import { payoffChainFor } from '../exerciseFigure/chalk/payoffSequence'
import { ALL_SPORTS } from '../sportTokens'

// A Tuesday.
const NOW = new Date(2026, 11, 22, 9)
const MWF = [1, 3, 5]
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
const DAY_SETS = [[2], [1], MWF, [0, 6], EVERY_DAY]

describe('buildRunwaySummary', () => {
  const plan = { trainingDays: MWF, now: NOW }

  it('is the program saved without a date, for every year and day choice', () => {
    const levels = new Set<string>()
    for (const years of ['new', '1-2', '3+'] as YearsChoice[])
      for (const trainingDays of [[2], MWF, EVERY_DAY]) {
        const shown = buildRunwaySummary({ ...plan, seasonStart: null, trainingDays, years })
        expect(shown).toMatchObject(
          programShape({
            yearsOfExperience: yearsForChoice(years),
            trainingDaysPerWeek: trainingDays.length,
          })
        )
        expect(shown.weekPlan).toBeUndefined()
        levels.add(shown.skillLevel)
      }
    expect([...levels]).toEqual(['Novice', 'Moderate', 'Advanced'])
  })

  it.each([
    ['2027-03-16', '12 weeks to March\u00a016'],
    // The first of two rounds
    ['2027-07-20', '30 weeks to July\u00a020'],
    ['2027-01-12', '3 weeks to January\u00a012'],
    ['2027-01-01', '10 days to January\u00a01'],
    [null, '12-week plan'],
  ])('training for %s is "%s"', (seasonStart, headline) => {
    expect(buildRunwaySummary({ ...plan, seasonStart }).headline).toBe(headline)
  })

  it('never counts a workout on the date or the day before it', () => {
    const wrong: string[] = []
    for (let out = 1; out <= 168; out += 1)
      for (const trainingDays of DAY_SETS) {
        const seasonStart = toIsoDate(new Date(2026, 11, 22 + out))
        const { sessionCount } = buildRunwaySummary({ ...plan, seasonStart, trainingDays })
        let fits = 0
        for (let i = 0; i < out - 1; i++)
          if (trainingDays.includes(new Date(2026, 11, 22 + i).getDay())) fits++
        if (sessionCount !== fits) wrong.push(`${out} ${trainingDays}: ${sessionCount} of ${fits}`)
      }
    expect(wrong).toEqual([])
  })

  it('shows the phases that fit, and which athlete keeps which', () => {
    const phases = (seasonStart: string, answers = {}) =>
      buildPhaseSpecs({
        ...buildRunwaySummary({ ...plan, seasonStart, ageGroup: '18-35', ...answers }),
        trainingDays: MWF,
        now: NOW,
      }).map(({ name, weeks, dateRange }) => `${name} ${weeks} ${dateRange}`)
    const experienced = { strengthTrainingExperience: '3+' }
    // 77 days: the last workout is on Friday, before the free Monday
    expect(phases('2027-03-09')).toEqual([
      'Build Wks 1–3 Dec 23–Jan 12',
      'Train Wks 4–7 Jan 13–Feb 9',
      'Sharpen Wks 8–11 Feb 10–Mar 5',
    ])
    expect(phases('2027-02-16').map((phase) => phase.split(' ')[0])).toEqual(['Build', 'Train'])
    expect(phases('2027-02-16', experienced).map((phase) => phase.split(' ')[0])).toEqual([
      'Train',
      'Sharpen',
    ])
    expect(phases('2027-01-01', experienced)).toEqual(['Sharpen Wks 1–2 Dec 23–30'])
    // No room for a workout, so no dates to give
    expect(phases('2026-12-23')).toEqual(['Build Wk 1 '])
  })

  it('says a plan is only light workouts for a date under two weeks away', () => {
    const light = (out: number) =>
      buildRunwaySummary({ ...plan, seasonStart: toIsoDate(new Date(2026, 11, 22 + out)) })
        .isLightOnly
    expect([1, 10, 13, 14, 84].map(light)).toEqual([true, true, true, false, false])
    expect(buildRunwaySummary({ ...plan, seasonStart: null }).isLightOnly).toBe(false)
  })

  it('asks for the first workouts of the phase and week the plan opens on', () => {
    const opening = (seasonStart: string | null, strengthTrainingExperience?: YearsChoice) =>
      openingWeek({ seasonStart, ageGroup: '18-35', strengthTrainingExperience }, NOW)
    expect(opening(null, '3+')).toEqual({ phase: 'GPP', week: 1 })
    expect(opening('2027-03-16', '3+')).toEqual({ phase: 'GPP', week: 1 })
    expect(opening('2027-02-16', '3+')).toEqual({ phase: 'SPP', week: 1 })
    expect(opening('2027-01-01', '3+')).toEqual({ phase: 'SSP', week: 4 })
    expect(opening('2027-01-01')).toEqual({ phase: 'GPP', week: 4 })
  })
})

it('names the move of every sport that has its own, with a season or not', () => {
  const lines = {
    soccer: 'Put it in the upper 90.',
    volleyball: 'Rise above the net.',
    pickleball: 'Drop it in the kitchen.',
    football: 'Haul in the touchdown.',
    weightlifting: 'Lock it overhead.',
    'general-fitness': 'Carry it all in one trip.',
    'track-sprints-jumps': 'Explode out of the blocks.',
    tennis: 'Hit the winner.',
    baseball: 'Send it over the fence.',
    softball: 'Send it over the fence.',
    badminton: 'Smash it down.',
    'ultimate-frisbee': 'Lay out and grab it.',
    rugby: 'Dive and ground it.',
    swimming: 'Push long off the block.',
    cheerleading: 'Jump and hit your toe touch.',
    gymnastics: 'Swing, jump and tuck.',
    wrestling: 'Shoot, then drive up.',
    'martial-arts': 'Break the board.',
    running: 'Kick past the last flag.',
    golf: 'Split the fairway.',
    cricket: 'Drive it through the covers.',
    'field-hockey': 'Rattle the backboard.',
    'ice-hockey': 'Rip the slap shot.',
    lacrosse: 'Fire it top corner.',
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
    const own = !/^(Take it to your big day|Bring it to game)/.test(payoffCueLine(slug, 'sharpen'))
    const chain = payoffChainFor(slug, 1)
    expect({ slug, own }).toEqual({ slug, own: chain !== 'endurance' })
  }
})

it('names the big day under Sharpen only when the plan ends before it', () => {
  expect(payoffCueLine('basketball', 'sharpen', false)).toBe('Take it to the rim.')
  expect(payoffCueLine('new-sport', 'sharpen', true)).toBe('Take it to your big day.')
  expect(payoffCueLine('new-sport', 'sharpen', false)).toBe('Bring it to game speed.')
})

describe('buildPhaseSpecs', () => {
  const phases = (weeksPerPhase: number, trainingDays: readonly number[], now = NOW) =>
    buildPhaseSpecs({
      weeksPerPhase,
      sessionCount: weeksPerPhase * 3 * trainingDays.length,
      trainingDays,
      now,
    })

  it('names the weeks and dates, a month once, over a clock change', () => {
    expect(phases(4, MWF)).toEqual([
      { name: 'Build', weeks: 'Wks 1–4', dateRange: 'Dec 23–Jan 19' },
      { name: 'Train', weeks: 'Wks 5–8', dateRange: 'Jan 20–Feb 16' },
      { name: 'Sharpen', weeks: 'Wks 9–12', dateRange: 'Feb 17–Mar 15' },
    ])
    // US clocks change on March 14, 2027.
    expect(phases(1, [1], new Date(2027, 2, 8, 23, 30))).toEqual([
      { name: 'Build', weeks: 'Wk 1', dateRange: 'Mar 8–14' },
      { name: 'Train', weeks: 'Wk 2', dateRange: 'Mar 15–21' },
      { name: 'Sharpen', weeks: 'Wk 3', dateRange: 'Mar 22' },
    ])
  })

  it('gives each phase its own weeks, and leaves out one the plan has none for', () => {
    const specs = (weekPlan: { GPP: number[]; SPP: number[]; SSP: number[] }, weeks: number) =>
      buildPhaseSpecs({ weekPlan, sessionCount: weeks * 3, trainingDays: MWF, now: NOW }).map(
        ({ name, weeks, dateRange }) => `${name} ${weeks} ${dateRange}`
      )
    expect(specs({ GPP: [1, 2, 4], SPP: [1, 2, 3, 4], SSP: [1, 2, 3, 4] }, 11)).toEqual([
      'Build Wks 1–3 Dec 23–Jan 12',
      'Train Wks 4–7 Jan 13–Feb 9',
      'Sharpen Wks 8–11 Feb 10–Mar 8',
    ])
    expect(specs({ GPP: [], SPP: [1, 4], SSP: [4] }, 3)).toEqual([
      'Train Wks 1–2 Dec 23–Jan 5',
      'Sharpen Wk 3 Jan 6–11',
    ])
  })

  it('opens and ends on the saved calendar’s own days', () => {
    const KEYS = ['GPP', 'SPP', 'SSP'] as const
    const text = (date: Date) =>
      date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const wrong: string[] = []
    for (const weeksPerPhase of [2, 4, 8])
      for (const days of DAY_SETS)
        for (let day = 22; day < 29; day++) {
          const now = new Date(2026, 11, day, 21)
          // `completeIntake` anchors the calendar on the athlete's day.
          const saved = trainingSchedule(
            { currentPhase: 'GPP', createdAt: now.getTime(), weeksPerPhase },
            { preferredTrainingDaysPerWeek: days.length, selectedTrainingDays: days }
          )
          phases(weeksPerPhase, days, now).forEach(({ dateRange }, i) => {
            const dates = saved.slots
              .filter(({ phase }) => phase === KEYS[i])
              .map((slot) => saved.dateOf(slot))
            const last = new Date(dates[0])
            last.setDate(last.getDate() + weeksPerPhase * 7 - 1)
            const end = i === 2 ? dates[dates.length - 1] : last
            if (text(dates[0]) !== dateRange.split('–')[0]) wrong.push(`${days} ${day} opens`)
            if (dates.some((date) => date > last)) wrong.push(`${days} ${day} outside`)
            if (!dateRange.endsWith(String(end.getDate()))) wrong.push(`${days} ${day} ends`)
          })
        }
    expect(wrong).toEqual([])
  })
})

describe('the first week', () => {
  it('starts on the first training day from today and runs in date order', () => {
    const sessions = buildWeek1Sessions({ trainingDays: MWF, now: NOW })
    expect(sessions.map((s) => [s.slotIndex, s.day, s.name, s.dateLabel, s.whenWord])).toEqual([
      [0, 3, 'Lower Body A', 'Wed, Dec 23', 'Tomorrow'],
      [1, 5, 'Upper Body A', 'Fri, Dec 25', 'Fri, Dec 25'],
      [2, 1, 'Power & Conditioning', 'Mon, Dec 28', 'Mon, Dec 28'],
    ])
    expect(buildWeek1Sessions({ trainingDays: EVERY_DAY, now: NOW })[0].whenWord).toBe('Today')
    // The date is on Saturday, so there are only two
    expect(buildWeek1Sessions({ trainingDays: MWF, now: NOW, sessionCount: 2 })).toHaveLength(2)
  })

  it('uses the real workouts, and fills any gap with its own', () => {
    const templates = [
      { day: 3, name: 'Power - Foundation' },
      { day: 1, name: 'Lower Body A - Foundation' },
      // A row that is not a workout.
      { _id: 'soccer', name: 'Soccer' } as never,
    ]
    const sessions = buildWeek1Sessions({ trainingDays: MWF, templates, now: NOW })
    expect(sessions.map(({ name }) => name)).toEqual(['Lower Body A', 'Upper Body A', 'Power'])
  })

  it('lists Monday to Sunday, all rest with no days', () => {
    const names = (trainingDays: number[]) =>
      buildWeekdaySchedule({ trainingDays, now: NOW }).map(({ session }) => session?.name ?? null)
    expect(names(MWF)).toEqual([
      'Power & Conditioning',
      null,
      'Lower Body A',
      null,
      'Upper Body A',
      null,
      null,
    ])
    expect(names([])).toEqual(Array(7).fill(null))
  })

  it('says what a change of days moved, added and dropped', () => {
    const week = (trainingDays: number[]) => buildWeek1Sessions({ trainingDays, now: NOW })
    const changes = (trainingDays: number[]) => weekChanges(week(MWF), week(trainingDays))
    expect(changes(MWF)).toEqual({ notes: {}, dropped: [] })
    expect(changes([1, 3, 5, 6]).notes).toEqual({
      2: { change: 'was Mon', caption: 'Dec 26, was Mon' },
      3: { change: 'added to your week', caption: 'Dec 28, added to your week' },
    })
    expect(changes([3])).toEqual({
      notes: {},
      dropped: ['Upper Body A', 'Power & Conditioning'],
    })
  })
})
