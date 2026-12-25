import { clamp } from '../boardInk'
import type { Streak } from '../streak'

/** What the picture shows of a streak. */
export interface StreakLook {
  fire: 'none' | 'burning' | 'low' | 'out' | 'held'
  /** How big the fire is: 0 at one week, 1 at thirty. It grows fast, then slowly. */
  size: number
  /** Chalk lines in place of the fire, one for each day trained toward the first week. */
  marks: number
}

const FULL_WEEKS = 30

export function streakLook({ weeks, fire, thisWeek }: Streak): StreakLook {
  const size = clamp(Math.log(Math.max(1, weeks)) / Math.log(FULL_WEEKS))
  // Out, a day trained is on its way to a new first week, so the marks take over from the ash
  if (fire === 'unlit' || (fire === 'out' && thisWeek.trained > 0)) {
    return { fire: 'none', size: 0, marks: thisWeek.trained }
  }
  // A campfire is the same size for everyone
  return { fire, size: fire === 'held' ? 0 : size, marks: 0 }
}

/** Nothing kept and nothing trained this week: there is no picture to show, and no words. */
export function streakIsEmpty({ fire, thisWeek }: Streak): boolean {
  return fire === 'unlit' && thisWeek.trained === 0
}

const COUNT_WORDS = ['', 'One', 'Two', 'Three', 'Four']

/** "One more keeps it", "Two more keep it": the days still needed this week. */
function moreDays({ trained, toKeep }: Streak['thisWeek']): string {
  const left = Math.max(1, toKeep - trained)
  return `${COUNT_WORDS[left]} more keep${left === 1 ? 's' : ''} it`
}

const ON_HOLD = 'On hold'

/** The words beside the picture. Before the first week there are none: the marks say it. */
export function streakWords({ weeks, fire, thisWeek }: Streak): {
  count?: string
  /** The fire is about to go out. */
  risk?: string
  /** Quiet words about the number. */
  side?: string
} {
  if (fire === 'held' && weeks === 0) return { count: ON_HOLD }
  if (fire === 'out' && thisWeek.trained === 0) return { count: 'Light it again' }
  if (weeks === 0) return {}
  const count = `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`
  if (fire === 'held') return { count, side: ON_HOLD }
  if (fire !== 'low') return { count }
  // Right after training, "Train or it goes out" would be wrong
  return {
    count,
    risk: thisWeek.trained > 0 ? moreDays(thisWeek) : 'Train or it goes out',
  }
}

/** The whole picture in one line, for a screen reader. */
export function streakLabel(streak: Streak): string {
  const { count, risk, side } = streakWords(streak)
  if (!count) {
    const { trained } = streak.thisWeek
    return `Streak: ${trained} ${trained === 1 ? 'day' : 'days'} trained this week`
  }
  if (streak.weeks === 0) return count
  return [`Streak: ${count}`, risk ?? side].filter(Boolean).join('. ')
}
