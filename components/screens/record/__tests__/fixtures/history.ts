import { monthOf } from '../../../../../lib/monthCalendar'
import { dateToDayNumber } from '../../../../../lib/weeksOnPlan'
import type { HistoryScreenProps, HistorySession } from '../../HistoryScreen'

const session = (
  id: string,
  date: string,
  dateLabel: string,
  rest: Partial<HistorySession> = {}
): HistorySession => ({
  id,
  name: 'Lower Body Foundation',
  day: dateToDayNumber(date),
  dateLabel,
  minutes: 45,
  phase: 'Build',
  status: 'done',
  ...rest,
})

/** Wednesday, November 25, 2026. */
export const TODAY_NUMBER = dateToDayNumber('2026-11-25')

/** One finished and one not, this week. */
export const HISTORY_SESSIONS: readonly HistorySession[] = [
  session('done', '2026-11-25', 'Wed, Nov 25'),
  session('quit', '2026-11-23', 'Mon, Nov 23', {
    name: 'Power & Conditioning',
    minutes: null,
    status: 'not-finished',
  }),
]

type HistoryData = Omit<HistoryScreenProps, 'sport' | 'scheme'>

/** Everything History needs but the sport and the ground. */
export function historyData(overrides: Partial<HistoryData> = {}): HistoryData {
  const month = monthOf(TODAY_NUMBER)
  return {
    heading: '1 of 3 this week',
    streak: '3 weeks on plan',
    total: '43 workouts, 2.5 a week over the last 4 full weeks',
    today: TODAY_NUMBER,
    firstDay: dateToDayNumber('2026-09-08'),
    month,
    onChangeMonth: () => {},
    choosing: false,
    onChoosing: () => {},
    selectedDay: null,
    onSelectDay: () => {},
    onReturn: () => {},
    sessionsOf: (shown) => (shown === month ? HISTORY_SESSIONS : []),
    isLoaded: () => true,
    doneIn: (shown) => (shown === month ? 1 : 14),
    list: { title: 'This week', sessions: HISTORY_SESSIONS, empty: '', dated: true },
    onOpenSession: () => {},
    ...overrides,
  }
}
