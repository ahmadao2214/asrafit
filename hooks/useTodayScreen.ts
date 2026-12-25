import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { useRouter } from 'expo-router'
import { api } from '../convex/_generated/api'
import { useAuth } from './useAuth'
import { useRememberAthleteSport } from './useRememberAthleteSport'
import { useCurrentDate } from './useCurrentDate'
import { usePauseAbandonedSession } from './usePauseAbandonedSession'
import { useSlow } from './useSlow'
import { draftOf } from '../lib/keptDrafts'
import { keptDrafts } from '../lib/keptDraftsStorage'
import { useStartWorkout } from './useStartWorkout'
import { useStreakHold, type HoldSave } from './useStreakHold'
import { useTodaysWorkout } from './useTodaysWorkout'
import { analytics } from '../lib/analytics'
import { ATHLETE_TAB_ROUTES, type AthleteTabId } from '../lib/athleteTabs'
import { trackSessionEnding, useSessionEnding } from '../lib/endingSessions'
import { normalizeExerciseOrder, savedOrderOf } from '../lib/executionOrder'
import { athleteForGender, type Athlete } from '../lib/exerciseFigure/athlete'
import { useCheckInSaving } from '../lib/pendingCheckIn'
import { STILL_DISCARDING, STILL_FINISHING_TODAY } from '../lib/saveMessages'
import { resolveSportSlug, type SportSlug } from '../lib/sportTokens'
import { EXECUTE_ENTRY_DIRECT, lockedPhaseNotice, startOrderArg } from '../lib/startWorkout'
import {
  athleteDayOf,
  todayFrom,
  todayPausedFrom,
  type TodayData,
  type TodayPausedData,
} from '../lib/trainingScreens'
import { warmupSummary } from '../lib/workoutMeta'
import type { PrescribedExercise } from '../lib/workoutScreens'
import { workoutRoute, type WorkoutSlot } from '../lib/workoutSlot'
import {
  warmupSheetDataOf,
  warmupStepsOf,
  type WarmupSheetContent,
  type WarmupSource,
} from './useWarmupSequence'

type TemplateExercise = WarmupSource & PrescribedExercise

export interface TodayActions {
  /** Starts today's workout and opens it, warm-up first. */
  onStartWorkout: () => void
  /** The card's title row (and View Workout once done): the workout detail. */
  onOpenWorkout: () => void
  /** The warm-up row: the warm-up sheet, over Today. */
  onOpenWarmup: () => void
  /** A schedule row under the board (Up next is the first): that workout's detail. */
  onOpenUpNext: (templateId?: string, slot?: WorkoutSlot) => void
  onOpenCheckIn: () => void
  /** "I'm back", on hold. */
  onBack: () => void
  /** The answer to "Were you hurt or away?" */
  onAnswerAway: (away: boolean) => void
  onGetStarted: () => void
  onSelectTab: (tab: AthleteTabId) => void
}

export interface TodayPausedActions {
  onResumeWorkout: () => void
  onDiscardWorkout: () => void
  onConfirmDiscard: () => void
  onKeepWorkout: () => void
  onSelectTab: (tab: AthleteTabId) => void
}

