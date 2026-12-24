import { useEffect, useRef } from 'react'
import { useRouter, useSegments, type Href } from 'expo-router'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import { useAuth } from './useAuth'
import { useFirstRunDraft } from './useFirstRunDraft'
import { firstRunEntry, hasUsableProgram, STEP_ROUTES } from '../lib/firstRunRoutes'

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
 * navigates away.
 *
 * When the draft turns out to be another account's, the person here has just
 * arrived too: the verdict is taken again, and whoever stays goes to the
 * opening screen, which starts an empty draft for them.
 *
 * An account marked done whose program lost its intake (Program says "No
 * program yet") stays, so the First Run can rebuild the plan.
 *
 * Keyed by route segments, not the pathname: the First Run's opening and
 * Today are both `/` on web.
 */
export function useFirstRunEntryGuard(): Verdict {
  const segments = useSegments() as string[]
  const here = segments[0] === '(first-run)'
  const account = useFirstRunAccount(here)
  const router = useRouter()
  const { anothers } = useFirstRunDraft()
  const entry = useRef<{ key: string; verdict: Verdict } | null>(null)

  if (here) {
    const key = segments.join('/')
    if (entry.current?.key !== key || anothers) entry.current = { key, verdict: 'wait' }
    if (entry.current.verdict === 'wait') entry.current.verdict = firstRunEntry(account)
  } else {
    // Elsewhere (this layout can stay mounted under the tabs): forget the
    // verdict so coming back through history decides again.
    entry.current = null
  }
  const verdict = entry.current?.verdict ?? 'stay'
  const startOver = here && anothers && verdict === 'stay' && segments.length > 1
  useEffect(() => {
    if (startOver) router.dismissTo(STEP_ROUTES.promise as Href)
  }, [startOver, router])
  return verdict
}
