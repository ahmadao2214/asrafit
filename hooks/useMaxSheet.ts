import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { isSavableMax } from '../components/screens/record/maxes'
import type { MaxEntry } from '../components/screens/record/MaxSheet'
import type { ProfileMax } from '../components/screens/record/ProfileScreen'
import { shortDateLabel, type ProfileMaxWithDate } from '../lib/profileScreen'
import { SHEET_SAVE_FAILED, TRY_FROM_PROFILE, notSavedTitle } from '../lib/saveMessages'
import { tellAthlete } from '../lib/tellAthlete'
import { useStillSaving } from './useStillSaving'

export interface MaxSheetState {
  open: boolean
  /** One lift to edit, or every unset lift for "Add your maxes". */
  lifts: ProfileMax[]
  lastTestedLabel: string | null
  /** What a save in flight, or one that failed, sent: for a sheet opened again. */
  submitted: MaxEntry[] | undefined
  saving: boolean
  /** Why the last save failed, or that this one is slow. */
  error: string | null
}

/**
 * The max sheet's state and its save, for Profile and for "Add your max" on a
 * lift. Multiple lifts share one Convex transaction. `onSaved` runs when a save
 * lands while its sheet is still showing.
 */
export function useMaxSheet(
  userId: Id<'users'> | undefined,
  onSaved?: (entries: readonly MaxEntry[], lifts: readonly ProfileMax[]) => void
) {
  const setMaxBySlug = useMutation(api.userMaxes.setMaxBySlug)
  const setMultipleMaxes = useMutation(api.userMaxes.setMultipleMaxes)
  // Capture the opening values for comparison and keep them through the exit animation.
  const [sheetLifts, setSheetLifts] = useState<ProfileMaxWithDate[]>([])
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitted, setSubmitted] = useState<MaxEntry[]>()
  const [error, setError] = useState<string | null>(null)
  // The save in flight, if any. Only that save may finish the sheet: another
  // lift, or another account, can open its own before it lands.
  const inFlight = useRef<object | null>(null)
  const showing = useRef(false)
  showing.current = editing
  const saved = useRef(onSaved)
  saved.current = onSaved
  const stillSaving = useStillSaving(saving)
  const account = useRef(userId)
  account.current = userId
  useEffect(() => {
    inFlight.current = null
    setEditing(false)
    setSaving(false)
    setSubmitted(undefined)
    setError(null)
  }, [userId])

  const open = useCallback(
    (lifts: ProfileMaxWithDate[]) => {
      if (!lifts.length) return
      const same = lifts.map((l) => l.slug).join() === sheetLifts.map((l) => l.slug).join()
      // A save under way, or one that failed unseen, opens as it was left
      if (!(same && (inFlight.current || error))) {
        inFlight.current = null
        setSaving(false)
        setSubmitted(undefined)
        setError(null)
        setSheetLifts(lifts)
      }
      setEditing(true)
    },
    [sheetLifts, error]
  )

  const close = useCallback(() => {
    setEditing(false)
    if (!inFlight.current) {
      setError(null)
      setSubmitted(undefined)
    }
  }, [])

  const save = useCallback(
    async (entries: MaxEntry[]) => {
      if (!editing || inFlight.current || !entries.length) return
      if (
        !entries.every(
          (entry) =>
            sheetLifts.some((lift) => lift.slug === entry.slug) && isSavableMax(entry.oneRepMax)
        )
      )
        return
      const token = {}
      const owner = userId
      inFlight.current = token
      setSubmitted(entries)
      setSaving(true)
      setError(null)
      const fail = (message: string) => {
        if (account.current !== owner) return
        const mine = inFlight.current === token
        if (mine) setError(message)
        if (!mine || !showing.current) {
          const what = sheetLifts.length > 1 ? 'Your maxes' : `Your ${sheetLifts[0].name} max`
          tellAthlete(notSavedTitle(what), TRY_FROM_PROFILE)
        }
      }
      try {
        if (entries.length === 1) {
          const [{ slug, oneRepMax }] = entries
          await setMaxBySlug({ exerciseSlug: slug, oneRepMax, source: 'user_input' })
        } else {
          const { summary } = await setMultipleMaxes({
            maxes: entries.map(({ slug, oneRepMax }) => ({ exerciseSlug: slug, oneRepMax })),
          })
          if (summary.created + summary.updated !== entries.length) {
            fail('Some lifts could not be saved. Check the values and try again.')
            return
          }
        }
        if (inFlight.current !== token) return
        if (showing.current) saved.current?.(entries, sheetLifts)
        setSubmitted(undefined)
        setEditing(false)
      } catch {
        fail(SHEET_SAVE_FAILED)
      } finally {
        if (inFlight.current === token) {
          inFlight.current = null
          setSaving(false)
        }
      }
    },
    [editing, sheetLifts, setMaxBySlug, setMultipleMaxes, userId]
  )

  const single = sheetLifts.length === 1 ? sheetLifts[0] : null
  const sheet: MaxSheetState | null = sheetLifts.length
    ? {
        open: editing,
        lifts: sheetLifts,
        lastTestedLabel:
          single && single.value !== null && single.lastUpdated
            ? shortDateLabel(single.lastUpdated)
            : null,
        submitted,
        saving,
        error: error ?? stillSaving,
      }
    : null

  return { sheet, open, close, save }
}
