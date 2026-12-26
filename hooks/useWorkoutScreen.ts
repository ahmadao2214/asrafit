import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { slotKey, SLOT_MOVED_MESSAGE } from '../convex/blockCompletion'
import type { MaxEntry } from '../components/screens/record/MaxSheet'
import type { WorkoutScreenProps } from '../components/screens/training/WorkoutScreen'
import { useSessionEnding } from '../lib/endingSessions'
import { mainTemplateIndices, normalizeExerciseOrder, savedOrderOf } from '../lib/executionOrder'
import type { WorkoutReportContext } from '../lib/feedbackReportContext'
import { useCheckInSaving } from '../lib/pendingCheckIn'
import { CORE_LIFT_NAMES } from '../lib/profileScreen'
import { aboveLevelNotice } from '../lib/startWorkout'
import { athleteDayOf } from '../lib/trainingScreens'
import { rowsOf, type DraftRow } from '../lib/workoutDraft'
import type { Editing } from '../lib/workoutEditing'
import { orderedMainExercises, startExecution } from '../lib/workoutExecution'
import { plannedMinutes } from '../lib/workoutMinutes'
import {
  lockedLine,
  minutesLeft,
  plannedWarmupText,
  readingRows,
  type Progress,
} from '../lib/workoutReading'
import {
  exerciseDetailData,
  workoutReviewData,
  type CompletedExercise,
  type PrescribedExercise,
} from '../lib/workoutScreens'
import type { WorkoutEvent } from '../lib/workoutScreenState'
import type { WorkoutSlot } from '../lib/workoutSlot'
import { useAuth } from './useAuth'
import { useCurrentDate } from './useCurrentDate'
import { useMaxSheet } from './useMaxSheet'
import { useRackSaving } from './useRackSaving'
import { useScaledWorkout } from './useScaledWorkout'
import { useScreenFocused } from './useScreenFocused'
import { useStartWorkout } from './useStartWorkout'
import { warmupSheetDataOf, warmupSheetOf } from './useWarmupSequence'
import { useWorkoutEditing } from './useWorkoutEditing'
import type { SessionExercise } from './useWorkoutExecution'

/** Where the workout route can send the athlete. The route owns the router. */
export interface WorkoutNavigation {
  /** `slot`: where the started copy sits now, when the route named one. */
  toExecute: (sessionId: string, slot?: WorkoutSlot) => void
  toCheckIn: () => void
}

/** What is open over a workout that is only read. */
type ReadingSheet = { is: 'none' } | { is: 'warmup' } | { is: 'exercise'; id: string }

const CLOSED: ReadingSheet = { is: 'none' }
const NO_EXERCISES: SessionExercise[] = []

/**
 * The adapter between a workout and its screen: the workout to change and
 * start, the one to resume or only read, and the review of a finished one. Any
 * workout in an unlocked phase can be started from here.
 *
 * With a slot, the screen is about that week's copy: its week, its session,
 * its review, and Start starts it. A slot that no longer holds the workout
 * says so and starts nothing. Without one it is about the workout, as the
 * server picks the copy.
 */
