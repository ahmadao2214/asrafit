import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import type { MaxEntry } from '../components/screens/record/MaxSheet'
import { mainTemplateIndices, normalizeExerciseOrder, savedOrderOf } from '../lib/executionOrder'
import type { WorkoutReportContext } from '../lib/feedbackReportContext'
import { useSessionEnding } from '../lib/endingSessions'
import { useCheckInSaving } from '../lib/pendingCheckIn'
import { CORE_LIFT_NAMES } from '../lib/profileScreen'
import { phaseWord } from '../lib/sportScreen'
import { lockedPhaseNotice, startOrderArg } from '../lib/startWorkout'
import { athleteDayOf } from '../lib/trainingScreens'
import { SLOT_MOVED_MESSAGE, slotKey } from '../convex/blockCompletion'
import { ABOVE_LEVEL_MESSAGE } from '../convex/programShape'
import type { WorkoutSlot } from '../lib/workoutSlot'
import { useScaledWorkout } from './useScaledWorkout'
import { useWorkoutEquipment } from './useWorkoutEquipment'
import { orderedMainExercises } from '../lib/workoutExecution'
import {
  exerciseDetailData,
  workoutDetailData,
  workoutReviewData,
  type CompletedExercise,
  type LiftRow,
  type WorkoutNotice,
} from '../lib/workoutScreens'
import { useAuth } from './useAuth'
import { useCurrentDate } from './useCurrentDate'
import { useMaxSheet } from './useMaxSheet'
import { useScreenFocused } from './useScreenFocused'
import { useStartWorkout } from './useStartWorkout'
import type { SessionExercise } from './useWorkoutExecution'
import { warmupSheetDataOf } from './useWarmupSequence'

type Phase = 'GPP' | 'SPP' | 'SSP'

/** Where the Workout detail route can send the athlete. The route owns the router. */
export interface WorkoutDetailNavigation {
  /** `slot`: where the started copy sits now, when the route named one. */
  toExecute: (sessionId: string, slot?: WorkoutSlot) => void
  toCheckIn: () => void
}

const NO_EXERCISES: SessionExercise[] = []

/**
 * The adapter between a workout template and the Workout detail screens: the
 * detail itself, the lift or warm-up sheet opened over it, and the review of
 * a completed workout. Only Start Workout starts. Any workout in an unlocked phase can be started from here; a
 * locked one can be read but not started.
 *
 * With a slot, the screen is about that week's copy: its week, its session,
 * its review, and Start starts it. A slot that no longer holds the workout
 * says so and starts nothing. Without one (History) it is about the
 * workout, as the server picks the copy.
 */
