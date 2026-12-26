import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Platform, Vibration } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { useLiveDemo } from '../components/exercise-figure/figureSwitch'
import type { WorkoutReportContext } from '../lib/feedbackReportContext'
import { nextExecuteStage, type ExecuteEvent, type ExecuteStage } from '../lib/executeStage'
import { FINISH_GUARD_MS } from '../lib/finishGuard'
import { shouldRestAfter } from '../lib/restTimer'
import { nextSetIndex } from '../lib/workout'
import { PHASES } from '../lib/phase'
import { phaseWord } from '../lib/sportScreen'
import { DEFAULT_SPORT, resolveSportSlug, type Sport } from '../lib/sportTokens'
import { completionSlotAt, withoutUnloggedExtras, type SetData } from '../lib/workoutExecution'
import {
  WARMUP_QUEUE_ID,
  addedSet,
  editedSet,
  asksReps,
  executeData,
  executeQueueData,
  exerciseDetailData,
  finishData,
  finishLift,
  plannedSets,
  quickLog,
  setEditData,
  sheetLoggedSet,
  sheetLogsSet,
  skippedSet,
  unloggedSet,
  type FinishData,
} from '../lib/workoutScreens'
import { chooseFinish } from '../lib/finish/choose'
import { useRowsEditing } from './useRowsEditing'
import { useRestTimer } from './useRestTimer'
import { useWorkoutExecution, type SessionExercise } from './useWorkoutExecution'
import type { Phase } from '../types'
import {
  FINISH_FAILED_DISCARDED,
  FINISH_FAILED_LATER,
  FINISH_FAILED_SETS_UNSAVED,
  FINISH_FAILED_LATER_TITLE,
} from '../lib/saveMessages'
import { tellAthlete } from '../lib/tellAthlete'
import { useOfflineLine } from './useOffline'
import { useSlow } from './useSlow'
import { lockedSetupLabel } from '../lib/trainingEquipment'

export const PAUSE_FAILED_TITLE = "Couldn't pause"
export const PAUSE_FAILED_MESSAGE = 'Your sets are still here. Check your connection and try again.'

const FINISH_FAILURES = {
  discarded: FINISH_FAILED_DISCARDED,
  'sets-saved': FINISH_FAILED_LATER,
  unsaved: FINISH_FAILED_SETS_UNSAVED,
}

/** What the summary keeps from the moment the athlete finished. */
type FrozenFinish = Parameters<typeof finishData>[0]

/** Where the Execute route can send the athlete. The route owns the router. */
export interface ExecuteNavigation {
  toToday: () => void
  toCheckIn: () => void
  /** Back to the detail of the workout this session is for. */
  toWorkout: (templateId: string) => void
}

function tap() {
  if (Platform.OS !== 'web') Vibration.vibrate(10)
}

/**
 * The adapter between a workout session and the Execute screens: it turns
 * `useWorkoutExecution` into the props `ExecuteScreen` and `FinishScreen`
 * take, and holds what is open on top of the logger.
 */
