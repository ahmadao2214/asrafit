import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { api } from '../convex/_generated/api'
import type { CheckInScreenProps } from '../components/screens/record/CheckInScreen'
import type { ReassessmentMaxesScreenProps } from '../components/screens/record/ReassessmentMaxesScreen'
import type { ReassessmentScreenProps } from '../components/screens/record/ReassessmentScreen'
import {
  changedMaxes,
  checkInMaxesFrom,
  checkInParams,
  decisionOf,
  difficultyOf,
  energyOf,
  feltLine,
  maxesParams,
  maxesReady,
  parseCheckInParams,
  pendingCheckInFrom,
  skillLevelUp,
  type EffortLabel,
  type EnergyLabel,
  type NextStep,
  type PendingCheckIn,
} from '../lib/reassessmentFlow'
import {
  STILL_SAVING_CHECK_IN,
  STILL_SAVING_CHECK_IN_OFFLINE,
  STILL_SAVING_MAXES,
  TRY_CHECK_IN_AGAIN,
  TRY_FROM_PROFILE,
  notSavedTitle,
} from '../lib/saveMessages'
import { resolveSportSlug, type Scheme, type SportSlug } from '../lib/sportTokens'
import { tellAthlete } from '../lib/tellAthlete'
import { trackCheckIn, useCheckInSaving } from '../lib/pendingCheckIn'
import { localDayArgs } from '../lib/weeksOnPlan'
import { useAuth } from './useAuth'
import { useCurrentDate } from './useCurrentDate'
import { useOfflineLine } from './useOffline'
import { useSlow } from './useSlow'
import { useRememberAthleteSport } from './useRememberAthleteSport'
import { useSportScheme } from './useSportScheme'

/**
 * Adapters for the end-of-block check-in. Each turns the
 * Convex queries and mutations into the props of one
 * redesign screen:
 *
 * 1. `/(reassessment)/celebration` → CheckInScreen (`useCheckInStep`)
 * 2. `/(reassessment)/maxes` → ReassessmentMaxesScreen (`useMaxesStep`)
 * 3. `/(reassessment)/results` → ReassessmentScreen (`useDecisionStep`)
 *
 * The answers travel between steps as route params; only the maxes save and
 * the final choice write to Convex.
 */

export const TODAY_ROUTE = '/(athlete)'
/** The check-in's first step. Today, the workout screen and Execute link here. */
export const CHECK_IN_ROUTE = '/(reassessment)/celebration'
export const MAXES_ROUTE = '/(reassessment)/maxes'
export const DECISION_ROUTE = '/(reassessment)/results'

export const SAVE_FAILED = "That didn't save. Check your connection and try again."

export type StepState<P> =
  | { kind: 'loading'; sport: SportSlug; scheme: Scheme }
  | { kind: 'ready'; props: P }

/**
 * The pending check-in, the athlete's sport and the scheme. Sends the athlete
 * to Today when no check-in is pending, unless `hold` says the step has just
 * saved it (the query then answers "not pending" on its own).
 */
function useCheckInContext(hold: () => boolean) {
  const router = useRouter()
  const isFocused = useIsFocused()
  const { user } = useAuth()
  const scheme = useSportScheme()
  // The next phase of a plan with a date depends on the athlete's own day. The save
  // sends the day the screen shows, so it starts the phase it names.
  const day = localDayArgs(useCurrentDate())
  const status = useQuery(api.userPrograms.getReassessmentStatus, user ? day : 'skip')
  const programState = useQuery(api.userPrograms.getCurrentProgramState, user ? {} : 'skip')
  // The check-in can be the first screen of a cold start, so it tells the loading
  // mark the athlete's own sport. `sport` below falls back to basketball, for the theme only.
  useRememberAthleteSport(Boolean(user), programState)
  const pending = pendingCheckInFrom(status)

  // The last pending check-in seen, so a step that has just saved keeps its words.
  const lastPending = useRef<PendingCheckIn | null>(null)
  if (pending) lastPending.current = pending

  // Due no longer, or already sent and still to land: either way it can't be sent from here
  const saving = useCheckInSaving(user?._id)
  const notPending = saving || (status !== undefined && pending === null)
  useEffect(() => {
    // Only the focused step may redirect; earlier steps stay mounted behind Step 3
    // and must not hijack navigation when Step 3 finishes and draws the next leg.
    if (isFocused && notPending && !hold()) router.replace(TODAY_ROUTE)
  }, [isFocused, notPending, hold, router])

  return {
    athlete: user?._id,
    router,
    scheme,
    sport: resolveSportSlug(programState?.sportName),
    day,
    // A new day asks again, behind the words already there
    loading: (status === undefined && !lastPending.current) || programState === undefined,
    pending: pending ?? lastPending.current,
  }
}

