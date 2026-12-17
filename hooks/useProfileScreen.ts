import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { CoreMax } from '../components/screens/record/maxes'
import { isSavableMax } from '../components/screens/record/maxes'
import type { MaxEntry } from '../components/screens/record/MaxSheet'
import type { ProfileFacts, ProfileMax } from '../components/screens/record/ProfileScreen'
import {
  shortDateLabel,
  toProfileFacts,
  toProfileMaxes,
  type ProfileMaxWithDate,
} from '../lib/profileScreen'
import { programFeedbackContext } from '../lib/feedbackReportContext'
import { useAthleteTheme } from './useAthleteTheme'
import { useAuth } from './useAuth'

export interface MaxSheetState {
  open: boolean
  /** One lift to edit, or every unset lift for "Add your maxes". */
  lifts: ProfileMax[]
  lastTestedLabel: string | null
  saving: boolean
  error: string | null
}

/**
 * Profile's adapter: the athlete's facts and core-lift maxes from the queries
 * the old route made. Multiple lifts share one Convex transaction.
 */
export function useProfileScreen() {
  const { user, isLoading: authLoading } = useAuth()
  const { sport, scheme, program } = useAthleteTheme()
  const intakeHistory = useQuery(api.userPrograms.getIntakeHistory, user ? {} : 'skip')
  const coreLifts = useQuery(api.userMaxes.getCoreLiftExercises, user ? {} : 'skip')
  const setMaxBySlug = useMutation(api.userMaxes.setMaxBySlug)

  const setMultipleMaxes = useMutation(api.userMaxes.setMultipleMaxes)
  // Capture the opening values for comparison and keep them through the exit animation.
  const [sheetLifts, setSheetLifts] = useState<ProfileMaxWithDate[]>([])
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)

  const loading =
    authLoading ||
    !user ||
    program === undefined ||
    intakeHistory === undefined ||
    coreLifts === undefined

  const profile: ProfileFacts | null = useMemo(
    () =>
      loading
        ? null
        : toProfileFacts({
            name: user?.name,
            email: user?.email,
            program,
            intake: intakeHistory?.[0] ?? null,
          }),
    [loading, user?.name, user?.email, program, intakeHistory]
  )
  const maxes: ProfileMaxWithDate[] = useMemo(() => toProfileMaxes(coreLifts ?? []), [coreLifts])

  // The first save replaces the sheet opener with individual lift buttons.
  // Wait for both the close and the matching Convex subscription update.
  const focusAfterSave = useRef<CoreMax['slug'] | null>(null)
  useEffect(() => {
    const slug = focusAfterSave.current
    if (!slug || editing || loading || !maxes.some((m) => m.slug === slug && m.value !== null))
      return
    focusAfterSave.current = null
    document.querySelector<HTMLElement>(`[data-testid="profile-max-${slug}"]`)?.focus()
  }, [editing, loading, maxes])

  const open = useCallback((lifts: ProfileMaxWithDate[]) => {
    if (!lifts.length || submitting.current) return
    focusAfterSave.current = null
    setSheetLifts(lifts)
    setError(null)
    setEditing(true)
  }, [])

  const editMax = useCallback(
    (slug: CoreMax['slug']) => open(maxes.filter((m) => m.slug === slug)),
    [maxes, open]
  )
  const addMaxes = useCallback(() => open(maxes.filter((m) => m.value === null)), [maxes, open])

  const closeSheet = useCallback(() => {
    if (!submitting.current) setEditing(false)
  }, [])

  const saveMaxes = useCallback(
    async (entries: MaxEntry[]) => {
      if (!editing || submitting.current || !entries.length) return
      if (
        !entries.every(
          (entry) =>
            sheetLifts.some((lift) => lift.slug === entry.slug) && isSavableMax(entry.oneRepMax)
        )
      )
        return
      submitting.current = true
      setSaving(true)
      setError(null)
      try {
        if (entries.length === 1) {
          const [{ slug, oneRepMax }] = entries
          await setMaxBySlug({ exerciseSlug: slug, oneRepMax, source: 'user_input' })
        } else {
          const { summary } = await setMultipleMaxes({
            maxes: entries.map(({ slug, oneRepMax }) => ({ exerciseSlug: slug, oneRepMax })),
          })
          if (summary.created + summary.updated !== entries.length) {
            setError('Some lifts could not be saved. Check the values and try again.')
            return
          }
        }
        if (sheetLifts.length > 1 && Platform.OS === 'web') focusAfterSave.current = entries[0].slug
        setEditing(false)
      } catch {
        setError('Could not save. Check your connection and try again.')
      } finally {
        submitting.current = false
        setSaving(false)
      }
    },
    [editing, sheetLifts, setMaxBySlug, setMultipleMaxes]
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
        saving,
        error,
      }
    : null

  return {
    sport,
    scheme,
    /** Where the athlete is in the program, for a report filed from Profile. */
    programContext: programFeedbackContext(program),
    profile,
    maxes,
    sheet,
    editMax,
    addMaxes,
    closeSheet,
    saveMaxes,
  }
}
