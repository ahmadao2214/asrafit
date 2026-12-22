import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { useClerk, useUser } from '@clerk/clerk-expo'
import { firstRunDraft } from '../lib/firstRunStorage'

/**
 * The sign-in the athlete started from the save sheet, so their own account
 * isn't taken for somebody else's: the session made there, or a trip to the
 * sign-in screen.
 */
export const ownSignIn: { session: string | null; elsewhere: boolean } = {
  session: null,
  elsewhere: false,
}

/**
 * The checked age belongs to the person who gave it. When a different account
 * is signed in, or the account signs out, the draft loses the age and keeps
 * the plan answers, so the next person gives their own. The layout runs it, so
 * it covers every First Run screen.
 *
 * The draft remembers its last account, because the change can happen while
 * this isn't running: signing out on web reloads the page. Clerk still loading
 * isn't a change, and neither is an athlete signing in to their own account.
 */
export function useAgeFollowsAccount() {
  const { user, isLoaded } = useUser()
  const clerk = useClerk()
  // Read only: this never starts a draft for an athlete who has a plan.
  const draft = useSyncExternalStore(
    firstRunDraft.subscribe,
    firstRunDraft.current,
    firstRunDraft.current
  )
  const hasDraft = !!draft
  // Undefined until Clerk knows, null when nobody is signed in.
  const accountId = isLoaded ? (user?.id ?? null) : undefined
  const owner = useRef<string | null | undefined>(undefined)

  // Before paint: no press can reach a screen that still has the last age.
  useLayoutEffect(() => {
    if (accountId === undefined || !draft) return
    const before = owner.current === undefined ? draft.account : owner.current
    owner.current = accountId
    if (before !== undefined && before !== accountId) {
      const theirOwn =
        before === null &&
        (ownSignIn.elsewhere || (!!ownSignIn.session && clerk.session?.id === ownSignIn.session))
      ownSignIn.elsewhere = false
      if (!theirOwn) void firstRunDraft.dropAge()
    }
    if (draft.account !== (accountId ?? undefined)) void firstRunDraft.save({ account: accountId })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new account or draft matters
  }, [accountId, hasDraft])
}