const never = () => false

function useBack() {
  const router = useRouter()
  return () => {
    if (router.canGoBack()) router.back()
    else router.replace(TODAY_ROUTE)
  }
}

/** Step 1 of 3: how the block felt. Nothing saves here. */
export function useCheckInStep(): StepState<CheckInScreenProps> {
  const { router, scheme, sport, loading, pending } = useCheckInContext(never)
  const onBack = useBack()
  const [effort, setEffort] = useState<EffortLabel | null>(null)
  const [energy, setEnergy] = useState<EnergyLabel | null>(null)
  const [notes, setNotes] = useState('')

  if (loading || !pending) return { kind: 'loading', sport, scheme }

  return {
    kind: 'ready',
    props: {
      sport,
      scheme,
      phase: pending.phase,
      weeksInBlock: pending.weeksInBlock,
      effort,
      energy,
      notes,
      onChangeEffort: setEffort,
      onChangeEnergy: setEnergy,
      onChangeNotes: setNotes,
      onContinue: () => {
        if (!effort || !energy) return
        router.push({
          pathname: MAXES_ROUTE,
          params: checkInParams({
            difficulty: difficultyOf(effort),
            energy: energyOf(energy),
            notes: notes.trim(),
          }),
        })
      },
      onBack,
    },
  }
}

/**
 * Reads the check-in answers from the route. Missing answers (a reload on
 * web, an old link) send the athlete back to the start of the check-in.
 */
function useCheckInAnswers() {
  const router = useRouter()
  const params = useLocalSearchParams()
  const answers = useMemo(() => parseCheckInParams(params), [params])
  const missing = answers === null
  useEffect(() => {
    if (missing) router.replace(CHECK_IN_ROUTE)
  }, [missing, router])
  return answers
}

/** Step 2 of 3: update the core-lift maxes, or skip. Saves only the lifts that changed. */
export function useMaxesStep(): StepState<ReassessmentMaxesScreenProps> {
  const { router, scheme, sport, loading, pending } = useCheckInContext(never)
  const onBack = useBack()
  const answers = useCheckInAnswers()
  const { user } = useAuth()
  const coreLifts = useQuery(api.userMaxes.getCoreLiftExercises, user ? {} : 'skip')
  const setMultipleMaxes = useMutation(api.userMaxes.setMultipleMaxes)
  const current = useMemo(() => (coreLifts ? checkInMaxesFrom(coreLifts) : null), [coreLifts])
  const [edits, setEdits] = useState<Record<string, number | null>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const slow = useSlow(saving)
  /** The one save in flight, and whether the athlete went on without waiting for it. */
  const request = useRef<{ left: boolean } | null>(null)
  /** Saved on this visit to the step. Back from step 3 shows them as current, with nothing changed. */
  const saved = useRef(false)
  // Back leaves it too, however they went (the button, a swipe, Android's Back)
  const isFocused = useIsFocused()
  useEffect(() => {
    const leave = () => {
      if (request.current) request.current.left = true
    }
    if (!isFocused) leave()
    return leave
  }, [isFocused])

  if (loading || !pending || !answers || !current) return { kind: 'loading', sport, scheme }

  const goOn = (maxesUpdated: boolean) =>
    router.push({
      pathname: DECISION_ROUTE,
      params: maxesParams(answers, maxesUpdated || saved.current),
    })

  return {
    kind: 'ready',
    props: {
      sport,
      scheme,
      phase: pending.phase,
      nextPhase: pending.nextPhase,
      maxes: current,
      currentMaxes: current,
      onChangeMax: (slug, value) => setEdits((prev) => ({ ...prev, [slug]: value })),
      saving: saving && !slow,
      // A max changed back, or cleared, couldn't stop the save already sent
      locked: saving,
      error: error ?? (slow ? STILL_SAVING_MAXES : null),
      onContinue: async () => {
        if (request.current) {
          // Still on their way: go on without sending them again. Convex
          // sends in order, so they land before the check-in does.
          if (slow) {
            request.current.left = true
            goOn(true)
          }
          return
        }
        if (!maxesReady(current, edits)) return
        const maxes = changedMaxes(current, edits)
        const mine = { left: false }
        request.current = mine
        setSaving(true)
        setError(null)
        try {
          if (maxes.length > 0) {
            await setMultipleMaxes({ maxes })
            saved.current = true
          }
          if (!mine.left) goOn(false)
        } catch (e) {
          console.error('Failed to save maxes:', e)
          if (mine.left) tellAthlete(notSavedTitle('Your maxes'), TRY_FROM_PROFILE)
          else setError(SAVE_FAILED)
        } finally {
          request.current = null
          setSaving(false)
        }
      },
      // Nothing to skip once a save is on its way
      onSkip: saving ? undefined : () => goOn(false),
      onBack,
    },
  }
}