export type TodayScreenModel =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | {
      status: 'today'
      sport: SportSlug
      data: TodayData
      /** Start Workout is starting the session. */
      starting: boolean
      /** Starting is slow: the workout still opens when it lands. */
      startSlow: boolean
      /** The workout's session, which may hold a saved exercise order, is still loading: Start waits. */
      startPending: boolean
      /** The check-in was sent and hasn't landed. */
      checkInSaving: boolean
      /** Today's workout is in a locked phase: why, in place of Start Workout. */
      locked: { text: string; actionLabel?: string } | null
      /** The figure's athlete, in the streak's picture. Never for analytics or logs. */
      athlete: Athlete
      /** The finished workout the streak may grow for (hooks/useStreakGrowth). */
      growsFor: string | null
      /** The fire went out: ask whether the athlete was hurt or away. */
      askAway: boolean
      /** The hold, or its end, or that answer, is being saved. */
      holdSaving: HoldSave | null
      holdSlow: boolean
      /** The warm-up sheet opened from the card's warm-up row. */
      warmupSheet: { open: boolean; data: WarmupSheetContent | null; onClose: () => void }
      actions: TodayActions
    }
  | {
      status: 'paused'
      sport: SportSlug
      data: TodayPausedData
      /** The workout is being discarded, or finished: neither Resume nor Discard may run. */
      busy: boolean
      confirmingDiscard: boolean
      /** The last discard failed. */
      discardFailed: boolean
      /** What the athlete is waiting for, once it is slow. */
      note: string | null
      actions: TodayPausedActions
    }

/**
 * Today's props from the queries the Today route has always made: the program
 * state, today's workout and its session, a paused session, the check-in, and
 * the program calendar for Up next. A paused session comes first, whichever
 * day it is from.
 */
