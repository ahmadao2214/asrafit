import { ConvexError } from 'convex/values'
import { SLOT_MOVED_MESSAGE } from '../../convex/blockCompletion'
import { PAUSED_SESSION_MESSAGE } from '../sessionTiming'
import {
  LOCKED_PHASE_MESSAGE,
  aboveLevelNotice,
  lockedPhaseNotice,
  startErrorMessage,
  startOrderArg,
} from '../startWorkout'
import { WORKOUT_CHANGED_MESSAGE } from '../workoutDraft'

const EXERCISES = [
  { exerciseId: 'warm', section: 'warmup' },
  { exerciseId: 'squat', section: 'main' },
  { exerciseId: 'bench', section: 'main' },
  { exerciseId: 'row', section: 'main' },
]

describe('startOrderArg', () => {
  it("leaves the order out when it is the template's own", () => {
    expect(startOrderArg([1, 2, 3], EXERCISES)).toBeUndefined()
  })

  it("sends the athlete's order as template indices when it differs", () => {
    expect(startOrderArg([3, 1, 2], EXERCISES)).toEqual([3, 1, 2])
  })

  it('sends a shorter order rather than treating it as the template order', () => {
    expect(startOrderArg([1, 2], EXERCISES)).toEqual([1, 2])
  })
})

describe('startErrorMessage', () => {
  it('names the paused workout when another one is paused', () => {
    expect(startErrorMessage(new Error(`Uncaught Error: ${PAUSED_SESSION_MESSAGE}`))).toBe(
      PAUSED_SESSION_MESSAGE
    )
  })

  it('says the workout changed, not that the connection failed (regression)', () => {
    // What a production app receives: the text hidden, the data kept
    const text = 'This workout changed. Check the equipment preview and try again.'
    const refused = new ConvexError(text)
    refused.message = '[CONVEX M(gppWorkoutSessions:startSession)] Server Error'
    expect(startErrorMessage(refused)).toBe(WORKOUT_CHANGED_MESSAGE)
    expect(startErrorMessage(new ConvexError(WORKOUT_CHANGED_MESSAGE))).toBe(
      WORKOUT_CHANGED_MESSAGE
    )
  })

  it('asks the athlete to try again for anything else', () => {
    expect(startErrorMessage(new Error('network'))).toBe(
      'Couldn’t start your workout. Check your connection and try again.'
    )
  })
})

describe('startErrorMessage for a locked phase', () => {
  it('says when the workout has moved off the slot that was opened', () => {
    expect(startErrorMessage(new ConvexError(SLOT_MOVED_MESSAGE))).toBe(SLOT_MOVED_MESSAGE)
  })

  it("passes on the server's locked-phase refusal", () => {
    expect(
      startErrorMessage(
        new Error(
          `[CONVEX M(gppWorkoutSessions:startSession)] Uncaught Error: ${LOCKED_PHASE_MESSAGE}`
        )
      )
    ).toBe('This phase is locked.')
  })
})

describe('aboveLevelNotice', () => {
  it('stops a start above the level, but not a resume or a workout at the level', () => {
    expect(aboveLevelNotice(true, false)).toEqual({
      text: 'This workout is above your current level.',
    })
    expect(aboveLevelNotice(true, true)).toBeNull()
    expect(aboveLevelNotice(false, false)).toBeNull()
    expect(aboveLevelNotice(undefined, false)).toBeNull()
  })
})

describe('lockedPhaseNotice', () => {
  it('names the phase to finish first', () => {
    expect(lockedPhaseNotice('SPP', false)).toEqual({
      text: 'Preview mode — complete Build to unlock',
    })
    expect(lockedPhaseNotice('SSP', false)).toEqual({
      text: 'Preview mode — complete Train to unlock',
    })
  })

  it('points to the check-in when a reassessment is due', () => {
    expect(lockedPhaseNotice('SPP', true)).toEqual({
      text: 'Complete your reassessment to unlock Train workouts',
      actionLabel: 'Start check-in',
    })
  })
})
