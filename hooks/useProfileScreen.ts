import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { useMutation, useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import type { CoreMax } from '../components/screens/record/maxes'
import type { ProfileFacts } from '../components/screens/record/ProfileScreen'
import { toProfileFacts, toProfileMaxes, type ProfileMaxWithDate } from '../lib/profileScreen'
import { yearsChoiceFor, type YearsChoice } from '../lib/firstRun'
import type { SavedPosition } from '../lib/positionChange'
import { genderToSave, type Gender, type GenderAnswer } from '../lib/gender'
import { SHEET_SAVE_FAILED, TRY_FROM_PROFILE, notSavedTitle } from '../lib/saveMessages'
import { tellAthlete } from '../lib/tellAthlete'
import { useAthleteTheme } from './useAthleteTheme'
import { useAuth } from './useAuth'
import { useMaxSheet } from './useMaxSheet'
import { useStillSaving } from './useStillSaving'
import { useStreakHold } from './useStreakHold'
import { useTrainingDays } from './useTrainingDays'

/**
 * Profile's adapter: the athlete's facts and core-lift maxes from the queries
 * the old route made.
 */
export function useProfileScreen() {
  const { user, isLoading: authLoading } = useAuth()
  const { sport, scheme, program } = useAthleteTheme()
  const intakeHistory = useQuery(api.userPrograms.getIntakeHistory, user ? {} : 'skip')
  const coreLifts = useQuery(api.userMaxes.getCoreLiftExercises, user ? {} : 'skip')
  const trainingDays = useTrainingDays(user?._id)

  const loading =
    authLoading ||
    !user ||
    program === undefined ||
    intakeHistory === undefined ||
    coreLifts === undefined ||
    trainingDays.loading

  const profile: ProfileFacts | null = useMemo(
    () =>
      loading
        ? null
        : toProfileFacts({
            name: user?.name,
            gender: user?.gender,
            program,
            intakes: intakeHistory ?? [],
            trainingDays: trainingDays.value,
          }),
    [loading, user?.name, user?.gender, program, intakeHistory, trainingDays.value]
  )
  const maxes: ProfileMaxWithDate[] = useMemo(() => toProfileMaxes(coreLifts ?? []), [coreLifts])

  // The first save replaces the sheet opener with individual lift buttons.
  // Wait for both the close and the matching Convex subscription update.
  const focusAfterSave = useRef<CoreMax['slug'] | null>(null)
  const {
    sheet,
    open,
    close: closeSheet,
    save: saveMaxes,
  } = useMaxSheet(user?._id, (entries, lifts) => {
    if (lifts.length > 1 && Platform.OS === 'web') focusAfterSave.current = entries[0].slug
  })
  const editing = sheet?.open ?? false
  useEffect(() => {
    const slug = focusAfterSave.current
    if (!slug || editing || loading || !maxes.some((m) => m.slug === slug && m.value !== null))
      return
    focusAfterSave.current = null
    document.querySelector<HTMLElement>(`[data-testid="profile-max-${slug}"]`)?.focus()
  }, [editing, loading, maxes])

  const editMax = useCallback(
    (slug: CoreMax['slug']) => {
      focusAfterSave.current = null
      open(maxes.filter((m) => m.slug === slug))
    },
    [maxes, open]
  )
  const addMaxes = useCallback(() => {
    focusAfterSave.current = null
    open(maxes.filter((m) => m.value === null))
  }, [maxes, open])

  const gender = useGenderSheet(user, user?.gender ?? null)
  const experience = useExperienceSheet(
    user?._id,
    program && intakeHistory?.[0]
      ? { choice: yearsChoiceFor(intakeHistory[0].yearsOfExperience), level: program.skillLevel }
      : null
  )
  const position = usePositionSheet(
    user?._id,
    program?.asksPosition
      ? {
          position: program.position,
          categoryId: program.gppCategoryId,
          sportCategoryId: program.sportCategoryId ?? program.gppCategoryId,
        }
      : null,
    profile?.position?.label
  )
  const name = useNameSheet(user?._id, user?.name ?? '')
  const { saving: holdSaving, slow: holdSlow, send: sendHold } = useStreakHold(user)
  // Undefined on a server from before it: no row
  const held = program?.streakHeld
  const hold =
    held === undefined
      ? undefined
      : {
          // Where the athlete left the switch, until the save says otherwise
          on: holdSaving ? holdSaving === 'hold' : held,
          slow: holdSlow,
          onToggle: () => void sendHold(held ? 'back' : 'hold'),
        }

  return {
    sport,
    scheme,
    profile,
    maxes,
    sheet,
    gender,
    experience,
    position,
    name,
    trainingDays,
    hold,
    editMax,
    addMaxes,
    closeSheet,
    saveMaxes,
  }
}

/**
 * The gender sheet: what it opened on, and the save. It can be closed mid-save,
 * and belongs to one account, like the Experience sheet below.
 */
function useGenderSheet(
  user: { _id: string; clerkId: string } | null | undefined,
  current: Gender | null
) {
  const userId = user?._id
  const setGender = useMutation(api.users.setGender)
  const [open, setOpen] = useState(false)
  // The value as the sheet opened, kept through the exit animation.
  const [saved, setSaved] = useState<Gender | null>(null)
  const [submitted, setSubmitted] = useState<GenderAnswer>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef<object | null>(null)
  const showing = useRef(false)
  showing.current = open
  const stillSaving = useStillSaving(saving)

  // Another account signing in closes the last athlete's sheet.
  useEffect(() => {
    inFlight.current = null
    setOpen(false)
    setSubmitted(undefined)
    setSaving(false)
    setError(null)
  }, [userId])

  return {
    open,
    saved,
    submitted,
    saving,
    error: error ?? stillSaving,
    edit: () => {
      if (!inFlight.current) setSaved(current)
      setOpen(true)
    },
    close: () => {
      setOpen(false)
      if (!inFlight.current) {
        setError(null)
        setSubmitted(undefined)
      }
    },
    save: async (answer: GenderAnswer) => {
      if (inFlight.current || !user) return
      const token = {}
      inFlight.current = token
      setSubmitted(answer)
      setSaving(true)
      setError(null)
      try {
        // A save queued offline must not land on whoever signs in next.
        await setGender({ gender: genderToSave(answer), expectedClerkId: user.clerkId })
        if (inFlight.current === token) {
          setSubmitted(undefined)
          setOpen(false)
        }
      } catch {
        if (inFlight.current === token) {
          setError(SHEET_SAVE_FAILED)
          if (!showing.current) tellAthlete(notSavedTitle('Your gender'), TRY_FROM_PROFILE)
        }
      } finally {
        if (inFlight.current === token) {
          inFlight.current = null
          setSaving(false)
        }
      }
    },
  }
}

/**
 * The Experience sheet (#385). Like the name sheet, it saves with the account
 * it opened for and its state belongs to that account: a save still in flight
 * for the last account can't close, unlock or mark the next one's sheet. It can
 * be closed mid-save, since Convex holds a save until the connection is back;
 * opened again, it shows that save, or why it failed.
 */
function useExperienceSheet(
  userId: Id<'users'> | undefined,
  current: { choice: YearsChoice; level: string } | null
) {
  const changeExperience = useMutation(api.userPrograms.changeExperience)
  const [openedFor, setOpenedFor] = useState<Id<'users'>>()
  // The answer and level as the sheet opened, kept through the exit animation:
  // the subscription updates before the save returns.
  const [shown, setShown] = useState<{ choice: YearsChoice; level: string }>()
  const [submitted, setSubmitted] = useState<YearsChoice>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef<object | null>(null)
  const showing = useRef(false)
  showing.current = !!userId && openedFor === userId
  const stillSaving = useStillSaving(saving)

  useEffect(() => {
    inFlight.current = null
    setSubmitted(undefined)
    setOpenedFor(undefined)
    setSaving(false)
    setError(null)
  }, [userId])

  return {
    open: !!userId && openedFor === userId,
    saved: shown?.choice ?? 'new',
    level: shown?.level ?? '',
    submitted,
    saving,
    error: error ?? stillSaving,
    /** Remounts the editor per account, so a pick never carries across. */
    key: `experience-${userId ?? 'signed-out'}`,
    /** Undefined without a plan to change: the row then only explains the answer. */
    edit:
      userId && current
        ? () => {
            if (!inFlight.current) setShown(current)
            setOpenedFor(userId)
          }
        : undefined,
    close: () => {
      setOpenedFor(undefined)
      if (!inFlight.current) {
        setError(null)
        setSubmitted(undefined)
      }
    },
    save: async (experience: YearsChoice) => {
      const owner = openedFor
      if (inFlight.current || !owner || owner !== userId) return
      const token = {}
      inFlight.current = token
      setSubmitted(experience)
      setSaving(true)
      setError(null)
      try {
        await changeExperience({ experience, expectedUserId: owner })
        if (inFlight.current === token) {
          setSubmitted(undefined)
          setOpenedFor(undefined)
        }
      } catch (e) {
        // Production hides an ordinary Error's text but keeps a ConvexError's data
        if (inFlight.current === token) {
          setError(e instanceof ConvexError ? String(e.data) : SHEET_SAVE_FAILED)
          if (!showing.current) tellAthlete(notSavedTitle('Your experience'), TRY_FROM_PROFILE)
        }
      } finally {
        if (inFlight.current === token) {
          inFlight.current = null
          setSaving(false)
        }
      }
    },
  }
}

/**
 * The Position sheet (#499), kept to one account like the Experience sheet: a
 * save can outlive the sheet, and never lands on or marks another account's.
 */
function usePositionSheet(
  userId: Id<'users'> | undefined,
  current: SavedPosition | null,
  label = 'Position'
) {
  const changePosition = useMutation(api.userPrograms.changePosition)
  const [openedFor, setOpenedFor] = useState<Id<'users'>>()
  // The answer as the sheet opened, kept through the exit animation: the
  // subscription updates before the save returns.
  const [shown, setShown] = useState<SavedPosition>()
  // Null is an answer here ("Not sure yet"), so nothing sent is undefined
  const [submitted, setSubmitted] = useState<string | null>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef<object | null>(null)
  const showing = useRef(false)
  showing.current = !!userId && openedFor === userId
  const stillSaving = useStillSaving(saving)

  useEffect(() => {
    inFlight.current = null
    setSubmitted(undefined)
    setOpenedFor(undefined)
    setShown(undefined)
    setSaving(false)
    setError(null)
  }, [userId])

  return {
    open: showing.current,
    /** Null for a sport that doesn't ask, which has no sheet. */
    saved: current && (shown ?? current),
    /** Remounts the editor per account, so a pick never carries across. */
    key: `position-${userId ?? 'signed-out'}`,
    submitted,
    saving,
    error: error ?? stillSaving,
    edit:
      userId && current
        ? () => {
            if (!inFlight.current) setShown(current)
            setOpenedFor(userId)
          }
        : undefined,
    close: () => {
      setOpenedFor(undefined)
      if (!inFlight.current) {
        setError(null)
        setSubmitted(undefined)
      }
    },
    save: async (position: string | null) => {
      const owner = openedFor
      if (inFlight.current || !owner || owner !== userId) return
      const token = {}
      inFlight.current = token
      setSubmitted(position)
      setSaving(true)
      setError(null)
      try {
        await changePosition({ position, expectedUserId: owner })
        if (inFlight.current === token) {
          setSubmitted(undefined)
          setOpenedFor(undefined)
        }
      } catch (e) {
        // Production hides an ordinary Error's text but keeps a ConvexError's data
        if (inFlight.current === token) {
          setError(e instanceof ConvexError ? String(e.data) : SHEET_SAVE_FAILED)
          if (!showing.current) {
            tellAthlete(notSavedTitle(`Your ${label.toLowerCase()}`), TRY_FROM_PROFILE)
          }
        }
      } finally {
        if (inFlight.current === token) {
          inFlight.current = null
          setSaving(false)
        }
      }
    },
  }
}

/**
 * The name sheet (#386). It opens on the live `users.name` and saves through
 * `users.setName` with the account it opened for, so the server refuses a save
 * that lands after another account signed in. A failed save keeps the draft for
 * a retry. Its state belongs to one account: switching accounts closes the
 * sheet and drops the lock, and a save still in flight for the last account
 * can't close, unlock or mark the next account's sheet, even mid-save.
 */
function useNameSheet(userId: Id<'users'> | undefined, current: string) {
  const setName = useMutation(api.users.setName)
  const [openedFor, setOpenedFor] = useState<Id<'users'>>()
  // The name as the sheet opened, kept through the exit animation.
  const [saved, setSaved] = useState('')
  const [submitted, setSubmitted] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The save in flight, if any. Only that save may finish it.
  const inFlight = useRef<{ owner: Id<'users'> } | null>(null)
  const showing = useRef(false)
  showing.current = !!userId && openedFor === userId
  const stillSaving = useStillSaving(saving)

  useEffect(() => {
    inFlight.current = null
    setSubmitted(undefined)
    setOpenedFor(undefined)
    setSaving(false)
    setError(null)
  }, [userId])

  return {
    open: !!userId && openedFor === userId,
    saved,
    submitted,
    saving,
    error: error ?? stillSaving,
    /** Remounts the editor per account, so a draft never carries across. */
    key: `name-${userId ?? 'signed-out'}`,
    edit: () => {
      if (!userId) return
      if (!inFlight.current) setSaved(current)
      setOpenedFor(userId)
    },
    close: () => {
      setOpenedFor(undefined)
      if (!inFlight.current) {
        setError(null)
        setSubmitted(undefined)
      }
    },
    save: async (name: string) => {
      const owner = openedFor
      if (inFlight.current || !owner || owner !== userId) return
      const token = { owner }
      inFlight.current = token
      setSubmitted(name)
      setSaving(true)
      setError(null)
      try {
        await setName({ name, expectedUserId: owner })
        if (inFlight.current === token) {
          setSubmitted(undefined)
          setOpenedFor(undefined)
        }
      } catch {
        if (inFlight.current === token) {
          setError(SHEET_SAVE_FAILED)
          if (!showing.current) tellAthlete(notSavedTitle('Your name'), TRY_FROM_PROFILE)
        }
      } finally {
        if (inFlight.current === token) {
          inFlight.current = null
          setSaving(false)
        }
      }
    },
  }
}