export function useExecuteScreen(
  sessionId: string | undefined,
  navigation: ExecuteNavigation,
  /** The route still shows its loading screen, whatever this session reads (the sport is unknown). */
  { covered = false, sport = DEFAULT_SPORT }: { covered?: boolean; sport?: Sport | string } = {}
) {
  // Read by presses too, so a second one in the same frame sees the first
  const stageRef = useRef<ExecuteStage>('lift')
  const execution = useWorkoutExecution(sessionId, {
    isTraining: () => stageRef.current !== 'queue' && stageRef.current !== 'edit',
  })
  const {
    session,
    template,
    queue,
    warmup,
    completionAt,
    updateSet,
    elapsedSecondsNow,
    complete,
    beforeFinish,
    rows,
  } = execution
  const rest = useRestTimer()
  const { start: startRest, skip: endRest } = rest

  const [stage, setStage] = useState<ExecuteStage>('lift')
  /** Move to the stage an event leads to. False when this stage doesn't take it. */
  const send = useCallback((event: ExecuteEvent): boolean => {
    const next = nextExecuteStage(stageRef.current, event)
    if (next === stageRef.current) return false
    stageRef.current = next
    setStage(next)
    return true
  }, [])
  const leaving = stage === 'leaving'
  // The sheet keeps its last set while it closes
  const lastEditedSetRef = useRef(0)
  // The finish summary: the sets and the time are frozen at the moment the
  // athlete finished, so completion writes don't change it under the athlete
  const [frozen, setFrozen] = useState<(FrozenFinish & { slots: (number | undefined)[] }) | null>(
    null
  )
  const [completing, setCompleting] = useState(false)
  const completingRef = useRef(false)
  // Set once the block's time is up: `null` when the phase isn't known
  const [checkInPhase, setCheckInPhase] = useState<string | null | undefined>(undefined)

  const exercises = queue.exercises as SessionExercise[]
  const exercise = execution.currentExercise as SessionExercise | undefined
  const sets = useMemo<readonly SetData[]>(
    () => execution.currentCompletion?.sets ?? [],
    [execution.currentCompletion]
  )
  // The set sheet is about one set of one lift. Another lift in hand, or fewer sets, closes it
  const liftInHand = `${execution.currentRowId}:${exercise?.exerciseId}`
  const [opened, setOpened] = useState<{ lift: string; set: number } | null>(null)
  const isOpenSet = opened?.lift === liftInHand && opened.set < sets.length
  if (opened && !isOpenSet) setOpened(null)
  const editingSet = isOpenSet ? opened.set : null
  const closeSet = useCallback(() => setOpened(null), [])
  const hasWarmup = warmup.steps.length > 0

  const closeOverlay = useCallback(() => void send('close'), [send])

  /** The set the rest follows: the last one logged. */
  const restSetRef = useRef(0)
  /** Rest after a set, unless it was the exercise's last. */
  const restAfter = useCallback(
    (setIndex: number, setsAfter: readonly SetData[]) => {
      restSetRef.current = setIndex
      const seconds = exercise?.scaledRestSeconds ?? exercise?.restSeconds
      if (seconds && shouldRestAfter(setsAfter, seconds)) startRest(seconds)
      else endRest()
    },
    [exercise, startRest, endRest]
  )

  // Completion already writes the full log and order. Freeze the same render
  // immediately, with no progress request leaving the editor open in between.
  const showSummary = useCallback(() => {
    if (!template) return
    // An added set left unlogged isn't part of the workout (the save drops it too)
    const completions = exercises.map((exercise, position) => {
      const completion = completionAt(position)
      return completion && withoutUnloggedExtras(completion, exercise.scaledSets ?? exercise.sets)
    })
    setFrozen({
      // Which picture plays is settled here, so nothing that lands later switches it
      kind: chooseFinish(
        beforeFinish,
        finishLift(exercises, completions, beforeFinish),
        resolveSportSlug(sport)
      ),
      before: beforeFinish,
      workoutName: template.name,
      elapsedSeconds: elapsedSecondsNow(),
      exercises,
      completions,
      slots: exercises.map((_, position) => completionSlotAt(queue.order, rows, position)),
    })
    void complete()
  }, [
    template,
    complete,
    elapsedSecondsNow,
    exercises,
    completionAt,
    beforeFinish,
    sport,
    queue.order,
    rows,
  ])

  const { savedCompletions, setConflictCount } = execution
  const summary = useMemo<FinishData | null>(
    () =>
      frozen
        ? finishData({
            ...frozen,
            completions: savedCompletions
              ? frozen.slots.map((slot) =>
                  slot === undefined ? undefined : savedCompletions[slot]
                )
              : frozen.completions,
          })
        : null,
    [frozen, savedCompletions]
  )

  const shownConflict = useRef(0)
  useEffect(() => {
    if (shownConflict.current === setConflictCount) return
    shownConflict.current = setConflictCount
    const title = 'Workout changed on another device'
    const message =
      'Return to Today and resume to load the saved sets. Sets you logged here are added where they still fit.'
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`))
        navigation.toToday()
    } else {
      Alert.alert(title, message, [
        { text: 'Stay here', style: 'cancel' },
        { text: 'Go to Today', onPress: navigation.toToday },
      ])
    }
  }, [setConflictCount, navigation])

  /** A change to the exercises is still saving, and Finish hasn't shown it yet. */
  const changeToShow = useRef(false)
  const { next } = execution
  const goNext = useCallback(() => {
    // Also the second of two quick presses, when the first one opened something
    if (stageRef.current !== 'lift') return
    endRest()
    if (queue.isLast) {
      // It may add an exercise: show it once, still saving, before the workout ends without it.
      // Going back and pressing Finish again ends it, so no signal never traps the athlete.
      if (changeToShow.current && send('openEdit')) {
        changeToShow.current = false
        return
      }
      showSummary()
      return
    }
    next()
  }, [endRest, queue.isLast, showSummary, next, send])

  const editSet = useCallback(
    (setIndex: number) => {
      lastEditedSetRef.current = setIndex
      setOpened({ lift: liftInHand, set: setIndex })
    },
    [liftInHand]
  )

  /** The filled button: log the set in hand, or move on once every set is logged. */
  const lastLoggedAt = useRef(0)
  const onPrimary = useCallback(() => {
    if (!exercise || stageRef.current === 'leaving') return
    const entry = quickLog(sets, exercise)
    if (entry && asksReps(sets, exercise)) {
      editSet(entry.setIndex)
      return
    }
    if (!entry) {
      if (queue.isLast && Date.now() - lastLoggedAt.current < FINISH_GUARD_MS) return
      goNext()
      return
    }
    tap()
    lastLoggedAt.current = Date.now()
    updateSet(entry.setIndex, entry.data)
    restAfter(
      entry.setIndex,
      sets.map((set, index) => (index === entry.setIndex ? entry.data : set))
    )
  }, [exercise, sets, queue.isLast, goNext, updateSet, restAfter, editSet])

  /** "+ Add set": one more set like the last, which becomes the set in hand. */
  const { addSet } = execution
  const onAddSet = useCallback(() => {
    if (!exercise) return
    tap()
    addSet(addedSet(sets, exercise))
  }, [exercise, sets, addSet])

  /**
   * Plan a set not logged yet: its reps, load and RPE (and the sets after it
   * planned at the same load) without logging it or starting the rest. Log
   * Set logs it.
   */
  const planEdit = useCallback(
    (edit: { reps: number; load: number; rpe: number | null }) => {
      const setIndex = editingSet
      if (setIndex === null) return
      const planned = plannedSets(sets, setIndex, edit, exercise?.targetWeight)
      planned.forEach((set, index) => {
        if (set !== sets[index]) updateSet(index, set)
      })
      closeSet()
    },
    [editingSet, sets, updateSet, exercise, closeSet]
  )

  /** The sheet's button: correct a logged set, log the set in hand, or plan a later one. */
  const saveEdit = useCallback(
    (edit: { reps: number; load: number; rpe: number | null }) => {
      const setIndex = editingSet
      if (setIndex === null) return
      const previous = sets[setIndex]
      if (previous?.completed && !previous.skipped) {
        // A logged set: Save corrects what was logged
        updateSet(setIndex, editedSet(previous, edit))
      } else if (sheetLogsSet(sets, setIndex)) {
        // The set in hand: Log Set logs it as entered, and the rest starts as
        // it does after the main button
        const logged = sheetLoggedSet(previous, edit)
        tap()
        updateSet(setIndex, logged)
        restAfter(
          setIndex,
          sets.map((set, index) => (index === setIndex ? logged : set))
        )
      } else {
        planEdit(edit)
        return
      }
      closeSet()
    },
    [editingSet, sets, updateSet, restAfter, planEdit, closeSet]
  )

  const unlogEdit = useCallback(() => {
    const setIndex = editingSet
    if (setIndex === null) return
    updateSet(setIndex, unloggedSet(sets[setIndex]))
    // A rest goes with its set; un-logging an earlier one leaves it counting
    if (setIndex === restSetRef.current) endRest()
    closeSet()
  }, [editingSet, sets, updateSet, endRest, closeSet])

  const skipEdit = useCallback(() => {
    const setIndex = editingSet
    if (setIndex === null) return
    const data = skippedSet(sets[setIndex])
    updateSet(setIndex, data)
    endRest()
    closeSet()
  }, [editingSet, sets, updateSet, endRest, closeSet])

  const queueData = useMemo(
    () =>
      executeQueueData({
        exercises,
        position: queue.position,
        completions: exercises.map((_, position) => completionAt(position)),
        hasWarmup,
      }),
    [exercises, queue.position, completionAt, hasWarmup]
  )

  const { currentRowId, skipRest, dropAddedSets } = execution
  const rowsEditing = useRowsEditing({
    sessionId,
    isShown: stage === 'edit',
    marks: execution.marks,
    changeRows: execution.changeRows,
    skipRest: useCallback(
      (id: string) => {
        skipRest(id)
        if (id === currentRowId) endRest()
      },
      [skipRest, currentRowId, endRest]
    ),
    onClose: closeOverlay,
  })
  const { onBack: leaveRowsEditing, open: openRowsEditing } = rowsEditing
  const isSavingRows = rowsEditing.state.is === 'saving'
  useEffect(() => {
    changeToShow.current = isSavingRows
  }, [isSavingRows])

  const { goTo, reorder: reorderQueue } = queue
  const onJump = useCallback(
    (id: string) => {
      closeOverlay()
      if (id === WARMUP_QUEUE_ID) return
      const position = queueData.entries.findIndex((entry) => entry.id === id) - (hasWarmup ? 1 : 0)
      if (position < 0 || position === queue.position) return
      endRest()
      goTo(position)
    },
    [closeOverlay, queueData, hasWarmup, queue.position, endRest, goTo]
  )

  /** The finger drag on Execute: one lift back or on, without logging what is left. */
  const { stepBack, stepForward } = queue
  const onPreviousLift = useCallback(() => {
    if (!stepBack()) return
    tap()
    endRest()
  }, [stepBack, endRest])
  const onNextLift = useCallback(() => {
    if (!stepForward()) return
    tap()
    endRest()
  }, [stepForward, endRest])

  const onReorderUpcoming = useCallback(
    (fromUpcomingIndex: number, toUpcomingIndex: number) => {
      const base = queue.position + 1
      reorderQueue(base + fromUpcomingIndex, base + toUpcomingIndex)
    },
    [queue.position, reorderQueue]
  )

  /** Exit pauses: the logged sets are saved and Today offers Resume. */
  const { pauseAndExit, pauseUnloaded } = execution
  /**
   * The pause didn't save, so leaving would lose the sets not yet saved. Stay
   * on the workout and say so; saving has started again.
   */
  const stayAfterFailedPause = useCallback(
    (outcome: 'failed' | 'conflict') => {
      send('stay')
      if (outcome === 'failed') tellAthlete(PAUSE_FAILED_TITLE, PAUSE_FAILED_MESSAGE)
    },
    [send]
  )
  const onPauseAndExit = useCallback(async () => {
    if (!send('leave')) return
    const outcome = await pauseAndExit()
    if (outcome !== 'paused') return stayAfterFailedPause(outcome)
    navigation.toToday()
  }, [send, pauseAndExit, navigation, stayAfterFailedPause])

  /**
   * Back before the first lift (the warm-up, or a workout with no lifts):
   * pause, so the clock stops while the athlete is away, then back to the
   * workout. Leaving without the pause kept the session running, and its
   * duration counted every day until it was finished.
   */
  const templateId = session?.templateId
  const onLeaveToWorkout = useCallback(async () => {
    if (!send('leave')) return
    const outcome = await pauseAndExit({ track: false })
    if (outcome !== 'paused') return stayAfterFailedPause(outcome)
    if (templateId) navigation.toWorkout(String(templateId))
    else navigation.toToday()
  }, [send, pauseAndExit, templateId, navigation, stayAfterFailedPause])

  /** The warm-up can still be tapped while Back pauses: its end would be lost. */
  const { finish: finishWarmup } = warmup
  const onWarmupDone = useCallback<typeof finishWarmup>(
    (result) => {
      if (stageRef.current !== 'leaving') finishWarmup(result)
    },
    [finishWarmup]
  )

  /**
   * Done on the summary: wait for the completion the summary started (or
   * try it again if that save failed), then go to Today, or offer the
   * check-in when the block's time is up. Once the save is slow, Done stops
   * waiting and goes to Today: the same save carries on, and Today says so.
   */
  const { saveState, finishInBackground } = execution
  const offline = useOfflineLine()
  const finishSlow = useSlow(frozen !== null && saveState === 'saving')
  const leftSummary = useRef(false)
  const onDone = useCallback(async () => {
    if (leftSummary.current) return
    if (finishSlow) {
      leftSummary.current = true
      void finishInBackground().then((outcome) => {
        if (outcome === 'finished') return
        tellAthlete(FINISH_FAILED_LATER_TITLE, FINISH_FAILURES[outcome])
      })
      navigation.toToday()
      return
    }
    if (completing || completingRef.current) return
    completingRef.current = true
    setCompleting(true)
    const outcome = await complete()
    if (leftSummary.current) return
    if (outcome.kind !== 'finished') {
      if (outcome.kind === 'reassessment') setCheckInPhase(outcome.phase)
      setCompleting(false)
      completingRef.current = false
      return
    }
    navigation.toToday()
  }, [completing, complete, finishInBackground, navigation, finishSlow])

  // The session was completed before this visit (a reload on the summary, or
  // finished on another device): nothing is left to log here, so go to Today.
  // Only while this screen is in front: the stack can keep one from an earlier
  // visit under the screen the athlete is finishing on.
  const completedBefore = session?.status === 'completed' && !summary
  useFocusEffect(
    useCallback(() => {
      if (completedBefore) navigation.toToday()
    }, [completedBefore, navigation])
  )

  // Gone, or its workout is, or discarded here or on another device: there is nothing to log
  const gone =
    session === null || (session && !session.template)
      ? 'missing'
      : session?.status === 'abandoned'
        ? 'discarded'
        : null

  const status:
    | 'loading'
    | 'missing'
    | 'discarded'
    | 'warmup'
    | 'empty'
    | 'finished'
    | 'info'
    | 'execute' = gone
    ? gone
    : !session || !template || completedBefore
      ? 'loading'
      : summary
        ? 'finished'
        : warmup.active
          ? 'warmup'
          : !exercise
            ? 'empty'
            : stage === 'info'
              ? 'info'
              : 'execute'

  const upcomingCount = Math.max(0, exercises.length - queue.position - 1)

  const liftKey = `${queue.position}:${exercise?.exerciseId}`
  const [failedDemo, setFailedDemo] = useState<string | null>(null)
  if (failedDemo !== null && failedDemo !== liftKey) setFailedDemo(null)
  const info = useMemo(
    () =>
      template && exercise
        ? {
            data: exerciseDetailData({
              workoutName: template.name,
              exercise,
              primaryLabel: null,
            }),
            showPrescription: false,
            demoSlug: failedDemo === liftKey ? null : (exercise.exercise?.slug ?? null),
            onDemoUnavailable: () => setFailedDemo(liftKey),
            onBack: closeOverlay,
          }
        : null,
    [template, exercise, closeOverlay, failedDemo, liftKey]
  )
  // The live form demo: this lift has a motion and the device can draw it (on by default;
  // a developer can turn the switch off)
  const hasLiveDemo = useLiveDemo(info?.demoSlug)
  // A lift with no cues and no demo has nothing to open
  const hasLiftInfo = Boolean(info && (info.data.cues.length > 0 || hasLiveDemo))
  // The sheet closes if what it was opened for goes away (the figure's switch turned off)
  useEffect(() => {
    if (stage === 'info' && !hasLiftInfo) closeOverlay()
  }, [stage, hasLiftInfo, closeOverlay])
  const blockWord = phaseWord(checkInPhase)
  // The check-in moves the athlete on by itself (no repeat), so the prompt
  // names the phase it unlocks, in Today's words; null when the phase isn't
  // known or was the last. After the last, the check-in starts Build again.
  const checkInIndex = checkInPhase ? PHASES.indexOf(checkInPhase as Phase) : -1
  const unlocksPhase = checkInIndex >= 0 ? (PHASES[checkInIndex + 1] ?? null) : null
  const lastPhaseOver = checkInIndex === PHASES.length - 1

  /**
   * Android hardware Back: dismiss overlays/sheets first; on Execute open
   * Pause, and before the first lift pause and go back to the workout, so the
   * route is never left with the clock running. On the summary Back does
   * what Done does (the session is already completed); with the check-in
   * offered, what "I'll do it later" does. While the loading screen shows, it
   * pauses and goes to Today. While a pause is on its way, it waits with it.
   */
  const handleHardwareBack = useCallback(() => {
    if (gone) navigation.toToday()
    else if (status === 'loading' || covered) {
      pauseUnloaded()
      navigation.toToday()
    } else if (leaving) return
    else if (editingSet !== null) closeSet()
    else if (stage === 'edit') leaveRowsEditing()
    else if (stage !== 'lift') closeOverlay()
    else if (status === 'execute') send('askPause')
    else if (status === 'warmup' || status === 'empty') void onLeaveToWorkout()
    else if (status === 'finished' && checkInPhase === undefined) void onDone()
    else navigation.toToday()
  }, [
    gone,
    covered,
    editingSet,
    closeSet,
    stage,
    leaving,
    send,
    closeOverlay,
    leaveRowsEditing,
    status,
    onLeaveToWorkout,
    checkInPhase,
    navigation,
    onDone,
    pauseUnloaded,
  ])

  // The editor may be correcting a different set from the one due next.
  const setIndex = editingSet ?? nextSetIndex(sets)
  const report: WorkoutReportContext = {
    workoutName: template?.name,
    ...(status === 'execute' || status === 'info'
      ? {
          exerciseName: exercise?.exercise?.name,
          ...(setIndex >= 0 ? { setNumber: setIndex + 1 } : {}),
        }
      : {}),
  }

  return {
    status,
    handleHardwareBack,
    /** The warm-up before the first lift. */
    warmup: { ...warmup, finish: onWarmupDone },
    /** Back from the warm-up or the empty state: pauses, then back to the workout. */
    onLeave: () => void onLeaveToWorkout(),
    /**
     * The lift's coaching cues (and demo), opened from the arrow on Execute. No
     * prescription: the set rows already carry the reps and load.
     */
    info,
    /** What a report filed from Execute names. */
    report,
    /** Props for `ExecuteScreen`. Null until there is an exercise to show. */
    execute: exercise
      ? {
          equipmentLabel: lockedSetupLabel(session?.equipmentSetup),
          data: executeData({
            exercises,
            position: queue.position,
            next: queue.next,
            sets,
            rest: rest.reading,
            setsLeftToday: execution.setsLeftToday,
          }),
          // Active workout time in the header. Its tick lives in a leaf
          // component, so only the readout re-renders each second. While the
          // session reads paused (an Exit on another device, until the
          // athlete logs a set here) it reads "Paused 12:04".
          clock: session
            ? {
                startedAt: session.startedAt,
                pausedAt: session.pausedAt,
                pausedSeconds: session.pausedSeconds,
                paused: session.pausedAt !== undefined,
              }
            : undefined,
          // The offline line already says to keep the app open
          saveFailing: execution.saveFailing && !offline,
          onExit: () => void send('askPause'),
          onOpenQueue: () => void send('openQueue'),
          onPreviousLift: !queue.isFirst ? onPreviousLift : undefined,
          onNextLift: !queue.isLast ? onNextLift : undefined,
          onOpenLiftInfo: hasLiftInfo ? () => void send('openInfo') : undefined,
          // a lift with a demo and no cues opens a form demo, not cues
          liftInfoLabel:
            info && info.data.cues.length === 0 && hasLiveDemo ? 'Form demo' : undefined,
          onEditSet: (setNumber: number) => editSet(setNumber - 1),
          onAddSet,
          onSkipRest: endRest,
          onPrimary,
          onNext: goNext,
          queue:
            stage === 'queue'
              ? {
                  data: queueData,
                  reorderable: upcomingCount > 1,
                  onReorderUpcoming,
                  onClose: closeOverlay,
                  onEdit: execution.canChangeRows
                    ? () => {
                        dropAddedSets()
                        openRowsEditing()
                        send('openEdit')
                      }
                    : undefined,
                  onJump,
                }
              : null,
          edit: stage === 'edit' ? { editing: rowsEditing } : null,
          pause:
            stage === 'askPause' || leaving
              ? { onKeepGoing: closeOverlay, onPauseAndExit, pausing: leaving }
              : null,
          setEdit: {
            open: editingSet !== null,
            data: setEditData({
              exercise,
              sets,
              setIndex: editingSet ?? lastEditedSetRef.current,
            }),
            onOpenChange: (open: boolean) => {
              if (!open) closeSet()
            },
            onSave: saveEdit,
            onSaveWithoutLogging: planEdit,
            onUnlog: unlogEdit,
            onSkip: skipEdit,
          },
        }
      : null,
    /** Props for `FinishScreen`. Null until the athlete finishes. */
    finish: summary
      ? {
          data: summary,
          finishing: completing && !finishSlow,
          saveState,
          slow: finishSlow,
          onDone,
          // The save failed: pausing keeps the sets, and Today offers Resume
          onFinishLater: saveState === 'failed' ? () => void onPauseAndExit() : undefined,
          leaving,
          // The block's time is up, which is not the same as every session
          // done; the check-in tells which it was
          prompt:
            checkInPhase !== undefined
              ? {
                  title: `Your ${blockWord} phase is over`,
                  body: unlocksPhase
                    ? `A 3-step check-in unlocks ${phaseWord(unlocksPhase)}.`
                    : lastPhaseOver
                      ? 'Check in to start a new Build cycle.'
                      : 'Check in to continue your training.',
                  primaryLabel: 'Start check-in',
                  onPrimary: navigation.toCheckIn,
                  secondaryLabel: "I'll do it later",
                  onSecondary: navigation.toToday,
                }
              : null,
        }
      : null,
  }
}
