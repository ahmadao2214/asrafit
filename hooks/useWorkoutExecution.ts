import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConvex, useMutation, useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import { WORKOUT_SET_CONFLICT } from '../lib/sessionSetWrites'
import {
  inTurn,
  isSendingKept,
  landedOf,
  trackSending,
  whenSent,
  whenSentFromToday,
  type KeptLog,
} from '../lib/keptSets'
import { keptSets } from '../lib/keptSetsStorage'
import { hasUnsaved, takeKept } from '../lib/lateSets'
import { tellNotKept } from '../lib/tellNotKept'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import type { LoadFields } from '../convex/suggestedLoads'
import { analytics, type WorkoutStartTrigger } from '../lib/analytics'
import { pauseInBackground } from '../lib/backgroundPause'
import { trackSessionEnding } from '../lib/endingSessions'
import { activeSeconds } from '../lib/sessionTiming'
import {
  mainTemplateIndices,
  mergeExerciseOrder,
  normalizeExerciseOrder,
} from '../lib/executionOrder'
import { followRows, isSkippedAtStart, rowId, setMarks } from '../lib/sessionEdit'
import type { Hand } from '../lib/workoutDraft'
import type { BeforeFinish } from '../lib/finish/choose'
import { skippedSet, type FinishSaveState } from '../lib/workoutScreens'
import {
  completionSlotAt,
  previousSetsFor,
  sessionTotals,
  setsLeftToday,
  startExecution,
  type ExerciseCompletion,
  type SetData,
} from '../lib/workoutExecution'
import { useExerciseQueue } from './useExerciseQueue'
import { useKeepScreenAwake } from './useKeepScreenAwake'
import { useSessionHeartbeat } from './useSessionHeartbeat'
import { usePauseResume } from './usePauseResume'
import { isConflict, useSetLog } from './useSetLog'
import { useWarmupSequence } from './useWarmupSequence'

/** The waits before each try at keeping the sets of a finish that failed. */
const KEEP_SETS_WAITS_MS = [0, 2000, 5000, 15_000]

/** The longest a workout waits to open for its kept sets to land. */
const KEPT_SETS_WAIT_MS = 3000

/** The longest a set waits for the exercises that were just changed to be on this screen. */
const NEW_ROWS_WAIT_MS = 1000

type ExerciseId = Id<'exercises'>
type SetTap = { period: symbol | null; order: number }
type SessionId = Id<'gpp_workout_sessions'>

/** A template exercise as `gppWorkoutSessions.getById` returns it, scaled for this athlete. */
export interface SessionExercise extends LoadFields {
  exerciseId: ExerciseId
  sets: number
  reps: string
  restSeconds: number
  orderIndex: number
  tempo?: string
  notes?: string
  section?: string
  warmupPhase?: string
  equipmentSkipped?: boolean
  dropped?: boolean
  scaledSets?: number
  mostSets?: number
  scaledReps?: string
  scaledRestSeconds?: number
  percentOf1RM?: number
  rpeTarget?: { min: number; max: number }
  isBodyweight?: boolean
  exercise?: {
    name: string
    /** Names the exercise's live form demo, where it has one. */
    slug?: string
    instructions?: string
    equipment?: string[]
    tags?: string[]
  } | null
}

/** How finishing a workout came out. */
export type CompleteOutcome =
  /** The block's time is up: offer the check-in. `phase` is the block that ended. */
  { kind: 'reassessment'; phase: string | null } | { kind: 'failed' } | { kind: 'finished' }

/** How a finish the athlete stopped waiting for came out. */
export type BackgroundFinish = 'finished' | 'discarded' | 'sets-saved' | 'unsaved'

const NO_EXERCISES: SessionExercise[] = []

/** A saved order as a comparable key; '' for none. */
const orderKey = (order: readonly number[] | undefined) => (order ? order.join(',') : '')

/** Sets the athlete logged and sets they skipped, over the main exercises. */
export function setCounts(completions: readonly ExerciseCompletion[]): {
  completed: number
  skipped: number
} {
  let completed = 0
  let skipped = 0
  for (const completion of completions) {
    for (const set of completion.sets) {
      if (set.skipped) skipped += 1
      else if (set.completed) completed += 1
    }
  }
  return { completed, skipped }
}

/**
 * Everything the Execute route needs for one session: the session and its
 * clock, the warm-up sequence, the exercise queue, the set log with its
 * autosave, and pause, resume and finish. The route only draws and navigates.
 */
