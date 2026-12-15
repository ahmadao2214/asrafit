import { programFeedbackContext } from '../feedbackReportContext'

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
