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
  if (fire === 'unlit') return { fire: 'none', size: 0, marks: thisWeek.trained }
  // On hold it burns on: nothing was lost. The campfire comes with the hold itself.
  return { fire: fire === 'held' ? 'burning' : fire, size, marks: 0 }
}

const COUNT_WORDS = ['', 'One', 'Two', 'Three', 'Four']

/** The words beside the picture: the number once there is one, or what lights the fire. */
export function streakWords({ weeks, fire, thisWeek }: Streak): { count: string; risk?: string } {
  if (fire === 'out') return { count: 'Light it again' }
  if (weeks === 0) {
    const left = Math.max(1, thisWeek.toKeep - thisWeek.trained)
    return { count: left === 1 ? 'One more lights it' : `${COUNT_WORDS[left]} more light it` }
  }
  const count = `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`
  return fire === 'low' ? { count, risk: 'Train or it goes out' } : { count }
}

/** The whole picture in one line, for a screen reader. */
export function streakLabel(streak: Streak): string {
  const { count, risk } = streakWords(streak)
  if (streak.weeks === 0) return count
  return `Streak: ${count}${risk ? `. ${risk}` : ''}`
}
