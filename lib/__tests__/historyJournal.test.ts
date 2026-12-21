import { historyJournalFrom, journalRangeLabel, mondayOf } from '../historyJournal'
import { SAMPLE_HISTORY_JOURNAL } from './fixtures/historyJournal'
import type { CalendarWorkoutInput } from '../trainingScreens'

const workout = (
  name: string,
  extra: Partial<CalendarWorkoutInput> = {}
): CalendarWorkoutInput => ({
  templateId: name,
  name,
  phase: 'GPP',
  week: 1,
  day: 1,
  exerciseCount: 4,
  estimatedDurationMinutes: 35,
  isCompleted: false,
  ...extra,
})

// Wednesday, Dec 23, 2026, morning
const WED = new Date(2026, 11, 23, 9)

describe('mondayOf', () => {
  it('starts the week on Monday, Sunday included in the week before', () => {
    expect(mondayOf(WED).getDate()).toBe(21)
    expect(mondayOf(new Date(2026, 11, 27)).getDate()).toBe(21)
    expect(mondayOf(new Date(2026, 11, 21)).getDate()).toBe(21)
  })
})

describe('journalRangeLabel', () => {
  it('names the week, across a month end too', () => {
    expect(journalRangeLabel(new Date(2026, 11, 21))).toBe('Dec 21–27')
    expect(journalRangeLabel(new Date(2026, 11, 28))).toBe('Dec 28 – Jan 3')
  })
})

describe('historyJournalFrom', () => {
  it('lays the plan out Monday to Sunday, rest days and planned days apart', () => {
    const journal = historyJournalFrom({
      now: WED,
      calendar: {
        '2026-12-21': { workouts: [workout('Lower Body Foundation')] },
        '2026-12-23': { workouts: [workout('Upper Push/Pull')] },
        '2026-12-25': { workouts: [workout('Power & Conditioning')] },
      },
    })
    expect(journal.rangeLabel).toBe('This week · Dec 21–27')
    expect(journal.days.map((d) => `${d.weekday} ${d.date} ${d.status}`)).toEqual([
      'Mon 21 planned',
      'Tue 22 rest',
      'Wed 23 planned',
      'Thu 24 rest',
      'Fri 25 planned',
      'Sat 26 rest',
      'Sun 27 rest',
    ])
    expect(journal.days.filter((d) => d.isToday).map((d) => d.key)).toEqual(['2026-12-23'])
  })

  it('follows a manual move: a workout shows on the day the calendar has it', () => {
    // Program moved Wednesday's workout to Thursday; the calendar already says so
    const journal = historyJournalFrom({
      now: WED,
      calendar: { '2026-12-24': { workouts: [workout('Upper Push/Pull')] } },
    })
    expect(journal.days[2].status).toBe('rest')
    expect(journal.days[3]).toMatchObject({
      status: 'planned',
      names: ['Upper Push/Pull'],
    })
  })

  it("focuses today's workout, with its own length and count", () => {
    const journal = historyJournalFrom({
      now: WED,
      calendar: { '2026-12-23': { workouts: [workout('Upper Push/Pull')] } },
    })
    expect(journal.focus).toEqual({
      kind: 'workout',
      eyebrow: 'Today · Wednesday, Dec 23',
      title: 'Upper Push/Pull',
      body: '35 min · 4 exercises',
    })
    expect(journal.action).toEqual({
      label: 'View workout',
      target: 'workout',
      templateId: 'Upper Push/Pull',
    })
  })

  it('says a locked workout is locked rather than offering it', () => {
    const journal = historyJournalFrom({
      now: WED,
      calendar: {
        '2026-12-23': {
          workouts: [workout('Sharpen Day', { isLocked: true })],
        },
      },
    })
    expect(journal.focus.body).toBe('Sharpen Day is locked until its phase opens.')
    expect(journal.action.target).toBe('program')
  })

  it('prioritizes an active session when more than one workout falls on today', () => {
    const journal = historyJournalFrom({
      now: WED,
      calendar: {
        '2026-12-23': {
          workouts: [
            workout('Locked', { isLocked: true }),
            workout('Other'),
            workout('In progress', { isInProgress: true, isOpenSlot: true }),
          ],
        },
      },
    })
    expect(journal.focus.title).toBe('In progress')
    expect(journal.action).toMatchObject({ target: 'workout', templateId: 'In progress' })
  })

  it('on a rest day names the next workout, by weekday this week and by date after it', () => {
    const thisWeek = historyJournalFrom({
      now: WED,
      calendar: {
        '2026-12-25': { workouts: [workout('Power & Conditioning')] },
      },
    })
    expect(thisWeek.focus).toEqual({
      kind: 'rest',
      eyebrow: 'Recovery day · Wednesday, Dec 23',
      title: 'Take today to recover',
      body: 'Your next workout is Power & Conditioning on Friday.',
    })
    expect(thisWeek.action).toEqual({
      label: 'View program',
      target: 'program',
    })

    const nextWeek = historyJournalFrom({
      now: WED,
      calendar: {
        '2026-12-29': { workouts: [workout('Lower Body Foundation')] },
      },
    })
    expect(nextWeek.focus.body).toBe('Your next workout is Lower Body Foundation on Tue, Dec 29.')
  })

  it('says so when nothing more is on the calendar', () => {
    const journal = historyJournalFrom({ now: WED, calendar: {} })
    expect(journal.focus.body).toBe('No more workouts are on your calendar yet.')
  })

  it('keeps saved and started days distinct from planned ones', () => {
    const journal = historyJournalFrom({
      now: WED,
      calendar: {
        '2026-12-21': {
          workouts: [workout('Lower Body Foundation', { isCompleted: true })],
        },
        '2026-12-22': {
          workouts: [workout('Mobility', { isInProgress: true, isOpenSlot: true })],
        },
        '2026-12-23': { workouts: [workout('Upper Push/Pull', { isInProgress: true })] },
      },
    })
    expect(journal.days.slice(0, 3).map((d) => d.status)).toEqual(['saved', 'started', 'planned'])
    expect(journal.days[0].spoken).toBe('Monday, Dec 21. Saved: Lower Body Foundation.')
    expect(journal.days[2].spoken).toBe('Wednesday, Dec 23, today. Planned: Upper Push/Pull.')
    expect(journal.days[3].spoken).toBe('Thursday, Dec 24. Rest day.')
  })

  it("does not call today a recovery day once today's workout is saved", () => {
    const journal = historyJournalFrom({
      now: WED,
      calendar: {
        '2026-12-23': {
          workouts: [workout('Upper Push/Pull', { isCompleted: true })],
        },
      },
    })
    expect(journal.focus.title).toBe('Today’s workout is saved')
    expect(journal.focus.eyebrow).toBe('Today · Wednesday, Dec 23')
  })

  it('shows no week and no sample data when there is no plan', () => {
    const journal = historyJournalFrom({ now: WED, calendar: null })
    expect(journal.days).toEqual([])
    expect(journal.focus.kind).toBe('no-plan')
    expect(journal.action.target).toBe('today')
  })

  it('has a fixed sample week for component tests', () => {
    expect(SAMPLE_HISTORY_JOURNAL.rangeLabel).toBe('This week · Jan 4–10')
    expect(SAMPLE_HISTORY_JOURNAL.focus.title).toBe('Lower Body Foundation')
  })
})