export function useTodayScreen(): TodayScreenModel {
  const { user, isLoading: authLoading } = useAuth()
  const router = useRouter()
  const now = useCurrentDate()
  // The sessions the dialog and its error are about: this tab outlives them, and
  // the dialog must never come back open for the next workout
  const [confirmingDiscard, setConfirmingDiscard] = useState<string | null>(null)
  const [discardFailed, setDiscardFailed] = useState<string | null>(null)
  const [warmupOpen, setWarmupOpen] = useState(false)
  // Started straight from the card: no workout detail sits under Execute, so
  // its Back goes to Today rather than back()
  const toExecute = useCallback(
    (sessionId: string) =>
      router.push({
        pathname: '/(athlete)/workout/execute/[id]',
        params: { id: sessionId, entry: EXECUTE_ENTRY_DIRECT },
      }),
    [router]
  )
  const { starting, slow: startSlow, start } = useStartWorkout(toExecute)

  const signedIn = user ? {} : 'skip'
  // The athlete's day, as Program sends it: today's pick and the calendar's
  // today follow their clock, not the server's UTC day
  const athleteDay = user ? athleteDayOf(now) : 'skip'
  const programState = useQuery(api.userPrograms.getCurrentProgramState, signedIn)
  useRememberAthleteSport(Boolean(user), programState)
  const todayWorkout = useTodaysWorkout(athleteDay)
  // The copy Today means; none when no slot of the plan holds the workout
  const todaySlot = todayWorkout?.slot ?? undefined
  const reassessment = useQuery(api.userPrograms.getReassessmentStatus, signedIn)
  const activeSession = useQuery(api.gppWorkoutSessions.getCurrentSession, signedIn)
  const calendar = useQuery(api.workoutCalendar.getFullProgramCalendar, athleteDay)
  // A paused workout shows the dose its session started with, read from the
  // session as Execute reads it (getTodayWorkout's rows are raw template rows
  // on older backends); only a workout not yet started is previewed fresh
  const pausedSession = useQuery(
    api.gppWorkoutSessions.getById,
    activeSession ? { sessionId: activeSession._id } : 'skip'
  )
  // A hold turned on from another device closes the warm-up, so nothing covers
  // the campfire or comes back when the hold ends
  if (warmupOpen && programState?.streakHeld) setWarmupOpen(false)
  // The order a discarded try left, and once the workout is done, what it took
  const todaySession = useQuery(
    api.gppWorkoutSessions.getSessionForTemplate,
    todayWorkout ? { templateId: todayWorkout._id, ...(todaySlot && { slot: todaySlot }) } : 'skip'
  )
  const abandonSession = useMutation(api.gppWorkoutSessions.abandonSession)
  // Discarded or finished here, with the server still to answer (lib/endingSessions)
  const ending = useSessionEnding(activeSession?._id)
  // A check-in sent and still to land: it isn't offered again
  const checkInSaving = useCheckInSaving(user?._id)
  const discardRequest = useRef(false)
  const discardSlow = useSlow(ending === 'discarding')
  // Don't hold the athlete in the dialog: Today says it is still going
  useEffect(() => {
    if (discardSlow) setConfirmingDiscard(null)
  }, [discardSlow])
  // A session left without Exit stops counting time once Today shows it
  usePauseAbandonedSession(ending ? null : activeSession)

  const hold = useStreakHold(user)

  if (authLoading) return { status: 'loading' }
  if (!user) return { status: 'signed-out' }
  if (
    programState === undefined ||
    activeSession === undefined ||
    todayWorkout === undefined ||
    (activeSession && pausedSession === undefined)
  ) {
    return { status: 'loading' }
  }

  const sport = resolveSportSlug(programState?.sportName)
  const onSelectTab = (tab: AthleteTabId) => router.navigate(ATHLETE_TAB_ROUTES[tab] as never)

  if (programState && activeSession) {
    // Records and rows from one read: getById lines the saved records up with
    // the template's rows, so the next lift here is Execute's next lift
    const session = pausedSession ?? activeSession
    return {
      status: 'paused',
      sport,
      data: todayPausedFrom({
        now,
        session,
        workout: pausedSession?.template ?? null,
      }),
      busy: ending !== undefined,
      confirmingDiscard: confirmingDiscard === session._id,
      discardFailed: discardFailed === session._id,
      note: ending === 'finishing' ? STILL_FINISHING_TODAY : discardSlow ? STILL_DISCARDING : null,
      actions: {
        onResumeWorkout: () => {
          setDiscardFailed(null)
          router.push({ pathname: '/(athlete)/workout/execute/[id]', params: { id: session._id } })
        },
        onDiscardWorkout: () => {
          setDiscardFailed(null)
          setConfirmingDiscard(session._id)
        },
        onKeepWorkout: () => setConfirmingDiscard(null),
        onConfirmDiscard: async () => {
          // One request until it settles: the server refuses a second
          if (discardRequest.current) return
          discardRequest.current = true
          setDiscardFailed(null)
          try {
            const period = analytics.capturePeriod
            const request = abandonSession({ sessionId: session._id })
            trackSessionEnding(session._id, 'discarding', request)
            const result = await request
            if (result.success && period !== null && period === analytics.capturePeriod) {
              const snapshot = session.templateSnapshot ?? pausedSession?.template
              analytics.trackWorkoutAbandoned({
                phase: snapshot?.phase,
                week: snapshot?.week,
                day: snapshot?.day,
              })
            }
            setConfirmingDiscard(null)
          } catch {
            console.error('Failed to discard workout')
            setDiscardFailed(session._id)
          } finally {
            discardRequest.current = false
          }
        },
        onSelectTab,
      },
    }
  }

  // On hold Today is the campfire, whatever the day. A finished day shows the
  // streak, with the session it grows for unless a check-in comes first; a rest
  // day the streak and the next workout. Before a workout the streak sits on the
  // board only once there is one, so the board waits for it and never moves
  const boardLoading =
    calendar === undefined ||
    (!!todayWorkout?.done && (todaySession === undefined || reassessment === undefined))
  if (programState && boardLoading) return { status: 'loading' }

  // A server from before the streak, or before its days this week, has none to show
  const streak = calendar?.streak?.thisWeek ? calendar.streak : null
  const checkInDue = !!reassessment?.reassessmentPending && !checkInSaving
  // Keep an active session resumable above. Otherwise Get Started lets the
  // athlete re-link a missing intake, even after a direct sign-in to Today.
  const base = todayFrom({
    now,
    state: programState?.hasLinkedIntake === false ? null : programState,
    workout: todayWorkout,
    todaySession,
    calendar: calendar?.calendarData,
    checkInPhase: checkInDue ? reassessment?.pendingForPhase : null,
    streak,
  })
  const templateExercises = (todayWorkout?.exercises ??
    []) as unknown as readonly TemplateExercise[]
  // The warm-up row on the card and its sheet, from the same template the workout detail reads
  const warmup = (() => {
    if (!todayWorkout || todayWorkout.done) return null
    const { steps, minutes } = warmupStepsOf(templateExercises)
    return steps.length > 0
      ? warmupSummary({ durationMin: minutes, exerciseCount: steps.length })
      : null
  })()
  const warmupSheetData = warmup ? warmupSheetDataOf(templateExercises) : null
  const data: TodayData = base.workout ? { ...base, workout: { ...base.workout, warmup } } : base
  // A workout in a phase that isn't unlocked reads only, as the workout detail
  // does. Start waits for the session, which may hold the athlete's exercise order.
  const unlockedPhases = calendar?.unlockedPhases as readonly string[] | undefined
  const isLocked =
    !!todayWorkout && !!unlockedPhases && !unlockedPhases.includes(todayWorkout.phase)
  const locked = isLocked
    ? lockedPhaseNotice(todayWorkout.phase, !!reassessment?.reassessmentPending, checkInSaving)
    : null
  const startPending = !!todayWorkout && !todayWorkout.done && todaySession === undefined
  const openWorkout = () => {
    if (todayWorkout) router.push(workoutRoute(todayWorkout._id, { slot: todaySlot }) as never)
  }

  const startToday = async () => {
    if (!todayWorkout) return
    const { edited } = todayWorkout
    const mine = draftOf(user._id, todayWorkout._id, todaySlot)
    const [device, kept] = await Promise.all([keptDrafts.device(), keptDrafts.read(mine)])
    // A change that hasn't reached the server isn't in today's card: the workout shows it first
    if (kept) {
      openWorkout()
      return
    }
    // In the order the workout screen would open and start it in
    const order = normalizeExerciseOrder(
      savedOrderOf(todayWorkout, todaySession),
      templateExercises
    )
    await start({
      template: todayWorkout,
      slot: todaySlot,
      ...(edited
        ? { edited: { ...edited, device } }
        : { exerciseOrder: startOrderArg(order, templateExercises) }),
    })
  }

  return {
    status: 'today',
    sport,
    data,
    starting,
    startSlow,
    startPending,
    locked,
    checkInSaving,
    athlete: athleteForGender(user.gender),
    growsFor:
      todayWorkout?.done && streak && streak.fire !== 'held' && !checkInDue
        ? (todaySession?._id ?? null)
        : null,
    askAway: !!calendar?.askAway && reassessment !== undefined && !checkInDue,
    holdSaving: hold.saving,
    holdSlow: hold.slow,
    warmupSheet: {
      open: warmupOpen && warmupSheetData !== null,
      data: warmupSheetData,
      onClose: () => setWarmupOpen(false),
    },
    actions: {
      onStartWorkout: () => {
        if (!todayWorkout || todayWorkout.done || startPending || locked) return
        if (todayWorkout.equipmentSetup?.mode === 'home') {
          openWorkout()
          return
        }
        void startToday()
      },
      onOpenWorkout: openWorkout,
      onOpenWarmup: () => setWarmupOpen(true),
      onOpenUpNext: (templateId?: string, slot?: WorkoutSlot) => {
        const id = templateId ?? data.upNext?.templateId
        const copy = templateId ? slot : data.upNext?.slot
        if (id) router.push(workoutRoute(id, { slot: copy }) as never)
      },
      onOpenCheckIn: () => router.push('/(reassessment)/celebration' as never),
      onBack: () => void hold.send('back'),
      onAnswerAway: (away) => void hold.send(away ? 'yes' : 'no', calendar?.askAway ?? ''),
      onGetStarted: () => router.replace('/'),
      onSelectTab,
    },
  }
}