export function useWorkoutScreen(
  templateId: string | undefined,
  navigation: WorkoutNavigation,
  { slot: askedSlot }: { slot?: WorkoutSlot } = {}
) {
  const { user } = useAuth()
  const now = useCurrentDate()
  const [startError, setStartError] = useState<string | null>(null)
  const {
    starting: isStarting,
    slow: startSlow,
    start: startWorkout,
  } = useStartWorkout(navigation.toExecute, setStartError)
  const maxSheet = useMaxSheet(user?._id)
  const [sheet, setSheet] = useState<ReadingSheet>(CLOSED)

  const id = templateId as Id<'program_templates'> | undefined
  // "Do workout again" opens the workout from the plan. The tab keeps this screen: that ends
  // with the visit that asked for it
  const [redo, setRedo] = useState<string>()
  const focused = useScreenFocused()
  useEffect(() => {
    if (focused) return
    setRedo(undefined)
    setSheet(CLOSED)
    setStartError(null)
  }, [focused])
  const { workout: template, takesSlot } = useScaledWorkout(id, now, askedSlot)
  // The copy every call names. Its session waits until the backend says it takes one
  const slot = takesSlot ? askedSlot : undefined
  const copyArgs =
    id && (!askedSlot || takesSlot !== undefined)
      ? { templateId: id, ...(slot && { slot }) }
      : 'skip'
  // The athlete's session for this workout: its status and its exercise order
  const session = useQuery(api.gppWorkoutSessions.getSessionForTemplate, copyArgs)
  const lastCompletedSession = useQuery(
    api.gppWorkoutSessions.getLastCompletedSessionForTemplate,
    copyArgs
  )
  const unlockedPhases = useQuery(api.userPrograms.getUnlockedPhases, user ? {} : 'skip')
  // A check-in that is due gates the next phase's workouts
  const reassessmentStatus = useQuery(api.userPrograms.getReassessmentStatus, user ? {} : 'skip')
  const checkInSaving = useCheckInSaving(user?._id)
  // On the athlete's clock, as Today reads it, so Start knows the same focus
  const todayWorkout = useQuery(
    api.scheduleOverrides.getTodayWorkout,
    user ? athleteDayOf(now) : 'skip'
  )
  // A workout paused elsewhere has to be resumed or discarded first
  const currentSession = useQuery(api.gppWorkoutSessions.getCurrentSession, user ? {} : 'skip')

  const copy = `${id}:${slot ? slotKey(slot) : ''}`
  const isCompleted = session?.status === 'completed' && redo !== copy
  // Exit pauses a session, so this workout may be waiting to be resumed
  const isPaused = session?.status === 'in_progress'
  // Finished or discarded here, with the server still to answer: Resume waits, as on Today
  const ending = useSessionEnding(isPaused ? session._id : undefined)
  // Another workout's session, or another week's copy of this one
  const pausedElsewhere =
    !!currentSession &&
    !!template &&
    (currentSession.templateId !== template._id || (!!slot && session !== undefined && !isPaused))
  const isPhaseUnlocked =
    !!template &&
    ((unlockedPhases?.phases as readonly string[] | undefined)?.includes(template.phase) ?? false)
  // The slot in the link doesn't hold this workout (any more). Not while this
  // screen's own Start is moving it to today: the route follows that itself
  const isMoved = !!slot && template?.slot === null && !isStarting
  const levelNotice = aboveLevelNotice(template?.aboveLevel, isPaused)
  const canStart = isPhaseUnlocked && !isCompleted && !isMoved && !levelNotice

  // ── Before a start: everything can be changed ────────────────────────────

  const canEdit = canStart && !isPaused && session !== undefined
  const workout = useWorkoutEditing({
    userId: user?._id,
    templateId: id,
    slot,
    heldBy: slot ?? template?.heldSlot ?? undefined,
    now,
    enabled: canEdit,
  })
  const { editing, isGone, settled } = workout
  const act = useCallback(
    (event: WorkoutEvent) => {
      // Start already sent the workout as it was
      if (isStarting) return
      setStartError(null)
      workout.act(event)
    },
    [isStarting, workout.act] // eslint-disable-line react-hooks/exhaustive-deps
  )
  // The rows of other weights are on their way: a start now would send the ones before them
  const isPlaceOpen = editing?.screen.sheet.is === 'place'
  const rack = useRackSaving(user?._id, editing?.homeWeights, isPlaceOpen)
  const isRackSaving = !!editing && (rack?.step === 'changing' || rack?.step === 'saving')
  const howTo = useHowTo(editing, id, slot, now)

  // ── Started, locked or moved: the same rows, to read ─────────────────────

  // A paused or finished workout shows the dose its own session started
  // with, as Execute did
  const ownSessionId = isPaused ? session._id : isCompleted ? lastCompletedSession?._id : undefined
  const ownSession = useQuery(
    api.gppWorkoutSessions.getById,
    ownSessionId ? { sessionId: ownSessionId } : 'skip'
  )
  // A session that can't be read (or whose template is gone) falls back to the plan
  const own = ownSessionId && ownSession?.template ? ownSession : null
  const exercises =
    ((own?.template ?? template)?.exercises as SessionExercise[] | undefined) ?? NO_EXERCISES
  const order = useMemo(
    () => normalizeExerciseOrder(savedOrderOf(template, session), exercises),
    [template, session, exercises]
  )
  const reading = useMemo(() => {
    const logged = isPaused ? own?.exercises : undefined
    const progress = exercises.map((_, i): Progress | undefined => {
      const record = logged?.[i]
      return (
        record && {
          sets: record.sets.filter((set) => set.completed || set.skipped).length,
          isOver: record.completed || record.skipped,
        }
      )
    })
    const lifts = order.map((i) => exercises[i])
    // As Execute decides it. A row taken out before Start is saved as done
    const isWarmupDone =
      !!logged &&
      startExecution(exercises, logged, undefined, own?.workoutStartedAt !== undefined).warmupDone
    return {
      lifts,
      rows: readingRows(
        lifts,
        order.map((i) => progress[i])
      ),
      minutesLeft: minutesLeft(exercises, progress, isWarmupDone),
      isWarmupDone,
    }
  }, [isPaused, own, exercises, order])
  const plannedWarmup = useMemo(() => warmupSheetDataOf(exercises), [exercises])

  // ── What the athlete taps ────────────────────────────────────────────────

  const start = async () => {
    // The rows of the place just picked aren't here yet: this would start the ones before it
    if (!template || ending || workout.heading || isRackSaving) return
    setStartError(null)
    const mine = editing && settled ? settled() : null
    await startWorkout({
      template,
      slot,
      isRedo: session?.status === 'completed',
      ...(mine && { edited: mine }),
      // Not for a redo: a completed workout can't be Today's focus
      makeTodayFocus:
        session?.status !== 'completed' && !!todayWorkout && todayWorkout._id !== template._id,
      pausedElsewhere,
      onStarted: workout.onStarted,
    })
  }

  const openMax = (slug: keyof typeof CORE_LIFT_NAMES) =>
    maxSheet.open([{ slug, name: CORE_LIFT_NAMES[slug], value: null, lastUpdated: null }])

  // ── The screen ───────────────────────────────────────────────────────────

  const isCheckInDue = !!reassessmentStatus?.reassessmentPending
  const line = (() => {
    if (!template) return null
    if (isPaused) return `${reading.minutesLeft} min left`
    const minutes = plannedMinutes(template)
    if (!isPhaseUnlocked) return lockedLine(minutes, template.phase, isCheckInDue)
    if (isMoved) return SLOT_MOVED_MESSAGE
    return levelNotice?.text ?? (minutes ? `${minutes} min` : null)
  })()
  const primary = canStart
    ? { label: isPaused ? 'Resume Workout' : 'Start Workout', onPress: () => void start() }
    : // The check-in that is on its way needs no second one
      template && !isPhaseUnlocked && isCheckInDue && !checkInSaving
      ? { label: 'Start check-in', onPress: navigation.toCheckIn }
      : null

  const editingSheet = editing?.screen.sheet
  const warmupDrills = useMemo(
    () =>
      editing
        ? rowsOf(editing.workout, editing.screen.draft).filter(
            (row) => row.kind === 'warmup' && row.sets > 0
          )
        : [],
    [editing]
  )
  const warmupData = editing
    ? warmupDrills.length > 0
      ? warmupSheetOf(warmupDrills.map(warmupStepOf))
      : null
    : plannedWarmup
  const openIndex =
    sheet.is === 'exercise' ? reading.rows.findIndex((row) => row.id === sheet.id) : -1
  const openExercise = openIndex >= 0 ? reading.lifts[openIndex] : undefined
  const shown = editing ? howTo?.exercise : openExercise
  const maxNeeded = shown?.maxNeeded?.slug
  const closeSheet = () => (editing ? act({ type: 'CLOSE' }) : setSheet(CLOSED))

  const screen: Omit<WorkoutScreenProps, 'sport' | 'scheme'> | null = template
    ? {
        name: template.name,
        editing: editing && {
          editing,
          act,
          setPlace: (place, homeGear) => {
            if (!isStarting) workout.setPlace(place, homeGear)
          },
          heading: workout.heading,
          homeGear: workout.homeGear,
          // An older backend sends no list: offer every option
          gear: 'equipmentGear' in template ? template.equipmentGear : undefined,
          rack,
          isLocked: isStarting,
          retry: workout.retry,
        },
        reading: editing
          ? null
          : {
              line,
              warmup: plannedWarmup ? plannedWarmupText(exercises) : null,
              isWarmupDone: isPaused && reading.isWarmupDone,
              rows: reading.rows,
              onOpenRow: (rowId) => setSheet({ is: 'exercise', id: rowId }),
            },
        onOpenWarmup: warmupData
          ? () =>
              editing ? act({ type: 'OPEN', sheet: { is: 'warmup' } }) : setSheet({ is: 'warmup' })
          : undefined,
        primary,
        // Waits too while the place just picked loads, or the weights just changed are saved
        starting: isStarting || isRackSaving || !!(editing && workout.heading),
        startSlow,
        startError,
        ending,
        howTo: {
          open: editing ? editingSheet?.is === 'howTo' : openExercise !== undefined,
          data: shown
            ? exerciseDetailData({
                workoutName: template.name,
                exercise: shown,
                primaryLabel: null,
              })
            : null,
          name: howTo?.name,
          // The real exercise's slug: the sheet's form demo picks its clip from it
          slug: editing ? howTo?.slug : openExercise?.exercise?.slug,
          // The max opens in its place: the row shows its weight once it is saved
          onAddMax: maxNeeded
            ? () => {
                closeSheet()
                openMax(maxNeeded)
              }
            : undefined,
          onClose: closeSheet,
        },
        warmupSheet: {
          open: (editing ? editingSheet?.is : sheet.is) === 'warmup',
          data: warmupData,
          onClose: closeSheet,
        },
        maxSheet: maxSheet.sheet && {
          ...maxSheet.sheet,
          onOpenChange: (open: boolean) => {
            if (!open) maxSheet.close()
          },
          onSave: (entries: MaxEntry[]) => void maxSheet.save(entries),
        },
      }
    : null

  const status: 'signed-out' | 'loading' | 'missing' | 'review' | 'workout' = !user
    ? 'signed-out'
    : template === undefined ||
        unlockedPhases === undefined ||
        (template !== null && session === undefined) ||
        (isCompleted && lastCompletedSession === undefined) ||
        (!!ownSessionId && ownSession === undefined) ||
        (canEdit && !editing && !isGone)
      ? 'loading'
      : !template
        ? 'missing'
        : isCompleted && lastCompletedSession
          ? 'review'
          : 'workout'

  // The exercise belongs to the report only while its page is visible
  const openName = editing ? howTo?.name : openExercise?.exercise?.name
  const report: WorkoutReportContext | null = template
    ? { workoutName: template.name, ...(openName ? { exerciseName: openName } : {}) }
    : null

  // The review lists the session's lifts as the server classified them from
  // the session's own log (warm-up records left out there, as History's
  // review does), never by the template's positions now: a regenerated
  // template can hide a lift or let warm-up records through.
  const reviewed = (lastCompletedSession?.exercises ?? []) as unknown as CompletedExercise[]

  return {
    status,
    report,
    /** Props for `WorkoutScreen`. */
    screen,
    /** Props for `WorkoutReviewScreen`, for a completed workout. */
    review:
      template && lastCompletedSession
        ? {
            data: workoutReviewData({
              name: template.name,
              startedAt: lastCompletedSession.startedAt,
              completedAt: lastCompletedSession.completedAt,
              totalDurationSeconds: lastCompletedSession.totalDurationSeconds,
              exercises: reviewed,
              // Template order, like the saved records (see useSessionReviewScreen)
              plan: orderedMainExercises(exercises, mainTemplateIndices(exercises)),
            }),
            // Where the phase and the athlete's level still allow it. The workout opens first,
            // from the plan, to change or start
            onDoAgain: isPhaseUnlocked && !template.aboveLevel ? () => setRedo(copy) : undefined,
          }
        : null,
  }
}

