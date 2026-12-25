import { SETS_NOT_KEPT, setsNotKeptTitle } from './saveMessages'
import { tellAthlete } from './tellAthlete'

/** What was already said: a set can be sent twice, by its workout and again from Today. */
const told = new Set<string>()

/** Say which logged sets a workout couldn't take. Once for each set, and nothing when all fit. */
export function tellNotKept(sessionId: string, notKept: readonly string[] | undefined): void {
  const news = (notKept ?? []).filter((set) => !told.has(`${sessionId}:${set}`))
  if (news.length === 0) return
  news.forEach((set) => told.add(`${sessionId}:${set}`))
  tellAthlete(setsNotKeptTitle(news.length), SETS_NOT_KEPT)
}
