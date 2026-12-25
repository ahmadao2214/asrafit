import { ConvexError } from 'convex/values'
import { SLOT_MOVED_MESSAGE } from '../convex/blockCompletion'
import { ABOVE_LEVEL_MESSAGE } from '../convex/programShape'
import { mainTemplateIndices, type SectionedExercise } from './executionOrder'
import { phaseWord } from './sportScreen'
import { PAUSED_SESSION_MESSAGE } from './sessionTiming'
import { WORKOUT_CHANGED_MESSAGE } from './workoutDraft'

/**
 * The Execute route's `entry` param for a session started straight from
 * Today's card, with no workout detail under it. Back then goes to Today.
 */
export const EXECUTE_ENTRY_DIRECT = 'direct'

/** What the server says when a start targets a phase that isn't unlocked. */
export const LOCKED_PHASE_MESSAGE = 'This phase is locked.'

/** The same as `WORKOUT_CHANGED_MESSAGE`, for a start without changes. Older apps look for this text. */
const PLAN_CHANGED_MESSAGE = 'This workout changed. Check the equipment preview and try again.'

/**
 * Why a workout in a locked phase can be read but not started: the check-in
 * that unlocks it, or the phase to finish first. The workout screen and Today
 * read the same words.
 */
export function lockedPhaseNotice(
  phase: string,
  reassessmentPending: boolean,
  /** The check-in is already on its way: nothing to start. */
  checkInSaving = false
): { text: string; actionLabel?: string } {
  return reassessmentPending
    ? {
        text: `Complete your reassessment to unlock ${phaseWord(phase)} workouts`,
        actionLabel: checkInSaving ? undefined : 'Start check-in',
      }
    : { text: `Preview mode — complete ${phaseWord(phase === 'SPP' ? 'GPP' : 'SPP')} to unlock` }
}

/**
 * Why a workout from before a move to an easier level can be read but not
 * started. The server still takes one that is already open, so that one has
 * no notice and can be resumed.
 */
export function aboveLevelNotice(
  aboveLevel: boolean | undefined,
  alreadyOpen: boolean
): { text: string } | null {
  return aboveLevel && !alreadyOpen ? { text: ABOVE_LEVEL_MESSAGE } : null
}

/**
 * The `exerciseOrder` to start a session with: the main exercises' template
 * indices in the athlete's order, or undefined when that is the template's
 * own order (the session then keeps the template's).
 */
export function startOrderArg(
  order: readonly number[],
  templateExercises: readonly SectionedExercise[]
): number[] | undefined {
  const templateOrder = mainTemplateIndices(templateExercises)
  const same =
    order.length === templateOrder.length &&
    order.every((index, position) => index === templateOrder[position])
  return same ? undefined : [...order]
}

/** What the athlete reads when a start fails. */
export function startErrorMessage(error: unknown): string {
  // Production hides an ordinary Error's text but keeps a ConvexError's data
  const text = error instanceof ConvexError ? String(error.data) : String(error)
  if (text.includes(PAUSED_SESSION_MESSAGE)) return PAUSED_SESSION_MESSAGE
  if (text.includes(LOCKED_PHASE_MESSAGE)) return LOCKED_PHASE_MESSAGE
  if (text.includes(ABOVE_LEVEL_MESSAGE)) return ABOVE_LEVEL_MESSAGE
  if (text.includes(SLOT_MOVED_MESSAGE)) return SLOT_MOVED_MESSAGE
  if ([WORKOUT_CHANGED_MESSAGE, PLAN_CHANGED_MESSAGE].some((message) => text.includes(message)))
    return WORKOUT_CHANGED_MESSAGE
  return 'Couldn’t start your workout. Check your connection and try again.'
}
