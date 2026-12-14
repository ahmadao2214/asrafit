import { executeReportContext, programFeedbackContext } from '../feedbackReportContext'

const session = (names: string[]) => ({
  _id: 'session_1' as never,
  templateId: 'template_1' as never,
  template: {
    exercises: names.map((name, i) => ({
      exerciseId: `exercise_${i}` as never,
      exercise: { name },
    })),
  },
})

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

describe('executeReportContext', () => {
  it('names the session, the workout and the lift in hand', () => {
    expect(
      executeReportContext({
        session: session(['Goblet Squat', 'Romanian Deadlift']),
        liftName: 'Romanian Deadlift',
      })
    ).toEqual({
      gppSessionId: 'session_1',
      templateId: 'template_1',
      exerciseId: 'exercise_1',
      exerciseName: 'Romanian Deadlift',
    })
  })

  it('leaves the lift id out when two lifts share the name', () => {
    const context = executeReportContext({
      session: session(['Plank', 'Goblet Squat', 'Plank']),
      liftName: 'Plank',
    })
    expect(context).toEqual({
      gppSessionId: 'session_1',
      templateId: 'template_1',
      exerciseName: 'Plank',
    })
  })

  it('keeps the lift name while the session is still loading', () => {
    expect(executeReportContext({ session: undefined, liftName: 'Goblet Squat' })).toEqual({
      exerciseName: 'Goblet Squat',
    })
  })
})