export function useWorkoutExecution(
  sessionId: string | undefined,
  {
    isTraining = () => true,
  }: {
    /** A lift is in front, and not the list or the edit screen: it isn't changed under the athlete. */
    isTraining?: () => boolean
  } = {}
) {
  const isTrainingRef = useRef(isTraining)
  isTrainingRef.current = isTraining
  const [isInitialized, setIsInitialized] = useState(false)
  // Set once the session is completed or paused, to stop saves and resumes
  const endedRef = useRef(false)
  // workout_started goes out at most once per session: set when this visit
  // has sent it, and at load when an earlier visit did
  const startTrackedRef = useRef(false)
  // Removing an open extra shifts indexes but preserves the logged objects.
  // Keep attribution off the wire and consult only sets in the actual save.
  const taps = useRef(new WeakMap<SetData, SetTap>())
  const tapOrder = useRef(0)
  const firstSetPeriod = useCallback((exercises: readonly { sets: readonly SetData[] }[] = []) => {
    let first: SetTap | undefined
    for (const exercise of exercises) {
      for (const set of exercise.sets) {
        const tap = taps.current.get(set)
        if (tap && (!first || tap.order < first.order)) first = tap
      }
    }
    return first?.period
  }, [])
  // The session opened past the warm-up or with a lift already logged or skipped
  const resumedRef = useRef(false)

  const session = useQuery(
    api.gppWorkoutSessions.getById,
    sessionId ? { sessionId: sessionId as SessionId } : 'skip'
  )
  const statusRef = useRef(session?.status)
  statusRef.current = session?.status
  const isOver = useCallback(() => statusRef.current === 'abandoned', [])
  // The last completed session of this workout, for comparison hints
  const lastCompletedSession = useQuery(
    api.gppWorkoutSessions.getLastCompletedSessionForTemplate,
    session?.templateId ? { templateId: session.templateId } : 'skip'
  )

  const updateProgress = useMutation(api.gppWorkoutSessions.updateProgress)
  const completeSession = useMutation(api.gppWorkoutSessions.completeSession)
  const pauseSession = useMutation(api.gppWorkoutSessions.pauseSession)
  const resumeSession = useMutation(api.gppWorkoutSessions.resumeSession)
  const markWorkoutStarted = useMutation(api.gppWorkoutSessions.markWorkoutStarted)

  const template = session?.template
  const liveExercises = template?.exercises as SessionExercise[] | undefined
  const rowsVersion = session?.rowsVersion ?? 0
  // The rows the log on screen is for. Rows changed since, here or on another
  // phone, wait until the log has moved onto them (`followRows`, below)
  const [inUse, setInUse] = useState<{ version: number; rows: SessionExercise[] } | null>(null)
  const rowsChanged = inUse !== null && inUse.version !== rowsVersion
  const sessionExercises = rowsChanged ? inUse.rows : liveExercises
  const templateExercises = sessionExercises ?? NO_EXERCISES

  const elapsedSecondsNow = useCallback(
    () => (session?.startedAt ? activeSeconds(session, Date.now()) : 0),
    [session]
  )

  const warmup = useWarmupSequence(templateExercises)
  const queue = useExerciseQueue(templateExercises)

  // Only the mutation that wrote the session's start marker sends the event.
  const trackStart = useCallback(
    (trigger: WorkoutStartTrigger, period: symbol | null | undefined) => {
      if (startTrackedRef.current || !template || !session) return
      startTrackedRef.current = true
      if (period === null || period !== analytics.capturePeriod) return
      try {
        analytics.trackWorkoutStarted({
          trigger,
          phase: template.phase,
          week: template.week,
          day: template.day,
          intensity: session.targetIntensity ?? 'Moderate',
          resumed: resumedRef.current,
        })
      } catch {
        // Telemetry mustn't turn a committed save into a failed Next or Exit.
        console.error('Failed to track workout start')
      }
    },
    [template, session]
  )

  const baseExercisesRef = useRef<ExerciseCompletion<ExerciseId>[] | undefined>(undefined)
  // The version of the rows the baseline is on
  const versionRef = useRef(0)
  const baseRowsRef = useRef<SessionExercise[]>(NO_EXERCISES)
  // The version at which a row last started over, by position
  const startedOverRef = useRef(new Map<number, number>())
  /** Lets the next write go: the log is on the rows this screen changed. */
  const onNewRowsRef = useRef(() => {})
  const conflictsRef = useRef(0)
  const [setConflictCount, setSetConflictCount] = useState(0)
  const enqueue = useCallback(
    <R>(send: () => Promise<R>) => inTurn(String(sessionId), send),
    [sessionId]
  )
  /** A log made on the rows of `version`, on the rows of now. A row that started over since keeps its own. */
  const onRowsNow = useCallback(
    (log: ExerciseCompletion<ExerciseId>[], version: number) =>
      version === versionRef.current
        ? log
        : (baseExercisesRef.current?.map((record, i) =>
            log[i] && (startedOverRef.current.get(i) ?? 0) <= version ? log[i] : record
          ) ?? log),
    []
  )
  // The sets the server may not have, kept on the phone in case the app is closed
  const userId = session?.userId as string | undefined
  const keptRef = useRef<KeptLog | null>(null)
  /** Logs sent since the baseline without an answer. The server may have them. */
  const sentRef = useRef<ExerciseCompletion[][]>([])
  /** How many of the logs that landed from elsewhere are in this screen's baseline. */
  const landedSeenRef = useRef(0)
  const takeLanded = useCallback(() => {
    const landed = landedOf(String(sessionId))
    for (const log of landed.slice(landedSeenRef.current)) {
      const base = baseExercisesRef.current
      if (base?.length !== baseRowsRef.current.length) break
      baseExercisesRef.current = takeKept(base, log, baseRowsRef.current).exercises
    }
    landedSeenRef.current = landed.length
  }, [sessionId])
  const forgetKept = useCallback(
    (log: KeptLog | null) => {
      if (!userId || !log) return
      if (keptRef.current === log) keptRef.current = null
      keptSets.forget(userId, log).catch(() => undefined)
    },
    [userId]
  )
  // Submit each snapshot against the last one this screen successfully wrote.
  // Keep other devices' sets out of that baseline: this screen didn't edit them.
  const writeLog = useCallback(
    <
      T extends { exercises?: ExerciseCompletion<ExerciseId>[] },
      R extends { success: boolean; notKept?: string[] },
    >(
      write: (args: T & { baseExercises?: ExerciseCompletion<ExerciseId>[] }) => Promise<R>,
      args: T
    ): Promise<R> => {
      const version = versionRef.current
      const kept = keptRef.current
      return enqueue(async () => {
        const id = String(sessionId)
        // With nothing ahead of it, it goes at once: the app may be about to close
        const ahead = whenSent(id)
        if (ahead) await ahead
        takeLanded()
        try {
          // The rows can change while it waits its turn, and again while it is on its way
          const sentOn = versionRef.current
          const sent = args.exercises && onRowsNow(args.exercises, version)
          const base = baseExercisesRef.current
          const request = write({ ...args, ...(sent && { exercises: sent }), baseExercises: base })
          if (sent) {
            sentRef.current = [...sentRef.current, sent]
            // Corrected while this one waited its turn: what is kept has to know that it is out now
            const newer = keptRef.current
            if (userId && newer && JSON.stringify(newer.exercises) !== JSON.stringify(sent)) {
              keptRef.current = { ...newer, base, sent: sentRef.current }
              keptSets.keep(userId, keptRef.current, newer).catch(() => undefined)
            }
          }
          const result = await (sent
            ? trackSending({ sessionId: id, exercises: sent, base }, request)
            : request)
          // This one is in the baseline as it is
          landedSeenRef.current = landedOf(id).length
          sentRef.current = []
          // `notKept`: another phone finished the workout first, and it took what still fits
          if (sent && (result?.success || result?.notKept)) {
            baseExercisesRef.current = onRowsNow(sent, sentOn)
            // The save before this one replaced it with a copy that knows what was out by then
            const now = keptRef.current
            const isThisOne =
              now &&
              (now.exercises === kept?.exercises ||
                JSON.stringify(now.exercises) === JSON.stringify(sent))
            forgetKept(isThisOne ? now : kept)
          }
          if (sessionId) tellNotKept(sessionId, result?.notKept)
          return result
        } catch (error) {
          // Refused, so it isn't there
          sentRef.current = sentRef.current.slice(0, -1)
          if (error instanceof ConvexError && error.data?.code === WORKOUT_SET_CONFLICT) {
            // What is kept stays: opened again, or from Today, the sets that fit are taken
            setSetConflictCount(++conflictsRef.current)
          }
          throw error
        }
      })
    },
    [enqueue, onRowsNow, forgetKept, takeLanded, sessionId, userId]
  )

  // The session's saved order as last seen, to tell a new one saved elsewhere
  const serverOrderKeyRef = useRef<string | null>(null)
  /** A move made here that is saved now: the session has it, or a newer one. */
  const orderSavedRef = useRef<readonly number[] | null>(null)
  const { acknowledge } = queue
  const onOrderSaved = useCallback(
    (order: readonly number[]) => {
      if (acknowledge(order)) orderSavedRef.current = order
    },
    [acknowledge]
  )

  const saveProgress = useCallback(
    async (progress: { exercises: ExerciseCompletion<ExerciseId>[]; exerciseOrder?: number[] }) => {
      if (!sessionId) return
      const firstPeriod = firstSetPeriod(progress.exercises)
      const saved = await writeLog(updateProgress, {
        sessionId: sessionId as SessionId,
        ...progress,
      })
      if (saved?.success && saved.claimedStart) trackStart('first_set_logged', firstPeriod)
    },
    [sessionId, updateProgress, trackStart, firstSetPeriod, writeLog]
  )

  const setRoom = (session && 'setRoom' in session ? session.setRoom : null) ?? null
  const setLog = useSetLog<ExerciseId>({
    templateExercises: sessionExercises,
    setRoom,
    order: queue.unsavedOrder,
    ready: isInitialized,
    endedRef,
    isOver,
    save: saveProgress,
    onOrderSaved,
  })

  // Load the queue, the set log and the warm-up from the session, once
  const { load: loadQueue } = queue
  const { load: loadSetLog } = setLog
  const { load: loadWarmup } = warmup
  // The sets an earlier visit left on this phone, before the server had them
  const [kept, setKept] = useState<KeptLog | null>()
  useEffect(() => {
    if (!userId || !keptSets.has(userId)) return
    let live = true
    void (async () => {
      // Already on its way from Today: what it brings belongs in the log this screen starts from
      await whenSentFromToday(String(sessionId), KEPT_SETS_WAIT_MS)
      const logs = await keptSets.read(userId)
      if (live) setKept(logs.find((log) => log.sessionId === sessionId) ?? null)
    })()
    return () => {
      live = false
    }
  }, [userId, sessionId])
  useEffect(() => {
    if (!session?.exercises || isInitialized) return
    if (userId && kept === undefined && keptSets.has(userId)) return
    const rows = session.template?.exercises as SessionExercise[] | undefined
    let log = session.exercises as ExerciseCompletion<ExerciseId>[]
    keptRef.current = kept ?? null
    // One still on its way isn't in what this screen starts from
    landedSeenRef.current = landedOf(String(sessionId)).length
    // One of an earlier visit can still be on its way, and what is kept be the next in line
    sentRef.current =
      kept && isSendingKept(String(sessionId)) ? [...(kept.sent ?? []), kept.exercises] : []
    if (kept && rows?.length === log.length) {
      const late = takeKept(log, kept, rows, session.status !== 'in_progress')
      log = late.exercises
      tellNotKept(kept.sessionId, late.notKept)
    }
    const start = startExecution(
      rows,
      log,
      session.exerciseOrder as number[] | undefined,
      session.workoutStartedAt !== undefined
    )
    baseExercisesRef.current = session.exercises
    versionRef.current = session.rowsVersion ?? 0
    baseRowsRef.current = rows ?? NO_EXERCISES
    setInUse({
      version: session.rowsVersion ?? 0,
      rows: rows ?? NO_EXERCISES,
    })
    loadSetLog(
      start.completions,
      start.warmup,
      'reservedSetCounts' in session ? session.reservedSetCounts : undefined
    )
    loadQueue(start.order, start.position)
    serverOrderKeyRef.current = orderKey(session.exerciseOrder as number[] | undefined)
    resumedRef.current = start.warmupDone
    // Started in an earlier visit (the marker is set, or a set is logged):
    // don't send workout_started again on a reload, a resume or a remount
    if (
      session.workoutStartedAt !== undefined ||
      start.completions.some((completion) =>
        completion.sets.some((set) => set.completed && !set.skipped)
      )
    ) {
      startTrackedRef.current = true
    }
    setIsInitialized(true)
    // Skip the warm-up when it was already done or skipped, or a lift has
    // something logged (a resume)
    loadWarmup(start.warmupDone)
  }, [session, sessionId, userId, kept, isInitialized, loadQueue, loadSetLog, loadWarmup])

  // From the first tap on, not from the save: the app can be closed in between
  const { lookAtPayload } = setLog
  const lookedAtRef = useRef('')
  useEffect(() => {
    if (!isInitialized || !userId || !sessionId) return
    const exercises = lookAtPayload()
    // The session changed and not this log. Kept again it could bring back a set taken out since
    const text = JSON.stringify(exercises)
    if (text === lookedAtRef.current) return
    lookedAtRef.current = text
    takeLanded()
    const base = baseExercisesRef.current
    const sent = sentRef.current
    if (!hasUnsaved(exercises, base, sent)) return forgetKept(keptRef.current)
    keptRef.current = { sessionId, exercises, base, ...(sent.length > 0 && { sent }) }
    keptSets.keep(userId, keptRef.current).catch(() => undefined)
  }, [isInitialized, userId, sessionId, lookAtPayload, forgetKept, takeLanded])

  // The phone doesn't lock mid-set or mid-rest: the screen stays on while the
  // workout screen is focused and the session runs. Not while it's paused (an
  // Exit on another device): a second phone left on the bench may lock.
  useKeepScreenAwake(session?.status === 'in_progress' && session.pausedAt === undefined)

  // While this screen is open and the session runs, the server knows it's
  // live. Its beats also retry a resume that was put off or failed.
  const resumeIfPausedRef = useRef<() => void>(() => {})
  const { isLive } = useSessionHeartbeat({
    session,
    endedRef,
    onPaused: () => resumeIfPausedRef.current(),
  })

  // Exit can save the first set before autosave runs. Observe the actual
  // write even when the pause times out locally and lands later.
  // Not when another phone had finished the workout: leaving it then is no pause
  const wasPausedRef = useRef(true)
  const savePause = useCallback(
    async (progress: Parameters<typeof pauseSession>[0]) => {
      const firstPeriod = firstSetPeriod(progress.exercises)
      const saved = await writeLog(pauseSession, progress)
      wasPausedRef.current = saved?.success !== false
      if (saved?.success && saved.claimedStart) trackStart('first_set_logged', firstPeriod)
      return saved
    },
    [pauseSession, trackStart, firstSetPeriod, writeLog]
  )

  const {
    pause,
    resumeIfPaused,
    claim: claimPause,
  } = usePauseResume({
    session,
    endedRef,
    cancelPendingSave: setLog.cancelPendingSave,
    scheduleSave: setLog.scheduleSave,
    pauseSession: savePause,
    resumeSession,
    canResume: isLive,
  })
  resumeIfPausedRef.current = resumeIfPaused

  // Saves send an order only when the athlete reordered here and no save has
  // acknowledged it yet. Otherwise the server's order stands: sending the
  // order this screen loaded with would undo one saved since (chat, another
  // device).
  const exerciseOrder =
    queue.unsavedOrder && queue.unsavedOrder.length > 0 ? [...queue.unsavedOrder] : undefined

  const markWarmupStart = useCallback(async () => {
    if (startTrackedRef.current || !session || !template) return
    try {
      const period = analytics.capturePeriod
      const result = await markWorkoutStarted({ sessionId: session._id })
      if (result?.marked) trackStart('warmup_completed', period)
      if (result?.alreadyStarted) startTrackedRef.current = true
    } catch {
      // A later save can still claim the start with the first logged set.
      console.error('Failed to mark the workout started')
    }
  }, [session, template, markWorkoutStarted, trackStart])

  /**
   * Skip persists in the warm-up sets. Leave the server's start marker
   * available for the first logged set, even after a pause or reload.
   */
  const { finish: finishWarmupSequence } = warmup
  const { finishWarmup: saveWarmupDone } = setLog
  const finishWarmup = useCallback(
    (result?: { skipped?: boolean }) => {
      // Acting on the workout here ends a pause from another device first
      claimPause()
      finishWarmupSequence()
      const skipped = result?.skipped ?? true
      if (!skipped) void markWarmupStart()
      void saveWarmupDone(skipped)
    },
    [finishWarmupSequence, saveWarmupDone, markWarmupStart, claimPause]
  )

  /** The slot in the set log for a position in the athlete's order. */
  const completionAt = useCallback(
    (position: number): ExerciseCompletion<ExerciseId> | undefined => {
      const slot = completionSlotAt(queue.order, templateExercises, position)
      return slot === undefined ? undefined : setLog.completions[slot]
    },
    [queue.order, templateExercises, setLog.completions]
  )

  /**
   * Leaving a lift (Next, a swipe, a jump from the drawer) drops the sets the
   * athlete added to the others and didn't log, so an added set never leaves
   * a lift Partial. The lift in hand keeps its added set.
   */
  const { dropExtras } = setLog
  /** The exercises are about to change: an added set nobody logged isn't one of a row's sets. */
  const dropAddedSets = useCallback(() => dropExtras(), [dropExtras])
  const currentSlot = completionSlotAt(queue.order, templateExercises, queue.position)
  useEffect(() => {
    if (isInitialized) dropExtras(currentSlot)
  }, [isInitialized, currentSlot, dropExtras])

  // Moving to another lift (a swipe, the drawer) or reordering them is the
  // athlete acting here too: it ends a pause from another device. The value
  // the session loaded with is not a move.
  const queueKey = `${queue.position}:${queue.order.join(',')}`
  const queueKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (!isInitialized) return
    if (queueKeyRef.current === null || queueKeyRef.current === queueKey) {
      queueKeyRef.current = queueKey
      return
    }
    queueKeyRef.current = queueKey
    claimPause()
  }, [isInitialized, queueKey, claimPause])

  // The rows changed, here or on another phone. The log, the baseline of its
  // saves and the queue move onto the new rows together, in one step
  const { currentPayload: payloadNow, reload: reloadSetLog } = setLog
  const { replace: replaceQueue, unsavedOrder } = queue
  useEffect(() => {
    if (!isInitialized || !rowsChanged || !liveExercises || !session || endedRef.current) return
    // Over: there is nothing left to do on the new rows, and the last save says what they can't take
    if (session.status !== 'in_progress') return
    const { log, base, fresh, reopened, lost } = followRows({
      log: payloadNow(),
      base: baseExercisesRef.current,
      stored: session.exercises as ExerciseCompletion<ExerciseId>[],
      was: inUse.rows,
      now: liveExercises,
    })
    // The athlete is told, as when a save meets another phone's set
    if (lost) setSetConflictCount(++conflictsRef.current)
    baseExercisesRef.current = base
    versionRef.current = rowsVersion
    baseRowsRef.current = liveExercises
    for (const position of fresh) startedOverRef.current.set(position, rowsVersion)
    onNewRowsRef.current()
    const start = startExecution(liveExercises, log, undefined)
    reloadSetLog(
      liveExercises,
      start.completions,
      start.warmup,
      mainTemplateIndices(liveExercises).map((index) => log[index].sets.length)
    )
    const order = session.exerciseOrder as number[] | undefined
    replaceQueue(
      unsavedOrder
        ? mergeExerciseOrder(unsavedOrder, order, liveExercises)
        : normalizeExerciseOrder(order, liveExercises),
      reopened,
      isTrainingRef.current(),
      liveExercises.flatMap((row, index) => (row.equipmentSkipped ? [index] : []))
    )
    serverOrderKeyRef.current = orderKey(session.exerciseOrder as number[] | undefined)
    // Not a move by the athlete
    queueKeyRef.current = null
    setInUse({ version: rowsVersion, rows: liveExercises })
  }, [
    isInitialized,
    rowsChanged,
    liveExercises,
    session,
    inUse,
    rowsVersion,
    payloadNow,
    reloadSetLog,
    replaceQueue,
    unsavedOrder,
  ])

  // An order saved elsewhere while this screen is open (chat, another device)
  // is taken here, keeping the lift in hand and every logged set. Not a move
  // by the athlete here, so it neither ends a pause nor saves. A reorder made
  // here and still waiting for its save wins: that save writes it, and once it
  // has, this looks again (`unsavedOrder`).
  const serverOrder = session?.exerciseOrder as number[] | undefined
  const serverOrderKey = orderKey(serverOrder)
  const { adopt: adoptOrder } = queue
  useEffect(() => {
    if (!isInitialized || endedRef.current || !sessionExercises || rowsChanged) return
    // Compared with what this phone saved: moved back on another one, the order is the one from
    // before, as if nothing changed
    if (orderSavedRef.current) {
      serverOrderKeyRef.current = orderKey(orderSavedRef.current)
      orderSavedRef.current = null
    }
    if (serverOrderKeyRef.current === serverOrderKey) return
    serverOrderKeyRef.current = serverOrderKey
    if (serverOrder === undefined) return
    if (adoptOrder(normalizeExerciseOrder(serverOrder, sessionExercises))) {
      // The adopted queue is the new baseline, not an athlete's move
      queueKeyRef.current = null
    }
  }, [
    isInitialized,
    session,
    serverOrder,
    serverOrderKey,
    sessionExercises,
    rowsChanged,
    adoptOrder,
    unsavedOrder,
  ])

  /** "+ Add set": one more open set on the exercise in hand. */
  const { addSet: appendSetTo } = setLog
  const addSet = useCallback(
    (set: SetData) => {
      claimPause()
      appendSetTo(currentSlot, set)
    },
    [appendSetTo, currentSlot, claimPause]
  )

  /** Write one set of the exercise in hand. */
  const { logSet } = setLog
  const updateSet = useCallback(
    (setIndex: number, data: SetData) => {
      // A set logged, edited, skipped or un-logged here: the athlete is on
      // this device, so a pause (an Exit elsewhere) ends before the save
      claimPause()
      const slot = completionSlotAt(queue.order, templateExercises, queue.position)
      if (!startTrackedRef.current && slot !== undefined && data.completed && !data.skipped) {
        const previous = setLog.completions[slot]?.sets[setIndex]
        const tap = previous && taps.current.get(previous)
        const logged = { ...data }
        taps.current.set(
          logged,
          tap ?? { period: analytics.capturePeriod, order: tapOrder.current++ }
        )
        logSet(slot, setIndex, logged)
      } else {
        logSet(slot, setIndex, data)
      }
    },
    [logSet, setLog.completions, queue.order, queue.position, templateExercises, claimPause]
  )

  /**
   * Move to the next exercise and save on the way. The move doesn't wait for
   * the save: the sets stay in the log, which keeps trying until they land.
   * False at the last exercise, where the athlete finishes the workout instead.
   */
  const { currentPayload, cancelPendingSave, saveNow } = setLog
  const { stepForward } = queue
  const next = useCallback((): boolean => {
    if (endedRef.current) return false
    claimPause()
    void saveNow()
    return stepForward()
  }, [saveNow, stepForward, claimPause])

  const { completions } = setLog

  // ── Changing the exercises ───────────────────────────────────────────────

  /** How far each row is, by its position in the session. */
  const marks = useMemo(() => {
    const mains = mainTemplateIndices(templateExercises)
    return Object.fromEntries(
      completions.flatMap((completion, slot) => {
        const index = mains[slot]
        return index === undefined || isSkippedAtStart(templateExercises[index], completion)
          ? []
          : [[rowId(index), setMarks(completion.sets)] as const]
      })
    )
  }, [completions, templateExercises])

  const currentRow =
    currentSlot === undefined ? undefined : mainTemplateIndices(templateExercises)[currentSlot]

  /**
   * Saves a change to the rows. What is logged here goes first, so the server
   * checks the change against it. `false`: the rows or the log changed on
   * another phone since. Rejects when it didn't get through.
   */
  const saveRows = useMutation(api.sessionEdits.save)
  const changeRows = useCallback(
    async (hand: Hand, version: number): Promise<boolean> => {
      claimPause()
      void saveNow()
      return new Promise((resolve, reject) => {
        void enqueue(async () => {
          const { saved } = await saveRows({
            sessionId: sessionId as SessionId,
            rowsVersion: version,
            hand: hand as Parameters<typeof saveRows>[0]['hand'],
          })
          resolve(saved)
          if (!saved || versionRef.current > version) return
          // A set logged meanwhile goes after the log is on the new rows, or it looks like a conflict
          await new Promise<void>((go) => {
            onNewRowsRef.current = go
            setTimeout(go, NEW_ROWS_WAIT_MS)
          })
        }).catch(reject)
      })
    },
    [claimPause, saveNow, enqueue, saveRows, sessionId]
  )

  /** "Skip remaining sets": every set of a row that is still open. What is logged stays. */
  const skipRest = useCallback(
    (id: string) => {
      const slot = mainTemplateIndices(templateExercises).findIndex((index) => rowId(index) === id)
      const open = completions[slot]?.sets ?? []
      claimPause()
      open.forEach((set, index) => {
        if (!set.completed && !set.skipped) logSet(slot, index, skippedSet(set))
      })
    },
    [templateExercises, completions, claimPause, logSet]
  )

  const [localSave, setLocalSave] = useState<'saving' | 'saved' | 'failed'>('saving')
  const [savedCompletions, setSavedCompletions] = useState<ExerciseCompletion<ExerciseId>[]>()
  const runCompletion = useCallback(async (): Promise<CompleteOutcome> => {
    cancelPendingSave()
    const durationSeconds = elapsedSecondsNow()
    let outcome: CompleteOutcome = { kind: 'failed' }
    try {
      const period = analytics.capturePeriod
      const exercises = currentPayload()
      const firstPeriod = firstSetPeriod(exercises)
      const saved = await writeLog(completeSession, {
        sessionId: sessionId as SessionId,
        exercises,
        exerciseOrder,
      })
      if (!saved?.success) return outcome
      outcome = saved.triggerReassessment
        ? { kind: 'reassessment', phase: saved.completedPhase ?? null }
        : { kind: 'finished' }
      if (saved.claimedStart) trackStart('first_set_logged', firstPeriod)
      const savedLog = startExecution(
        sessionExercises,
        saved.exercises ?? exercises,
        undefined
      ).completions
      setSavedCompletions(savedLog)
      const counts = setCounts(savedLog)

      if (template && session && period !== null && period === analytics.capturePeriod) {
        analytics.trackWorkoutCompleted({
          phase: template.phase,
          week: template.week,
          day: template.day,
          intensity: session.targetIntensity ?? 'Moderate',
          duration_seconds: saved?.totalDurationSeconds ?? durationSeconds,
          sets_completed: counts.completed,
          sets_skipped: counts.skipped,
          triggers_reassessment: outcome.kind === 'reassessment',
        })
      }
    } catch {
      console.error('Failed to complete workout')
    }
    return outcome
  }, [
    cancelPendingSave,
    elapsedSecondsNow,
    completeSession,
    firstSetPeriod,
    trackStart,
    sessionId,
    currentPayload,
    exerciseOrder,
    session,
    template,
    sessionExercises,
    writeLog,
  ])

  // The summary and Done share one save, including its check-in result. Keep
  // autosaves stopped even if the athlete needs to retry on the summary.
  const completionRef = useRef<Promise<CompleteOutcome> | 'retry' | null>(null)
  const sessionCompleted = session?.status === 'completed'
  const saveState: FinishSaveState =
    localSave === 'failed' && sessionCompleted ? 'alreadyCompleted' : localSave
  const complete = useCallback((): Promise<CompleteOutcome> => {
    const previous = completionRef.current
    // The subscription can confirm our own write before the program returns
    // its check-in result. Always join that attempt first.
    if (previous && previous !== 'retry') return previous
    if (sessionCompleted || (!previous && endedRef.current)) {
      return Promise.resolve({ kind: 'finished' })
    }

    claimPause()
    endedRef.current = true
    setLocalSave('saving')
    const attempt = runCompletion().then((outcome) => {
      if (outcome.kind === 'failed') completionRef.current = 'retry'
      setLocalSave(outcome.kind === 'failed' ? 'failed' : 'saved')
      return outcome
    })
    completionRef.current = attempt
    if (sessionId) trackSessionEnding(sessionId, 'finishing', attempt)
    return attempt
  }, [runCompletion, claimPause, sessionCompleted, sessionId])

  // What the finish celebrates is asked for as the workout opens: it is about
  // the time before it, and the end may be quick or have no signal. Once, because
  // a live query would read the athlete's whole history again after every set,
  // and again only if its exercises change, or it moves to another week's slot,
  // which a swap in the chat assistant can do. An answer that comes too late isn't waited for.
  const convex = useConvex()
  const [beforeFinish, setBeforeFinish] = useState<BeforeFinish | null>(null)
  const isOpen = isInitialized && session?.status === 'in_progress'
  const slotKey = session?.scalingSnapshot?.slotKey
  useEffect(() => {
    if (!isOpen) return
    let live = true
    setBeforeFinish(null)
    convex.query(api.workoutFinish.getBeforeFinish, { sessionId: sessionId as SessionId }).then(
      (before) => {
        if (live) setBeforeFinish(before)
      },
      () => {}
    )
    return () => {
      live = false
    }
  }, [convex, isOpen, sessionId, slotKey, rowsVersion])

  /** The session's status now, for when this screen and its subscription are gone. */
  const readStatus = useCallback(async () => {
    try {
      const now = await convex.query(api.gppWorkoutSessions.getById, {
        sessionId: sessionId as SessionId,
      })
      return now?.status
    } catch {
      return undefined
    }
  }, [convex, sessionId])

  /**
   * The athlete left the summary with its save still going. If that save then
   * fails, the sets logged just before it exist only here, and Resume would
   * load a log without them: save them with a pause, as Exit does, so the clock
   * stops too, unless the workout ended on another device. Today holds Resume
   * until this settles.
   */
  const finishInBackground = useCallback((): Promise<BackgroundFinish> => {
    const work = (async (): Promise<BackgroundFinish> => {
      const outcome = await complete()
      if (outcome.kind !== 'failed') return 'finished'
      for (const wait of KEEP_SETS_WAITS_MS) {
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
        const status = await readStatus()
        if (status === 'completed') return 'finished'
        if (status === 'abandoned') return 'discarded'
        try {
          await savePause({
            sessionId: sessionId as SessionId,
            exercises: currentPayload(),
            exerciseOrder,
          })
          return 'sets-saved'
        } catch (error) {
          if (isConflict(error)) break
        }
      }
      return 'unsaved'
    })()
    if (sessionId) trackSessionEnding(sessionId, 'finishing', work)
    return work
  }, [complete, readStatus, savePause, currentPayload, exerciseOrder, sessionId])

  /**
   * Exit: pause the session with what is logged. The caller navigates after.
   * workout_paused goes out only when the pause saved: a failed one keeps
   * the athlete on the workout, so nothing was paused. Leaving the warm-up
   * passes `track: false`. Skip followed by Exit before a logged set also
   * has no matching workout_started.
   */
  const pauseAndExit = useCallback(
    async ({ track = true }: { track?: boolean } = {}) => {
      const conflictsBeforePause = conflictsRef.current
      const elapsedSeconds = elapsedSecondsNow()
      const setsCompleted = setCounts(completions).completed
      const period = analytics.capturePeriod
      const paused = await pause({
        sessionId: sessionId as SessionId,
        exercises: currentPayload(),
        exerciseOrder,
      })
      if (
        paused &&
        wasPausedRef.current &&
        track &&
        template &&
        period !== null &&
        period === analytics.capturePeriod &&
        (startTrackedRef.current || setsCompleted > 0)
      ) {
        analytics.trackWorkoutPaused({
          phase: template.phase,
          week: template.week,
          day: template.day,
          elapsed_seconds: elapsedSeconds,
          sets_completed: setsCompleted,
        })
      }
      if (paused) return 'paused'
      return conflictsRef.current === conflictsBeforePause ? 'failed' : 'conflict'
    },
    [pause, elapsedSecondsNow, completions, sessionId, currentPayload, exerciseOrder, template]
  )

  /**
   * Leaving before the session has loaded: stop its clock, which started with the session.
   * It sends no set log, since this screen hasn't read one, so the saved sets stand. The
   * athlete doesn't wait for it, and the session doesn't resume when it loads after this.
   */
  const pauseUnloaded = useCallback(() => {
    if (!sessionId || session === null || session?.status === 'completed') return
    endedRef.current = true
    pauseInBackground(sessionId, () => pauseSession({ sessionId: sessionId as SessionId }))
  }, [sessionId, session, pauseSession])

  const currentExercise = queue.current
  const previousSets = useMemo(
    () => previousSetsFor(lastCompletedSession?.exercises, currentExercise?.exerciseId),
    [lastCompletedSession, currentExercise]
  )

  return {
    /** `undefined` while loading, `null` when there is no such session. */
    session,
    template,
    lastCompletedSession,
    isInitialized,
    /** Compute active workout seconds on demand (for the summary). Execute's header has its own live clock. */
    elapsedSecondsNow,
    warmup: { ...warmup, finish: finishWarmup },
    queue,
    /** One completion per main exercise, in template order. */
    completions: setLog.completions,
    /** Saves keep failing: the latest sets are only on this device. */
    saveFailing: setLog.saveFailing,
    savedCompletions,
    setConflictCount,
    completionAt,
    currentExercise,
    currentCompletion: completionAt(queue.position),
    previousSets,
    totals: sessionTotals(setLog.completions),
    /** What was true before this workout, for its finish. Null while it isn't known. */
    beforeFinish,
    updateSet,
    addSet,
    /** Whether "+ Add set" has room: null for no limit of the day's own. */
    setsLeftToday: setsLeftToday(setLog.completions, setLog.prescribed, setRoom),
    /** Its exercises can be changed. Older sessions have no rows of their own. */
    canChangeRows: !!session && 'canChangeRows' in session && session.canChangeRows === true,
    marks,
    dropAddedSets,
    /** The rows the set log is for, in the session's order. */
    rows: templateExercises,
    /** The row in hand, by the same name. */
    currentRowId: currentRow === undefined ? undefined : rowId(currentRow),
    changeRows,
    skipRest,
    next,
    complete,
    finishInBackground,
    saveState,
    pauseAndExit,
    pauseUnloaded,
  }
}
