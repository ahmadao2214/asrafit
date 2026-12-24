import { clamp } from '../boardInk'
import type { Streak } from '../streak'

/** What the picture shows of a streak. */
export interface StreakLook {
  fire: 'none' | 'burning' | 'low' | 'out'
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
  // On hold it burns on: nothing was lost. The campfire comes with the hold itself.
  return { fire: fire === 'held' ? 'burning' : fire, size, marks: 0 }
}

const COUNT_WORDS = ['', 'One', 'Two', 'Three', 'Four']

/** "One more lights it", "Two more light it": the days still needed this week. */
function moreDays({ trained, toKeep }: Streak['thisWeek'], verb: 'light' | 'keep'): string {
  const left = Math.max(1, toKeep - trained)
  return `${COUNT_WORDS[left]} more ${verb}${left === 1 ? 's' : ''} it`
}

/** The words beside the picture: the number once there is one, or what lights the fire. */
export function streakWords({ weeks, fire, thisWeek }: Streak): { count: string; risk?: string } {
  if (fire === 'out' && thisWeek.trained === 0) return { count: 'Light it again' }
  if (weeks === 0) return { count: moreDays(thisWeek, 'light') }
  const count = `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`
  if (fire !== 'low') return { count }
  // Right after training, "Train or it goes out" would be wrong
  return {
    count,
    risk: thisWeek.trained > 0 ? moreDays(thisWeek, 'keep') : 'Train or it goes out',
  }
}

/** The whole picture in one line, for a screen reader. */
export function streakLabel(streak: Streak): string {
  const { count, risk } = streakWords(streak)
  if (streak.weeks === 0) return count
  return `Streak: ${count}${risk ? `. ${risk}` : ''}`
}
