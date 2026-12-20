import { ConvexError } from 'convex/values'
import { feedbackErrorMessage } from '../feedbackErrors'

const FALLBACK = 'Could not send your report. Try again.'
const LIMIT =
  "You've sent a lot of feedback this hour. Thanks! You can send more in about 5 minutes."

describe('feedbackErrorMessage', () => {
  it("shows a ConvexError's string data, even when production hides its message", () => {
    const refused = new ConvexError(LIMIT)
    refused.message = '[CONVEX M(feedback:submitBugReport)] [Request ID: 1] Server Error'
    expect(feedbackErrorMessage(refused, FALLBACK)).toBe(LIMIT)
  })

  it('decodes string data that arrives JSON-encoded', () => {
    expect(feedbackErrorMessage(new ConvexError(JSON.stringify(LIMIT)), FALLBACK)).toBe(LIMIT)
  })

  it('keeps data that only looks quoted', () => {
    expect(feedbackErrorMessage(new ConvexError('"Summary" is required."'), FALLBACK)).toBe(
      '"Summary" is required."'
    )
  })

  it('falls back for anything that is not a ConvexError with text', () => {
    const cases = [
      new Error(
        '[CONVEX M(feedback:submitFeatureRequest)] [Request ID: 1] Server Error Called by client'
      ),
      new ConvexError({ code: 'rate_limited' }),
      new ConvexError('   '),
      new ConvexError('""'),
      'Server Error',
      undefined,
      null,
    ]
    const shown = cases.map((error) => feedbackErrorMessage(error, FALLBACK))
    expect(shown).toEqual(cases.map(() => FALLBACK))
  })
})
