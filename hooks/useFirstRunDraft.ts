import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { useUser } from '@clerk/clerk-expo'
import { firstRunDraft } from '../lib/firstRunStorage'
import type { FirstRunAnswers } from '../lib/firstRun'
import { claimFirstRunGender, clearFirstRunGender } from '../lib/firstRunGender'
import {
  isTheirs,
  type DraftAccount,
  type FirstRunDraft,
  type FirstRunStep,
} from '../lib/firstRunDraft'

/**
 * The signed-in account. Clerk can go back to loading for a moment while a
 * session changes: that isn't a change, so the last known account stands.
 */
function useDraftAccount(): DraftAccount {
  const { user, isLoaded } = useUser()
  const live = isLoaded ? (user?.id ?? null) : undefined
  const [known, setKnown] = useState(live)
  if (live !== undefined && live !== known) setKnown(live)
  return live === undefined ? known : live
}

/** The draft goes first, so the finish never redraws its athlete on the way out. */
async function clear(account?: DraftAccount): Promise<void> {
  try {
    await firstRunDraft.clear(account)
  } finally {
    clearFirstRunGender(account)
  }
}

/**
 * The First Run draft for the screens: null until it and the account have
 * loaded, then the answers so far. Every screen reading it sees the same
 * draft. It is also null while the draft is `anothers`: a different account's,
 * or left by one that signed out. The opening screen starts a new one. The
 * gender kept in memory (`lib/firstRunGender.ts`) goes with the same person.
 */
export function useFirstRunDraft() {
  const account = useDraftAccount()
  const stored: FirstRunDraft | null = useSyncExternalStore(
    firstRunDraft.subscribe,
    firstRunDraft.current,
    firstRunDraft.current
  )

  const anothers = !!stored && !isTheirs(stored, account)

  // Before paint: nobody is shown the last account's answer.
  useLayoutEffect(() => {
    if (account !== undefined) claimFirstRunGender(account)
  }, [account])
  useEffect(() => {
    if (account !== undefined) void firstRunDraft.load(account)
  }, [account])

  const save = useCallback(
    (answers: Partial<FirstRunAnswers>, lastStep?: FirstRunStep) =>
      firstRunDraft.save({ answers, lastStep }, account),
    [account]
  )
  const reach = useCallback(
    (lastStep: FirstRunStep) => firstRunDraft.save({ lastStep }, account),
    [account]
  )

  return {
    account,
    draft: account === undefined || anothers ? null : stored,
    anothers,
    save,
    reach,
    clear,
    ageCheckMatches: firstRunDraft.ageCheckMatches,
  }
}
