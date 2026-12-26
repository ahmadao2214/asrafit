import {
  CHANGES_TOO_LATE,
  changesNotSavedTitle,
  SETS_NOT_KEPT,
  setsNotKeptTitle,
  SOME_TOO_LATE,
} from './saveMessages'
import { tellAthlete } from './tellAthlete'

/** What was already said: a set can be sent twice, by its workout and again from Today. */
const told = new Set<string>()

/**
 * Say which changes to logged sets a workout couldn't take, and why. Once for
 * each set, in one message, and nothing when all fit.
 */
export function tellNotKept(
  sessionId: string,
  answer: { notKept?: readonly string[]; tooLate?: readonly string[] } | null | undefined
): void {
  const news = (answer?.notKept ?? []).filter((set) => !told.has(`${sessionId}:${set}`))
  if (news.length === 0) return
  news.forEach((set) => told.add(`${sessionId}:${set}`))
  const late = news.filter((set) => answer?.tooLate?.includes(set)).length
  if (late === 0) return tellAthlete(setsNotKeptTitle(news.length), SETS_NOT_KEPT)
  const why = late === news.length ? CHANGES_TOO_LATE : SOME_TOO_LATE
  tellAthlete(changesNotSavedTitle(news.length), why)
}

export function __resetToldForTests(): void {
  told.clear()
}
