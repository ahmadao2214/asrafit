import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import { SHEET_SAVE_FAILED, notSavedTitle } from '../lib/saveMessages'
import { tellAthlete } from '../lib/tellAthlete'
import { localDayArgs } from '../lib/weeksOnPlan'
import { useSlow } from './useSlow'

/** What is being saved: on hold, back, or the answer to "Were you hurt or away?" */
export type HoldSave = 'hold' | 'back' | 'yes' | 'no'

/**
 * Puts the streak on hold and takes it off (docs/streak/SPEC.md), one save at a
 * time. Nothing here guesses what is saved: the queries say that, and they have
 * the change by the time `saving` clears.
 */
export function useStreakHold(user: { _id: string; clerkId: string } | null | undefined) {
  const setHold = useMutation(api.streak.setHold)
  const answerAway = useMutation(api.streak.answerAway)
  const [save, setSave] = useState<{ user: string; what: HoldSave } | null>(null)
  const inFlight = useRef<string | null>(null)
  // Who a failed save may be told to: nobody, once its athlete has signed out
  const signedIn = useRef<string | undefined>(undefined)
  const userId = user?._id
  useEffect(() => {
    signedIn.current = userId
    return () => {
      signedIn.current = undefined
    }
  }, [userId])
  // A save still going for the last account isn't this one's
  const saving = save && save.user === user?._id ? save.what : null

  /** An answer is `about` the fire that was asked about: the calendar's `askAway`. */
  const send = useCallback(
    async (what: HoldSave, about = '') => {
      if (!user || inFlight.current === user._id) return
      inFlight.current = user._id
      setSave({ user: user._id, what })
      const day = { ...localDayArgs(), expectedClerkId: user.clerkId }
      try {
        await (what === 'hold' || what === 'back'
          ? setHold({ held: what === 'hold', ...day })
          : answerAway({ away: what === 'yes', about, ...day }))
      } catch {
        if (signedIn.current === user._id) {
          tellAthlete(notSavedTitle('Your change'), SHEET_SAVE_FAILED)
        }
      } finally {
        if (inFlight.current === user._id) {
          inFlight.current = null
          setSave(null)
        }
      }
    },
    [user, setHold, answerAway]
  )

  return { saving, slow: useSlow(saving !== null), send }
}