const warmupStepOf = ({ id, slug, name, sets, reps, restSeconds }: DraftRow, i: number) => ({
  exerciseId: id,
  slug,
  name,
  sets,
  reps,
  restSeconds,
  section: 'warmup' as const,
  orderIndex: i,
})

/** The exercise page of the row it is open on: what the server says of it, with the row's own sets and rest. */
function useHowTo(
  editing: Editing | null,
  templateId: Id<'program_templates'> | undefined,
  slot: WorkoutSlot | undefined,
  now: Date
) {
  const sheet = editing?.screen.sheet
  const draft = editing?.screen.draft
  const row =
    editing && draft && sheet?.is === 'howTo'
      ? rowsOf(editing.workout, draft).find((candidate) => candidate.id === sheet.id)
      : undefined
  const exercise = useQuery(
    api.workoutDrafts.howTo,
    templateId && draft && row
      ? {
          templateId,
          ...(slot && { slot }),
          ...athleteDayOf(now),
          place: draft.place,
          slug: row.slug,
          row: row.id,
        }
      : 'skip'
  )
  if (!row) return null
  const sets = row.sets || row.plannedSets
  return {
    name: row.name,
    slug: row.slug,
    exercise: exercise
      ? ({
          ...exercise,
          sets,
          scaledSets: sets,
          restSeconds: row.restSeconds,
          scaledRestSeconds: row.restSeconds,
        } as PrescribedExercise)
      : undefined,
  }
}
