import { ConvexError } from 'convex/values'
import {
  BUG_SEVERITY_OPTIONS,
  FEATURE_CATEGORY_OPTIONS,
  FEEDBACK_DETAILS_MAX,
  FEEDBACK_RATE_LIMIT_MAX,
  FEEDBACK_RATE_LIMIT_WINDOW_MS,
  FEEDBACK_TITLE_MAX,
  feedbackRateLimitMessage,
  minutesUntilFeedbackAllowed,
  normalizeOptionalText,
  normalizeRequiredText,
  truncateOptionalText,
  validateStars,
} from '../feedbackValidation'

describe('feedbackValidation', () => {
  describe('validateStars', () => {
    it('accepts integers 1 through 5', () => {
      for (const value of [1, 2, 3, 4, 5]) {
        expect(validateStars(value)).toBe(value)
      }
    })

    it('rejects out-of-range and non-integer values', () => {
      for (const bad of [0, 6, -1, 3.5, Number.NaN]) {
        expect(() => validateStars(bad)).toThrow('between 1 and 5')
      }
    })
  })

  describe('normalizeRequiredText', () => {
    it('trims valid text', () => {
      expect(normalizeRequiredText('  Goblet squat reps  ', 'Summary', FEEDBACK_TITLE_MAX)).toBe(
        'Goblet squat reps'
      )
    })

    it('rejects blank strings', () => {
      expect(() => normalizeRequiredText('   ', 'Summary', FEEDBACK_TITLE_MAX)).toThrow(
        'Summary is required.'
      )
    })

    it('rejects strings over max length', () => {
      expect(() =>
        normalizeRequiredText('a'.repeat(FEEDBACK_DETAILS_MAX + 1), 'Details', FEEDBACK_DETAILS_MAX)
      ).toThrow(`${FEEDBACK_DETAILS_MAX} characters or fewer`)
    })
  })

  describe('normalizeOptionalText', () => {
    it('returns undefined for missing or whitespace-only input', () => {
      expect(normalizeOptionalText(undefined, 'Note', 100)).toBeUndefined()
      expect(normalizeOptionalText('   ', 'Note', 100)).toBeUndefined()
    })

    it('throws when exceeding max length', () => {
      expect(() => normalizeOptionalText('x'.repeat(101), 'Note', 100)).toThrow(
        '100 characters or fewer'
      )
    })
  })

  describe('truncateOptionalText', () => {
    it('trims and truncates safely', () => {
      expect(truncateOptionalText('  abcdef  ', 4)).toBe('abcd')
      expect(truncateOptionalText('   ', 4)).toBeUndefined()
    })
  })

  describe('option metadata', () => {
    it('exposes the 3 bug severities and 6 feature categories', () => {
      expect(BUG_SEVERITY_OPTIONS.map((o) => o.value)).toEqual(['blocking', 'annoying', 'minor'])
      expect(FEATURE_CATEGORY_OPTIONS.map((o) => o.value)).toEqual([
        'workouts_exercises',
        'program_schedule',
        'progress_maxes',
        'equipment_gym_home',
        'app_experience',
        'other',
      ])
    })
  })
})

describe('feedback rate limit', () => {
  const minute = 60_000
  const now = Date.UTC(2026, 11, 19, 15, 0, 0)

  it('allows 20 an hour', () => {
    expect(FEEDBACK_RATE_LIMIT_MAX).toBe(20)
    expect(FEEDBACK_RATE_LIMIT_WINDOW_MS).toBe(60 * minute)
  })

  it('counts from the oldest submission still in the window', () => {
    // Oldest sent 50 minutes ago: it leaves the window in 10
    const sent = Array.from({ length: 20 }, (_, i) => now - 50 * minute + i * minute)
    expect(minutesUntilFeedbackAllowed(sent, now)).toBe(10)
  })

  it('waits for enough of the oldest to leave when more than the max are in the window', () => {
    // 22 in the window: the 3rd oldest must leave before there is room
    const sent = Array.from({ length: 22 }, (_, i) => now - 59 * minute + i * minute)
    expect(minutesUntilFeedbackAllowed(sent, now)).toBe(3)
  })

  it('rounds up and never says less than a minute', () => {
    expect(minutesUntilFeedbackAllowed([now - 60 * minute + 30_000], now)).toBe(1)
    expect(minutesUntilFeedbackAllowed([now - 60 * minute + 61_000], now)).toBe(2)
  })

  it('says when the athlete can send again', () => {
    expect(feedbackRateLimitMessage(1)).toBe(
      "You've sent a lot of feedback this hour. Thanks! You can send more in about a minute."
    )
    expect(feedbackRateLimitMessage(25)).toBe(
      "You've sent a lot of feedback this hour. Thanks! You can send more in about 25 minutes."
    )
  })
})

describe('athlete-facing refusals', () => {
  it('are ConvexErrors, so production shows the app their text', () => {
    const refusals = [
      () => validateStars(0),
      () => normalizeRequiredText(' ', 'Summary', FEEDBACK_TITLE_MAX),
      () => normalizeOptionalText('x'.repeat(11), 'Note', 10),
    ].map((call) => {
      try {
        call()
        return 'allowed'
      } catch (error) {
        return error instanceof ConvexError
      }
    })
    expect(refusals).toEqual([true, true, true])
  })
})
