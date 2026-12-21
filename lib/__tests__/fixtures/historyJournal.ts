import { historyJournalFrom, type HistoryJournal } from '../../historyJournal'
import type { CalendarWorkoutInput } from '../../trainingScreens'

const sampleWorkout = (name: string, minutes: number): CalendarWorkoutInput => ({
  templateId: name,
  name,
  phase: 'GPP',
  week: 1,
  day: 1,
  exerciseCount: 5,
  estimatedDurationMinutes: minutes,
  isCompleted: false,
})

/**
 * A fixed week for component tests and previews: Mon, Wed, Fri of Jan 4–10,
 * 2027, seen on the Monday. Live screens build theirs from the calendar.
 */
export const SAMPLE_HISTORY_JOURNAL: HistoryJournal = historyJournalFrom({
  now: new Date(2027, 0, 4, 9),
  calendar: {
    '2027-01-04': { workouts: [sampleWorkout('Lower Body Foundation', 32)] },
    '2027-01-06': { workouts: [sampleWorkout('Upper Push/Pull', 35)] },
    '2027-01-08': { workouts: [sampleWorkout('Power & Conditioning', 30)] },
  },
})