export function useWorkoutDetailScreen(
  templateId: string | undefined,
  navigation: WorkoutDetailNavigation,
  options: {
    /** The route's `sheet=warmup`: the warm-up sheet opens with the detail. */
    openWarmup?: boolean
    /** The copy that was opened (the route's `slot`). */
    slot?: WorkoutSlot
  } = {}
) {
  const { user } = useAuth()
  const now = useCurrentDate()
  const {
    starting: isStarting,
    slow: startSlow,
    start: startWorkout,
  } = useStartWorkout(navigation.toExecute)
  // The lift opened in a sheet, by its row id. It stays set while the sheet closes.
  const [openLiftId, setOpenLiftId] = useState<string | null>(null)
  const [liftOpen, setLiftOpen] = useState(false)
  const [warmupOpen, setWarmupOpen] = useState(options.openWarmup === true)
  const maxSheet = useMaxSheet(user?._id)
  // Local reordered template indices before the session starts (reset when template changes)
  const [localOrder, setLocalOrder] = useState<{ copy: string; order: number[] } | null>(null)

  const id = templateId as Id<'program_templates'> | undefined
  const [redoPreview, setRedoPreview] = useState<string>()
  // The tab keeps this screen: the preview ends with the visit that asked for it
  const focused = useScreenFocused()
  useEffect(() => {
    if (!focused) setRedoPreview(undefined)
  }, [focused])
  const { workout: scaled, takesSlot } = useScaledWorkout(id, now, options.slot)
  // The copy every call names. Its session waits until the backend says it takes one
  const slot = takesSlot ? options.slot : undefined
  const copyArgs =
    id && (!options.slot || takesSlot !== undefined)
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

  const sessionId = session?._id
  const sessionStatus = session?.status
  const copy = `${id}:${slot ? slotKey(slot) : ''}`
  const isCompleted = session?.status === 'completed' && redoPreview !== copy
  // Exit pauses a session, so this workout may be waiting to be resumed
  const isPaused = session?.status === 'in_progress'
  // Finished or discarded here, with the server still to answer: Resume waits, as on Today
  const ending = useSessionEnding(isPaused ? session._id : undefined)
  // An order dragged here is for the next start: once a workout has it, that one's own counts
  useEffect(() => {
    if (sessionStatus === 'in_progress' || sessionStatus === 'completed') setLocalOrder(null)
  }, [sessionId, sessionStatus])
  const equipment = useWorkoutEquipment(id, now, isPaused, scaled, slot)
  const { template } = equipment
  // Another workout's session, or another week's copy of this one
  const pausedElsewhere =
    !!currentSession &&
    !!template &&
    (currentSession.templateId !== template._id || (!!slot && session !== undefined && !isPaused))
  const isPhaseUnlocked =
    (unlockedPhases?.phases as readonly Phase[] | undefined)?.includes(template?.phase as Phase) ??
    false
  // The slot in the link doesn't hold this workout (any more). Not while this
  // screen's own Start is moving it to today: the route follows that itself
  const moved = !!slot && scaled?.slot === null && !isStarting
  // From before a move to an easier level: the server only takes one already open
  const aboveLevel = !!template?.aboveLevel && !isPaused
  const canStart = isPhaseUnlocked && !isCompleted && !moved && !aboveLevel

  // A paused or finished workout shows the dose its own session started
  // with, as Execute did; the fresh preview is for a start or a redo
  const ownSessionId = isPaused ? session._id : isCompleted ? lastCompletedSession?._id : undefined
  const ownSession = useQuery(
    api.gppWorkoutSessions.getById,
    ownSessionId ? { sessionId: ownSessionId } : 'skip'
  )
  // A session that can't be read (or whose template is gone) falls back to the preview
  const dosed = ownSessionId && ownSession?.template ? ownSession.template : template
  const templateExercises = (dosed?.exercises as SessionExercise[] | undefined) ?? NO_EXERCISES

  // The main exercises' template indices, in the athlete's saved or dragged order
  const savedOrder = savedOrderOf(template, session)
  const activeLocalOrder =
    localOrder && template && localOrder.copy === copy && !isCompleted
      ? localOrder.order
      : undefined
  const order = useMemo(() => {
    const raw = activeLocalOrder ?? savedOrder
    return raw
      ? normalizeExerciseOrder(raw, templateExercises)
      : mainTemplateIndices(templateExercises)
  }, [activeLocalOrder, savedOrder, templateExercises])
  const exercises = useMemo(
    () => orderedMainExercises(templateExercises, order),
    [templateExercises, order]
  )

  const onReorderLifts = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (!template || !canStart || isPaused) return
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= order.length ||
        toIndex >= order.length
      )
        return
      const next = [...order]
      const [moved] = next.splice(fromIndex, 1)
      next.splice(toIndex, 0, moved)
      setLocalOrder({ copy, order: next })
    },
    [template, copy, canStart, isPaused, order]
  )

  const warmupSheet = useMemo(() => warmupSheetDataOf(templateExercises), [templateExercises])
  const warmup = warmupSheet?.summary ?? null

  /** Start, resume or redo the workout. Only Start Workout (or Do again) calls it. */
  const start = useCallback(async () => {
    if (!template || equipment.updating || ending) return
    // Home shows what it would change first, as Today does; Gym starts right away
    if (isCompleted && template.equipmentSetup?.mode === 'home') {
      setRedoPreview(copy)
      // Each preview opens in the workout's own order, not one dragged in an earlier preview
      setLocalOrder(null)
      return
    }
    await startWorkout({
      equipment: equipment.startArgs,
      template,
      slot,
      isRedo: session?.status === 'completed',
      // Template indices; left out when the order is the template's own
      exerciseOrder: startOrderArg(order, templateExercises),
      // Not for a redo: a completed workout can't be Today's focus
      makeTodayFocus:
        session?.status !== 'completed' && !!todayWorkout && todayWorkout._id !== template._id,
      pausedElsewhere,
    })
  }, [
    template,
    startWorkout,
    order,
    templateExercises,
    isCompleted,
    todayWorkout,
    pausedElsewhere,
    copy,
    ending,
    equipment,
    session?.status,
    slot,
  ])

  const notice: WorkoutNotice | null = !template
    ? null
    : !isPhaseUnlocked
      ? lockedPhaseNotice(template.phase, !!reassessmentStatus?.reassessmentPending, checkInSaving)
      : moved
        ? { text: SLOT_MOVED_MESSAGE }
        : aboveLevel
          ? { text: ABOVE_LEVEL_MESSAGE }
          : null

  const detail = template
    ? workoutDetailData({
        name: template.name,
        phaseWord: phaseWord(template.phase),
        // The week it is scheduled in; an older backend knows only the template's own
        week: template.scheduledWeek ?? template.week,
        minutes: dosed?.estimatedDurationMinutes ?? template.estimatedDurationMinutes,
        exercises,
        warmupSummary: warmup,
        notice,
        primaryLabel: canStart ? (isPaused ? 'Resume Workout' : 'Start Workout') : null,
      })
    : null

  const openPosition =
    openLiftId && detail ? detail.lifts.findIndex((lift) => lift.id === openLiftId) : -1
  const openExercise = openPosition >= 0 ? exercises[openPosition] : undefined
  const maxNeeded = openExercise?.maxNeeded?.slug

  // The review lists the session's lifts as the server classified them from
  // the session's own log (warm-up records left out there, as History's
  // review does), never by the template's positions now: a regenerated
  // template can hide a lift or let warm-up records through.
  const reviewed = (lastCompletedSession?.exercises ?? []) as unknown as CompletedExercise[]

  const status: 'signed-out' | 'loading' | 'missing' | 'review' | 'detail' = !user
    ? 'signed-out'
    : template === undefined ||
        unlockedPhases === undefined ||
        (!!slot && session === undefined) ||
        (isCompleted && lastCompletedSession === undefined) ||
        (!!ownSessionId && ownSession === undefined)
      ? 'loading'
      : !template
        ? 'missing'
        : isCompleted && lastCompletedSession
          ? 'review'
          : 'detail'

  // The lift belongs to the report only while its sheet is visible.
  const report: WorkoutReportContext | null = template
    ? {
        workoutName: template.name,
        ...(liftOpen && openExercise ? { exerciseName: openExercise.exercise?.name } : {}),
      }
    : null

  return {
    status,
    report,
    /** Props for `WorkoutDetailScreen`. */
    detail: detail
      ? {
          data: detail,
          reorderable: canStart && !isPaused && exercises.length > 1,
          onReorder: onReorderLifts,
          starting: isStarting || equipment.updating,
          startSlow,
          ending,
          equipment: canStart && equipment.control ? { ...equipment.control, order } : undefined,
          onOpenLift: (lift: LiftRow) => {
            setWarmupOpen(false)
            setOpenLiftId(lift.id)
            setLiftOpen(true)
          },
          onOpenWarmup: warmup
            ? () => {
                setLiftOpen(false)
                setWarmupOpen(true)
              }
            : undefined,
          // Reading only: neither sheet has a start control
          liftSheet: {
            open: liftOpen && openExercise !== undefined,
            data:
              template && openExercise
                ? exerciseDetailData({
                    workoutName: template.name,
                    exercise: openExercise,
                    primaryLabel: null,
                  })
                : null,
            // The real exercise's slug: the sheet's form demo picks its clip from it
            demoSlug: openExercise?.exercise?.slug ?? null,
            // The max opens in the lift's place: the row shows its weight once it is saved
            onAddMax: maxNeeded
              ? () => {
                  setLiftOpen(false)
                  maxSheet.open([
                    {
                      slug: maxNeeded,
                      name: CORE_LIFT_NAMES[maxNeeded],
                      value: null,
                      lastUpdated: null,
                    },
                  ])
                }
              : undefined,
            onClose: () => setLiftOpen(false),
          },
          warmupSheet: {
            open: warmupOpen && warmup !== null,
            data: warmupSheet,
            onClose: () => setWarmupOpen(false),
          },
          maxSheet: maxSheet.sheet && {
            ...maxSheet.sheet,
            onOpenChange: (open: boolean) => {
              if (!open) maxSheet.close()
            },
            onSave: (entries: MaxEntry[]) => void maxSheet.save(entries),
          },
          onStartWorkout: () => void start(),
          onNoticeAction: navigation.toCheckIn,
        }
      : null,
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
              plan: orderedMainExercises(templateExercises, mainTemplateIndices(templateExercises)),
            }),
            // Redo, where the phase and the athlete's level still allow it
            onDoAgain: isPhaseUnlocked && !template.aboveLevel ? () => void start() : undefined,
            starting: isStarting,
            startSlow,
          }
        : null,
  }
}
