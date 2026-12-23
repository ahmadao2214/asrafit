import { useRef } from 'react'
import { useSegments } from 'expo-router'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import { useAuth } from './useAuth'
import { firstRunEntry, hasUsableProgram } from '../lib/firstRunRoutes'

type Verdict = ReturnType<typeof firstRunEntry>

/**
 * The root route and browser history must agree on whether a plan needs repair.
 * `ask` false leaves the program unread: a hidden route that reads it would
 * throw when it can't be read, and take the whole app down with it (#396).
 */
export function useFirstRunAccount(ask = true) {
  const { isLoading, isAuthenticated, user } = useAuth()
  const intakeCompleted = !!user?.intakeCompletedAt
  const programState = useQuery(
    api.userPrograms.getCurrentProgramState,
    ask && intakeCompleted ? {} : 'skip'
  )
  const usable = hasUsableProgram(intakeCompleted, programState)
  return {
    isLoading: isLoading || usable === 'loading',
    isAuthenticated,
    hasProgram: usable === true,
  }
}

/**
 * While waiting, keep the stack unmounted so focus cannot change the draft.
 * Leave when the First Run screen just entered should hand over to the
 * athlete tabs: the athlete arrived already signed in with a program, as
 * browser Back/Forward does after sign-in or from a workout. The verdict is
 * taken once per entry (see `firstRunEntry`), so an account that gets its
 * program while a First Run screen is up keeps the screen until the save
 * navigates away. The draft is never touched.
 *
 * An account marked done whose program lost its intake (Program says "No
 * program yet") stays, so the First Run can rebuild the plan.
 *
 * Keyed by route segments, not the pathname: the First Run's opening and
 * Today are both `/` on web.
 */
export function useFirstRunEntryGuard(): Verdict {
  const segments = useSegments() as string[]
  const inFirstRun = segments[0] === '(first-run)'
  const account = useFirstRunAccount(inFirstRun)
  const entry = useRef<{ key: string; verdict: Verdict } | null>(null)

  if (!inFirstRun) {
    // Elsewhere (this layout can stay mounted under the tabs): forget the
    // verdict so coming back through history decides again.
    entry.current = null
    return 'stay'
  }
  const key = segments.join('/')
  if (entry.current?.key !== key) entry.current = { key, verdict: 'wait' }
  if (entry.current.verdict === 'wait') {
    entry.current.verdict = firstRunEntry(account)
  }
  return entry.current.verdict
}
