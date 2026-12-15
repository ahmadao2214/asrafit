import React from 'react'
import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { sportTheme } from '../../../lib/sportTokens'

const mockSubmitRating = jest.fn().mockResolvedValue({ ratingId: 'rating_1' })
const mockSubmitBugReport = jest.fn().mockResolvedValue({ bugReportId: 'bug_1' })
const mockSubmitFeatureRequest = jest.fn().mockResolvedValue({ featureRequestId: 'feat_1' })
const mockToastShow = jest.fn()

jest.mock('convex/react', () => ({
  useMutation: (name: string) => {
    if (name === 'submitRating') return mockSubmitRating
    if (name === 'submitBugReport') return mockSubmitBugReport
    if (name === 'submitFeatureRequest') return mockSubmitFeatureRequest
    return jest.fn()
  },
}))

jest.mock('../../../convex/_generated/api', () => ({
  api: {
    feedback: {
      submitRating: 'submitRating',
      submitBugReport: 'submitBugReport',
      submitFeatureRequest: 'submitFeatureRequest',
    },
  },
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('@tamagui/toast', () => ({
  useToastController: () => ({ show: mockToastShow }),
}))

jest.mock('../../../lib/haptics', () => ({
  selectionFeedback: jest.fn(),
}))

jest.mock('../../../lib/analytics', () => ({
  analytics: {
    trackFeedbackSubmitted: jest.fn(),
    getSessionId: jest.fn(() => 'ph_session_abc'),
  },
}))

import { RatingFeedbackSheet } from '../RatingFeedbackSheet'
import { BugReportSheet } from '../BugReportSheet'
import { FeatureRequestSheet } from '../FeatureRequestSheet'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

// Sheet mount + Tamagui animations take ~5s on a cold CI runner.
jest.setTimeout(20000)

describe('Feedback sheets', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('RatingFeedbackSheet', () => {
    it('submits a private 1-5 star rating + optional note, shows toast, and never prompts a store review', async () => {
      const onOpenChange = jest.fn()
      const { getByTestId, queryByText } = render(
        <RatingFeedbackSheet
          open
          onOpenChange={onOpenChange}
          trigger="profile_manual"
          screenRoute="/(athlete)/profile"
        />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})

      expect(queryByText(/App Store|Google Play/i)).toBeNull()

      fireEvent.press(getByTestId('rating-star-5'))
      fireEvent.changeText(getByTestId('rating-note-input'), 'Super clean workout flow')

      await act(async () => {
        fireEvent.press(getByTestId('rating-submit-button'))
      })

      expect(mockSubmitRating).toHaveBeenCalledTimes(1)
      expect(mockSubmitRating.mock.calls[0][0]).toMatchObject({
        stars: 5,
        note: 'Super clean workout flow',
        trigger: 'profile_manual',
        context: expect.objectContaining({ screenRoute: '/(athlete)/profile' }),
      })
      expect(mockToastShow).toHaveBeenCalledWith('Thanks for the rating!', {
        message: expect.stringContaining('WanderFit team'),
      })
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('calls onDismiss when dismissing a post-workout auto-prompt', async () => {
      const onOpenChange = jest.fn()
      const onDismiss = jest.fn()
      const { getByTestId } = render(
        <RatingFeedbackSheet
          open
          onOpenChange={onOpenChange}
          trigger="post_workout_prompt"
          screenRoute="/(athlete)"
          onDismiss={onDismiss}
        />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})

      fireEvent.press(getByTestId('rating-dismiss-button'))
      expect(onDismiss).toHaveBeenCalledTimes(1)
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('records the dismissal when the athlete closes the auto-prompt while a rating is still sending', async () => {
      let rejectSubmit: (error: Error) => void = () => {}
      mockSubmitRating.mockImplementationOnce(
        () => new Promise((_resolve, reject) => (rejectSubmit = reject))
      )
      const onDismiss = jest.fn()
      const { getByTestId, getByLabelText } = render(
        <RatingFeedbackSheet
          open
          onOpenChange={jest.fn()}
          trigger="post_workout_prompt"
          screenRoute="/(athlete)"
          onDismiss={onDismiss}
        />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})
      fireEvent.press(getByTestId('rating-star-4'))
      await act(async () => {
        fireEvent.press(getByTestId('rating-submit-button'))
      })

      fireEvent.press(getByLabelText('Close'))
      expect(onDismiss).toHaveBeenCalledTimes(1)

      // The send then fails (e.g. the hourly limit); the dismissal still stands
      await act(async () => {
        rejectSubmit(new Error('Too many submissions'))
      })
      expect(onDismiss).toHaveBeenCalledTimes(1)
    })
  })

  describe('BugReportSheet', () => {
    it("lets the athlete close mid-send, and a late success doesn't close a reopened sheet", async () => {
      let resolveSubmit: (value: unknown) => void = () => {}
      mockSubmitBugReport.mockImplementationOnce(
        () => new Promise((resolve) => (resolveSubmit = resolve))
      )
      const onOpenChange = jest.fn()
      const sheet = (open: boolean) => (
        <BugReportSheet
          open={open}
          onOpenChange={onOpenChange}
          source="profile"
          screenRoute="/(athlete)/profile"
        />
      )
      const { getByTestId, getByLabelText, rerender } = render(sheet(true), {
        wrapper: AllTheProviders,
      })
      await act(async () => {})
      fireEvent.changeText(getByTestId('bug-title-input'), 'Timer froze')
      fireEvent.changeText(getByTestId('bug-details-input'), 'Rest timer stopped at 0:42')
      await act(async () => {
        fireEvent.press(getByTestId('bug-submit-button'))
      })

      // Offline: the send is still pending, but Close still works
      fireEvent.press(getByLabelText('Close'))
      expect(onOpenChange).toHaveBeenCalledWith(false)
      rerender(sheet(false))
      rerender(sheet(true))
      onOpenChange.mockClear()

      await act(async () => {
        resolveSubmit({ bugReportId: 'bug_2' })
      })
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('attaches workout context, severity, and PostHog session ID on submit', async () => {
      const onOpenChange = jest.fn()
      const { getByTestId, getByText } = render(
        <BugReportSheet
          open
          onOpenChange={onOpenChange}
          source="workout_execute"
          screenRoute="/(athlete)/workout/execute/[id]"
          workoutContext={{
            gppSessionId: 'sess_1' as any,
            templateId: 'tmpl_1' as any,
            exerciseId: 'ex_1' as any,
            exerciseName: 'Goblet Squat',
          }}
        />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})

      expect(getByText('Linked to: Goblet Squat')).toBeTruthy()

      fireEvent.changeText(getByTestId('bug-title-input'), 'Too many sets')
      fireEvent.changeText(getByTestId('bug-details-input'), 'Prescribed 6x12 on day 1')
      fireEvent.press(getByTestId('bug-severity-blocking'))

      await act(async () => {
        fireEvent.press(getByTestId('bug-submit-button'))
      })

      expect(mockSubmitBugReport).toHaveBeenCalledTimes(1)
      expect(mockSubmitBugReport.mock.calls[0][0]).toMatchObject({
        title: 'Too many sets',
        details: 'Prescribed 6x12 on day 1',
        severity: 'blocking',
        source: 'workout_execute',
        posthogSessionId: 'ph_session_abc',
        workoutContext: {
          gppSessionId: 'sess_1',
          templateId: 'tmpl_1',
          exerciseId: 'ex_1',
          exerciseName: 'Goblet Squat',
        },
      })
      expect(mockToastShow).toHaveBeenCalledWith('Bug report sent', {
        message: expect.any(String),
      })
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  describe('FeatureRequestSheet', () => {
    it('submits selected category, title, and details with confirmation toast only', async () => {
      const onOpenChange = jest.fn()
      const { getByTestId } = render(
        <FeatureRequestSheet open onOpenChange={onOpenChange} screenRoute="/(athlete)/profile" />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})

      fireEvent.press(getByTestId('feature-category-equipment_gym_home'))
      fireEvent.changeText(getByTestId('feature-title-input'), 'Home dumbbell mode')
      fireEvent.changeText(getByTestId('feature-details-input'), 'Swap barbell moves at home')

      await act(async () => {
        fireEvent.press(getByTestId('feature-submit-button'))
      })

      expect(mockSubmitFeatureRequest).toHaveBeenCalledTimes(1)
      expect(mockSubmitFeatureRequest.mock.calls[0][0]).toMatchObject({
        category: 'equipment_gym_home',
        title: 'Home dumbbell mode',
        details: 'Swap barbell moves at home',
      })
      expect(mockToastShow).toHaveBeenCalledWith('Idea sent!', {
        message: expect.any(String),
      })
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })
  describe('on the design system', () => {
    it.each(['chalkboard', 'whiteboard'] as const)(
      'sits on the instrument ground with one filled button and Close as text, on %s',
      async (scheme) => {
        const theme = sportTheme('soccer', scheme)
        const { getByTestId, getAllByTestId, getByLabelText } = render(
          <FeatureRequestSheet
            open
            onOpenChange={jest.fn()}
            screenRoute="/(athlete)/profile"
            sport="soccer"
            scheme={scheme}
          />,
          { wrapper: AllTheProviders }
        )
        await act(async () => {})

        expect(
          flatStyle(getAllByTestId('feature-request-sheet-sheet-frame')[0]).backgroundColor
        ).toBe(theme.instrumentBackground.hex)
        const close = getByLabelText('Close')
        expect(flatStyle(close).backgroundColor).toBe('transparent')
        expect(flatStyle(getByTestId('feature-submit-button')).backgroundColor).toBe(
          theme.button.hex
        )

        // The chosen area takes the marker as its stroke, never a fill
        const chosen = getByTestId('feature-category-workouts_exercises')
        expect(chosen.props.accessibilityState).toMatchObject({ checked: true })
        expect(flatStyle(chosen).borderColor).toBe(theme.marker.hex)
        expect(flatStyle(chosen).backgroundColor).toBe('transparent')
        expect(flatStyle(getByTestId('feature-category-other')).borderColor).not.toBe(
          theme.marker.hex
        )
      }
    )

    it('keeps send disabled until both fields have words, and reads a failed send as an alert', async () => {
      mockSubmitFeatureRequest.mockRejectedValueOnce(new Error('Too many submissions'))
      const { getByTestId } = render(
        <FeatureRequestSheet open onOpenChange={jest.fn()} screenRoute="/(athlete)/profile" />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})

      expect(getByTestId('feature-submit-button').props.accessibilityState).toMatchObject({
        disabled: true,
      })
      fireEvent.changeText(getByTestId('feature-title-input'), 'Home mode')
      fireEvent.changeText(getByTestId('feature-details-input'), 'Dumbbells only')
      expect(getByTestId('feature-submit-button').props.accessibilityState).toMatchObject({
        disabled: false,
      })

      await act(async () => {
        fireEvent.press(getByTestId('feature-submit-button'))
      })
      const error = getByTestId('feature-error')
      expect(error.props.role).toBe('alert')
      expect(error.props.children).toBe('Too many submissions')
    })

    it('fills chosen stars with the words colour, not the marker, and names the rating in words', async () => {
      const theme = sportTheme('basketball', 'whiteboard')
      const { getByTestId, UNSAFE_root } = render(
        <RatingFeedbackSheet
          open
          onOpenChange={jest.fn()}
          trigger="profile_manual"
          screenRoute="/(athlete)/profile"
          sport="basketball"
          scheme="whiteboard"
        />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})
      expect(getByTestId('rating-star-label').props.children).toBe('Tap a star to rate')
      fireEvent.press(getByTestId('rating-star-4'))
      expect(getByTestId('rating-star-label').props.children).toBe('Really good')
      expect(getByTestId('rating-star-4').props.accessibilityState).toMatchObject({ checked: true })
      // Four stars filled with the words colour; the marker is never a fill
      const filledWith = (hex: string) =>
        UNSAFE_root.findAll(
          (node) =>
            typeof node.props.fill === 'string' &&
            node.props.fill.toLowerCase() === hex.toLowerCase()
        )
      // Whiteboard: the words are ink
      expect(filledWith(theme.ink.hex).length).toBeGreaterThanOrEqual(4)
      expect(filledWith(theme.marker.hex)).toHaveLength(0)
      expect(
        UNSAFE_root.findAll((node) => String(node.props.fill ?? '').toUpperCase() === '#F59E0B')
      ).toHaveLength(0)
    })
  })
})
