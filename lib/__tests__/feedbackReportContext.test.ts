import { bugReportNote, programFeedbackContext, sentWorkout } from '../feedbackReportContext'

describe('programFeedbackContext', () => {
  it('keeps the phase, week, day and skill level, and nothing else', () => {
    expect(
      programFeedbackContext({
        phase: 'SPP',
        week: 2,
        day: 3,
        skillLevel: 'Moderate',
        sportName: 'Soccer',
      } as never)
    ).toEqual({ phase: 'SPP', week: 2, day: 3, skillLevel: 'Moderate' })
  })

  it('is empty without a program', () => {
    expect([programFeedbackContext(null), programFeedbackContext(undefined)]).toEqual([
      undefined,
      undefined,
    ])
  })
})

describe('bugReportNote', () => {
  const LEAVE_OUT = 'Leave out health and personal details.'

  it('names what is sent from the workout page, an exercise and anywhere else', () => {
    expect(bugReportNote({ workoutName: 'Lower Body A' }, false)).toBe(
      `Sent with your account, app version and Lower Body A. ${LEAVE_OUT}`
    )
    expect(
      bugReportNote({ workoutName: 'Lower Body A', exerciseName: 'Lunge', setNumber: 2 }, false)
    ).toBe(`Sent with your account, app version, Lower Body A, Lunge and set 2. ${LEAVE_OUT}`)
    expect(bugReportNote(undefined, false)).toBe(
      `Sent with your account, app version and the screen you’re on. ${LEAVE_OUT}`
    )
  })

  it('names no account signed out, and asks to leave out sign-in codes', () => {
    expect(bugReportNote(undefined, true)).toBe(
      'Sent with your app version and the screen you’re on. Leave out sign-in codes, health and personal details.'
    )
  })
})

describe('sentWorkout', () => {
  it('drops a set number the backend would refuse, and a context that names nothing', () => {
    const named = { workoutName: 'Lower Body A' }
    expect([0, 101, 1.5].map((setNumber) => sentWorkout({ ...named, setNumber }))).toEqual([
      named,
      named,
      named,
    ])
    expect([sentWorkout(), sentWorkout({ setNumber: 2 })]).toEqual([undefined, undefined])
  })

  it('stops a name at the length the backend keeps', () => {
    expect(sentWorkout({ exerciseName: 'x'.repeat(130) })).toEqual({
      exerciseName: 'x'.repeat(120),
    })
  })
})
