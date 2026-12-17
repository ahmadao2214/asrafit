import { useCallback, useMemo, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { CoreMax } from '../components/screens/record/maxes'
import { isSavableMax } from '../components/screens/record/maxes'
import type { ProfileFacts, ProfileMax } from '../components/screens/record/ProfileScreen'
import {
  maxSheetStart,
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
  lift: ProfileMax
  value: number
  lastTestedLabel: string | null
  saving: boolean
  error: string | null
}

/**
 * Profile's adapter: the athlete's facts and core-lift maxes from the queries
 * the old route made, and the Max sheet's draft, saved with
 * `userMaxes.setMaxBySlug` as the old OneRepMaxSheet did.
 */
export function useProfileScreen() {
  const { user, isLoading: authLoading } = useAuth()
  const { sport, scheme, program } = useAthleteTheme()
  const intakeHistory = useQuery(api.userPrograms.getIntakeHistory, user ? {} : 'skip')
  const coreLifts = useQuery(api.userMaxes.getCoreLiftExercises, user ? {} : 'skip')
  const setMaxBySlug = useMutation(api.userMaxes.setMaxBySlug)

  const [editing, setEditing] = useState<CoreMax['slug'] | null>(null)
  const [draft, setDraft] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  const editMax = useCallback(
    (slug: CoreMax['slug']) => {
      const max = maxes.find((m) => m.slug === slug)
      if (!max) return
      setDraft(maxSheetStart(max))
      setError(null)
      setEditing(slug)
    },
    [maxes]
  )

  const closeSheet = useCallback(() => {
    if (saving) return
    setEditing(null)
  }, [saving])

  const saveMax = useCallback(
    async (oneRepMax: number) => {
      if (!editing || saving || !isSavableMax(oneRepMax)) return
      setSaving(true)
      setError(null)
      try {
        await setMaxBySlug({ exerciseSlug: editing, oneRepMax, source: 'user_input' })
        setEditing(null)
      } catch (err) {
        console.error('Failed to save 1RM:', err)
        setError('Could not save. Check your connection and try again.')
      } finally {
        setSaving(false)
      }
    },
    [editing, saving, setMaxBySlug]
  )

  const editingMax = editing ? maxes.find((m) => m.slug === editing) : maxes[0]
  const sheet: MaxSheetState | null = editingMax
    ? {
        open: editing !== null,
        lift: editingMax,
        value: draft,
        lastTestedLabel:
          editingMax.value !== null && editingMax.lastUpdated
            ? shortDateLabel(editingMax.lastUpdated)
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
    closeSheet,
    setDraft,
    saveMax,
  }
}