/** Step 3 of 3: the result in words, then advance to the next phase. Confirming saves the check-in. */
export function useDecisionStep(): StepState<ReassessmentScreenProps> {
  // Once the choice is saving or saved, "not pending" is the save landing, not a reason to leave.
  const held = useRef(false)
  const hold = useRef(() => held.current).current
  const { athlete, router, scheme, sport, loading, pending, day } = useCheckInContext(hold)
  const onBack = useBack()
  const answers = useCheckInAnswers()
  const completeReassessment = useMutation(api.userPrograms.completeReassessment)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState<NextStep | null>(null)
  const slow = useSlow(saving)
  const left = useRef(false)
  useEffect(() => {
    left.current = false
    return () => {
      left.current = true
    }
  }, [])
  const offline = useOfflineLine()

  if (loading || !pending || !answers) return { kind: 'loading', sport, scheme }

  return {
    kind: 'ready',
    props: {
      sport,
      scheme,
      phase: pending.phase,
      nextPhase: pending.nextPhase,
      isFullCycleComplete: pending.isFullCycleComplete,
      startsAfterDate: pending.startsAfterDate,
      completedSessions: pending.completedSessions,
      plannedSessions: pending.plannedSessions,
      felt: feltLine(answers),
      maxesUpdated: answers.maxesUpdated,
      skillLevelUp: skillLevelUp(pending, answers.difficulty),
      saving,
      error:
        error ?? (slow ? (offline ? STILL_SAVING_CHECK_IN_OFFLINE : STILL_SAVING_CHECK_IN) : null),
      // The server takes a check-in once, so a slow one is never sent again:
      // the button goes to Today instead
      canLeave: slow,
      confirmed,
      onConfirm: async () => {
        if (saving || confirmed) return
        // The check-in always moves on: there is no Repeat choice
        const choice: NextStep = 'move-on'
        held.current = true
        setSaving(true)
        setError(null)
        try {
          const request = completeReassessment({
            phaseDifficulty: answers.difficulty,
            energyLevel: answers.energy,
            notes: answers.notes || undefined,
            maxesUpdated: answers.maxesUpdated,
            decision: decisionOf(choice),
            ...day,
          })
          trackCheckIn(athlete, request)
          await request
          setConfirmed(choice)
        } catch (e) {
          console.error('Failed to complete reassessment:', e)
          held.current = false
          if (left.current) tellAthlete(notSavedTitle('Your check-in'), TRY_CHECK_IN_AGAIN)
          else setError(SAVE_FAILED)
        } finally {
          setSaving(false)
        }
      },
      onDone: () => {
        left.current = saving
        router.replace(TODAY_ROUTE)
      },
      onBack,
    },
  }
}
