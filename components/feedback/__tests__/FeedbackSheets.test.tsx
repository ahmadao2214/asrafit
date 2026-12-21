import React from 'react'
import { Platform, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { sportTheme } from '../../../lib/sportTokens'
import { ConvexError } from 'convex/values'

const mockSubmitRating = jest.fn().mockResolvedValue({ ratingId: 'rating_1' })
const mockSubmitBugReport = jest.fn().mockResolvedValue({ bugReportId: 'bug_1' })
const mockSubmitFeatureRequest = jest.fn().mockResolvedValue({ featureRequestId: 'feat_1' })
const mockToastShow = jest.fn()
const mockTrackFeedback = jest.fn()
let mockPeriod: symbol | null = null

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
    get capturePeriod() {
      return mockPeriod
    },
    trackFeedbackSubmitted: (...args: unknown[]) => mockTrackFeedback(...args),
    getSessionId: jest.fn(() => 'ph_session_abc'),
  },
}))

import { RatingFeedbackSheet } from '../RatingFeedbackSheet'
import { BugReporter } from '../BugAction'
import { BugReportSheet } from '../BugReportSheet'
import { FeatureRequestSheet } from '../FeatureRequestSheet'
import { FeedbackChoices, FeedbackField } from '../FeedbackParts'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

// Sheet mount + Tamagui animations take ~5s on a cold CI runner.
jest.setTimeout(20000)

describe('FeedbackChoices', () => {
  it('keeps one text weight when a choice is picked, so its neighbours stay put', () => {
    const { getByText } = render(
      <FeedbackChoices
        label="Size"
        options={[
          { value: 'a', label: 'Small' },
          { value: 'b', label: 'Large' },
        ]}
        value="a"
        onChange={jest.fn()}
        testIDPrefix="size"
      />,
      { wrapper: AllTheProviders }
    )
    // Everything that sets the label's size, on whichever node carries it.
    const style = (label: string) => {
      let node: ReturnType<typeof getByText> | null = getByText(label)
      const found: Record<string, unknown> = {}
      for (let depth = 0; node && depth < 3; depth++, node = node.parent) {
        const { fontWeight, fontFamily, fontSize } = { ...node.props, ...flatStyle(node) }
        Object.assign(found, JSON.parse(JSON.stringify({ fontWeight, fontFamily, fontSize })))
      }
      return found
    }
    expect(style('Small').fontWeight).toBeDefined()
    expect(style('Small')).toEqual(style('Large'))
  })
})

// Jest has no native cursor. These tests cover the Android workaround: no text sent
// back to the field while the athlete types (#387).
describe('typing in a feedback field', () => {
  const reported = jest.fn()

  function Field({ initial = '', maxLength = 20 }: { initial?: string; maxLength?: number }) {
    const [draft, set] = React.useState(initial)
    return (
      <FeedbackField
        androidUncontrolled
        label="Short summary"
        value={draft}
        onChangeText={(text) => {
          reported(text)
          set(text)
        }}
        maxLength={maxLength}
        countdownFrom={maxLength}
        testID="field"
      />
    )
  }

  beforeEach(() => {
    reported.mockClear()
    jest.replaceProperty(Platform, 'OS', 'android')
  })
  afterEach(() => jest.restoreAllMocks())

  it('never sends typed or deleted text back to the field on Android', () => {
    const { getByTestId, getByText } = render(<Field initial="Timer froze" />, {
      wrapper: AllTheProviders,
    })
    const edits = ['Timer froz', 'Timer fro', 'Tier fro', 'Ter fro']
    const sent = edits.map((text) => {
      fireEvent.changeText(getByTestId('field'), text)
      const { value, defaultValue } = getByTestId('field').props
      return { value, defaultValue }
    })
    expect(sent).toEqual(edits.map(() => ({ value: undefined, defaultValue: 'Timer froze' })))
    expect(reported.mock.calls.flat()).toEqual(edits)
    // The countdown still follows the typing
    expect(getByText('13 characters left')).toBeTruthy()
  })

  it('keeps the limit on Android, in the field and in what it reports', () => {
    const { getByTestId } = render(<Field maxLength={5} />, { wrapper: AllTheProviders })
    expect(getByTestId('field').props.maxLength).toBe(5)
    fireEvent.changeText(getByTestId('field'), 'Timer froze')
    expect(reported).toHaveBeenLastCalledWith('Timer')
  })

  it('keeps other Android inputs such as account deletion controlled by default', () => {
    const { getByTestId } = render(
      <FeedbackField
        label="Confirm"
        value="DELETE"
        onChangeText={jest.fn()}
        maxLength={32}
        testID="confirm"
      />,
      { wrapper: AllTheProviders }
    )
    expect(getByTestId('confirm').props.value).toBe('DELETE')
  })

  it('stays controlled on iOS', () => {
    jest.replaceProperty(Platform, 'OS', 'ios')
    const { getByTestId } = render(<Field />, { wrapper: AllTheProviders })
    fireEvent.changeText(getByTestId('field'), 'Timer froze')
    expect(getByTestId('field').props.value).toBe('Timer froze')
  })

  const sheets = [
    {
      name: 'bug',
      fields: ['bug-title-input', 'bug-details-input'],
      submit: 'bug-submit-button',
      sent: mockSubmitBugReport,
      expected: { title: 'Final 0', details: 'Final 1' },
      sheet: (open: boolean) => (
        <BugReportSheet
          open={open}
          onOpenChange={jest.fn()}
          source="profile"
          screenRoute="profile"
        />
      ),
    },
    {
      name: 'idea',
      fields: ['feature-title-input', 'feature-details-input'],
      submit: 'feature-submit-button',
      sent: mockSubmitFeatureRequest,
      expected: { title: 'Final 0', details: 'Final 1' },
      sheet: (open: boolean) => (
        <FeatureRequestSheet open={open} onOpenChange={jest.fn()} screenRoute="profile" />
      ),
    },
    {
      name: 'rating',
      fields: ['rating-note-input'],
      submit: 'rating-submit-button',
      sent: mockSubmitRating,
      expected: { note: 'Final 0' },
      sheet: (open: boolean) => (
        <RatingFeedbackSheet
          open={open}
          onOpenChange={jest.fn()}
          trigger="profile_manual"
          screenRoute="profile"
        />
      ),
    },
  ]

  it.each(sheets)(
    'the $name sheet on Android leaves typed text alone, clears it on reopen and sends the last edit',
    async ({ fields, submit, sent, expected, sheet }) => {
      sent.mockClear()
      const { getByTestId, queryByDisplayValue, queryByTestId, rerender } = render(sheet(true), {
        wrapper: AllTheProviders,
      })
      await act(async () => {})
      for (const id of fields) {
        fireEvent.changeText(getByTestId(id), 'Old draft')
        const { value, defaultValue } = getByTestId(id).props
        expect({ id, value, defaultValue }).toEqual({ id, value: undefined, defaultValue: '' })
      }

      rerender(sheet(false))
      rerender(sheet(true))
      await act(async () => {})
      expect(queryByDisplayValue('Old draft')).toBeNull()
      expect(fields.map((id) => getByTestId(id).props.defaultValue)).toEqual(fields.map(() => ''))

      fields.forEach((id, i) => {
        fireEvent.changeText(getByTestId(id), `Final ${i} x`)
        fireEvent.changeText(getByTestId(id), `Final ${i}`)
      })
      if (queryByTestId('rating-star-4')) fireEvent.press(getByTestId('rating-star-4'))
      await act(async () => {
        fireEvent.press(getByTestId(submit))
      })
      expect(sent).toHaveBeenCalledWith(expect.objectContaining(expected))
    }
  )
})

describe('Feedback sheets', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockPeriod = Symbol()
  })

  describe('RatingFeedbackSheet', () => {
    it('does not track a rating submitted while opted out after a later opt-in', async () => {
      mockPeriod = null
      mockSubmitRating.mockImplementationOnce(async () => {
        mockPeriod = Symbol()
      })
      const { getByTestId } = render(
        <RatingFeedbackSheet
          open
          onOpenChange={jest.fn()}
          trigger="profile_manual"
          screenRoute="/(athlete)/profile"
        />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})
      fireEvent.press(getByTestId('rating-star-4'))
      await act(async () => {
        fireEvent.press(getByTestId('rating-submit-button'))
      })
      expect(mockSubmitRating).toHaveBeenCalledTimes(1)
      expect(mockTrackFeedback).not.toHaveBeenCalled()
    })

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
      expect(mockTrackFeedback).toHaveBeenCalledWith({
        kind: 'rating',
        stars: 5,
        source: 'profile_manual',
      })
      // No sport given: the toast falls back like the sheet does, to the
      // default sport on the device scheme (light in Jest → whiteboard).
      expect(mockToastShow).toHaveBeenCalledWith('Thanks for the rating!', {
        message: expect.stringContaining('AsraFit team'),
        customData: { sportTheme: { sport: 'basketball', scheme: 'whiteboard' } },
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
    it('defaults to the previous screen from Profile and lets the athlete change it', async () => {
      const { getByTestId, getByText } = render(
        <BugReporter.Provider
          value={{ current: 'profile', previous: 'program', open: jest.fn(), reporting: false }}
        >
          <BugReportSheet open onOpenChange={jest.fn()} source="profile" screenRoute="profile" />
        </BugReporter.Provider>,
        { wrapper: AllTheProviders }
      )
      expect(getByText('About Program · Change')).toBeTruthy()
      // The chosen screen is sent, so the preview of what's sent lists it.
      expect(within(getByTestId('bug-preview')).getByTestId('bug-change-subject')).toBeTruthy()
      fireEvent.press(getByTestId('bug-change-subject'))
      expect(within(getByTestId('bug-preview')).getByTestId('bug-subject-history')).toBeTruthy()
      fireEvent.press(getByTestId('bug-subject-history'))
      expect(getByText('About History · Change')).toBeTruthy()
      fireEvent.changeText(getByTestId('bug-title-input'), 'Summary')
      fireEvent.changeText(getByTestId('bug-details-input'), 'Details')
      await act(async () => {
        fireEvent.press(getByTestId('bug-submit-button'))
      })
      expect(mockSubmitBugReport).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'profile',
          subjectScreen: 'history',
          control: 'profile',
          context: expect.objectContaining({ screenRoute: 'profile' }),
        })
      )
    })

    it('keeps anonymous drafts on failure and retries with only the previewed fields', async () => {
      const previous = process.env.EXPO_PUBLIC_CONVEX_URL
      process.env.EXPO_PUBLIC_CONVEX_URL = 'https://example.convex.cloud'
      const request = jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce({ status: 429 } as Response)
        .mockResolvedValueOnce({ status: 200, json: async () => ({ ok: true }) } as Response)
      try {
        const close = jest.fn()
        const { getByTestId, queryByText } = render(
          <BugReportSheet
            anonymous
            open
            source="screen"
            screenRoute="sign_in"
            control="screen"
            onOpenChange={close}
            workoutContext={{ exerciseName: 'Hidden' }}
          />,
          { wrapper: AllTheProviders }
        )
        expect(queryByText('Hidden')).toBeNull()
        fireEvent.changeText(getByTestId('bug-title-input'), ' No code ')
        fireEvent.changeText(getByTestId('bug-details-input'), 'Waited ten minutes')
        await act(async () => {
          fireEvent.press(getByTestId('bug-submit-button'))
        })
        expect(getByTestId('bug-error')).toBeTruthy()
        expect(close).not.toHaveBeenCalled()
        expect(getByTestId('bug-title-input').props.value).toBe(' No code ')
        expect(getByTestId('bug-details-input').props.value).toBe('Waited ten minutes')
        await act(async () => {
          fireEvent.press(getByTestId('bug-submit-button'))
        })
        expect(request).toHaveBeenCalledTimes(2)
        const firstHeaders = new Headers(request.mock.calls[0][1]?.headers)
        const nextHeaders = new Headers(request.mock.calls[1][1]?.headers)
        expect(firstHeaders.get('Idempotency-Key')).toBeTruthy()
        expect(nextHeaders.get('Idempotency-Key')).toBe(firstHeaders.get('Idempotency-Key'))
        expect(request.mock.calls[1][0]).toBe('https://example.convex.site/bug-report')
        expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({
          title: 'No code',
          details: 'Waited ten minutes',
          severity: 'annoying',
          screenRoute: 'sign_in',
          control: 'screen',
          appVersion: expect.any(String),
          platform: expect.any(String),
        })
        expect(close).toHaveBeenCalledWith(false)
        expect(mockSubmitBugReport).not.toHaveBeenCalled()
      } finally {
        request.mockRestore()
        if (previous === undefined) delete process.env.EXPO_PUBLIC_CONVEX_URL
        else process.env.EXPO_PUBLIC_CONVEX_URL = previous
      }
    })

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
          screenRoute="profile"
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

    it('previews and submits only the displayed workout context and severity', async () => {
      const onOpenChange = jest.fn()
      const { getByTestId, getByText } = render(
        <BugReportSheet
          open
          onOpenChange={onOpenChange}
          source="workout_execute"
          screenRoute="workout_execute"
          workoutContext={{
            workoutName: 'Lower Body Foundation',
            setNumber: 3,
            exerciseName: 'Goblet Squat',
          }}
          sport="soccer"
          scheme="chalkboard"
        />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})

      expect(getByText('Goblet Squat')).toBeTruthy()
      expect(getByText('Set 3')).toBeTruthy()
      expect(getByText('Lower Body Foundation')).toBeTruthy()
      expect(getByText('Workout in progress · Exercise button')).toBeTruthy()

      fireEvent.changeText(getByTestId('bug-title-input'), 'Too many sets')
      fireEvent.changeText(getByTestId('bug-details-input'), 'Prescribed 6x12 on day 1')
      fireEvent.press(getByTestId('bug-severity-blocking'))

      await act(async () => {
        fireEvent.press(getByTestId('bug-submit-button'))
      })

      expect(mockSubmitBugReport).toHaveBeenCalledTimes(1)
      expect(mockSubmitBugReport.mock.calls[0][0]).toEqual({
        title: 'Too many sets',
        details: 'Prescribed 6x12 on day 1',
        severity: 'blocking',
        source: 'workout_execute',
        control: 'exercise',
        context: {
          screenRoute: 'workout_execute',
          appVersion: expect.any(String),
          platform: expect.any(String),
        },
        workoutContext: {
          workoutName: 'Lower Body Foundation',
          setNumber: 3,
          exerciseName: 'Goblet Squat',
        },
      })
      expect(mockToastShow).toHaveBeenCalledWith('Bug report sent', {
        message: expect.any(String),
        customData: { sportTheme: { sport: 'soccer', scheme: 'chalkboard' } },
      })
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
    // #287: 819c8362 dropped this event from bug reports. It carries only
    // the kind, severity and source, never the text, screen or workout.
    describe('feedback_submitted', () => {
      const fill = (getByTestId: ReturnType<typeof render>['getByTestId']) => {
        fireEvent.changeText(getByTestId('bug-title-input'), 'Jane at jane@x.co')
        fireEvent.changeText(getByTestId('bug-details-input'), 'Squat froze on set 3')
      }

      it('tracks a sent report with no text, screen or workout context', async () => {
        const { getByTestId } = render(
          <BugReportSheet
            open
            onOpenChange={jest.fn()}
            source="workout_execute"
            screenRoute="workout_execute"
            workoutContext={{ workoutName: 'Lower Body Foundation', exerciseName: 'Goblet Squat' }}
          />,
          { wrapper: AllTheProviders }
        )
        await act(async () => {})
        fill(getByTestId)
        fireEvent.press(getByTestId('bug-severity-blocking'))
        await act(async () => {
          fireEvent.press(getByTestId('bug-submit-button'))
        })
        expect(mockTrackFeedback.mock.calls).toEqual([
          [{ kind: 'bug_report', severity: 'blocking', source: 'workout_execute' }],
        ])
      })

      it('tracks a signed-out report the same way', async () => {
        const previous = process.env.EXPO_PUBLIC_CONVEX_URL
        process.env.EXPO_PUBLIC_CONVEX_URL = 'https://example.convex.cloud'
        const request = jest
          .spyOn(globalThis, 'fetch')
          .mockResolvedValue({ status: 200, json: async () => ({ ok: true }) } as Response)
        try {
          const { getByTestId } = render(
            <BugReportSheet
              anonymous
              open
              onOpenChange={jest.fn()}
              source="screen"
              screenRoute="sign_in"
            />,
            { wrapper: AllTheProviders }
          )
          await act(async () => {})
          fill(getByTestId)
          await act(async () => {
            fireEvent.press(getByTestId('bug-submit-button'))
          })
          expect(mockTrackFeedback.mock.calls).toEqual([
            [{ kind: 'bug_report', severity: 'annoying', source: 'screen' }],
          ])
        } finally {
          request.mockRestore()
          if (previous === undefined) delete process.env.EXPO_PUBLIC_CONVEX_URL
          else process.env.EXPO_PUBLIC_CONVEX_URL = previous
        }
      })

      it('does not track a failed send', async () => {
        mockSubmitBugReport.mockRejectedValueOnce(new Error('offline'))
        const { getByTestId } = render(
          <BugReportSheet open onOpenChange={jest.fn()} source="profile" screenRoute="profile" />,
          { wrapper: AllTheProviders }
        )
        await act(async () => {})
        fill(getByTestId)
        await act(async () => {
          fireEvent.press(getByTestId('bug-submit-button'))
        })
        expect(getByTestId('bug-error')).toBeTruthy()
        expect(mockTrackFeedback).not.toHaveBeenCalled()
      })

      it('does not track a report sent across an opt-out or account switch', async () => {
        mockSubmitBugReport.mockImplementationOnce(async () => {
          mockPeriod = Symbol()
          return { bugReportId: 'bug_3' }
        })
        const { getByTestId } = render(
          <BugReportSheet open onOpenChange={jest.fn()} source="profile" screenRoute="profile" />,
          { wrapper: AllTheProviders }
        )
        await act(async () => {})
        fill(getByTestId)
        await act(async () => {
          fireEvent.press(getByTestId('bug-submit-button'))
        })
        expect(mockSubmitBugReport).toHaveBeenCalledTimes(1)
        expect(mockTrackFeedback).not.toHaveBeenCalled()
      })
    })
  })

  describe('FeatureRequestSheet', () => {
    it('does not attribute a feature request to another account after a switch', async () => {
      mockSubmitFeatureRequest.mockImplementationOnce(async () => {
        mockPeriod = Symbol()
      })
      const { getByTestId } = render(
        <FeatureRequestSheet open onOpenChange={jest.fn()} screenRoute="/(athlete)/profile" />,
        { wrapper: AllTheProviders }
      )
      await act(async () => {})
      fireEvent.changeText(getByTestId('feature-title-input'), 'Home mode')
      fireEvent.changeText(getByTestId('feature-details-input'), 'Dumbbells only')
      await act(async () => {
        fireEvent.press(getByTestId('feature-submit-button'))
      })
      expect(mockSubmitFeatureRequest).toHaveBeenCalledTimes(1)
      expect(mockTrackFeedback).not.toHaveBeenCalled()
    })

    it('submits selected category, title, and details with confirmation toast only', async () => {
      const onOpenChange = jest.fn()
      const { getByTestId } = render(
        <FeatureRequestSheet
          open
          onOpenChange={onOpenChange}
          screenRoute="/(athlete)/profile"
          sport="track"
          scheme="whiteboard"
        />,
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
        customData: { sportTheme: { sport: 'track-sprints-jumps', scheme: 'whiteboard' } },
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
      mockSubmitFeatureRequest.mockRejectedValueOnce(new ConvexError('Too many submissions'))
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

describe('a refused submit', () => {
  const LIMIT =
    "You've sent a lot of feedback this hour. Thanks! You can send more in about 40 minutes."
  // What a production app receives: the message hidden, the ConvexError's data kept
  const limited = () => {
    const error = new ConvexError(LIMIT)
    error.message = '[CONVEX M(feedback:submitBugReport)] [Request ID: abc] Server Error'
    return error
  }
  const serverError = () =>
    new Error('[CONVEX M(feedback:submitFeatureRequest)] [Request ID: abc] Server Error')

  beforeEach(() => {
    jest.clearAllMocks()
    mockPeriod = Symbol()
  })

  async function sendBug() {
    const screen = render(
      <BugReportSheet
        open
        onOpenChange={jest.fn()}
        source="workout_execute"
        screenRoute="workout_execute"
      />,
      { wrapper: AllTheProviders }
    )
    await act(async () => {})
    fireEvent.changeText(screen.getByTestId('bug-title-input'), 'Timer froze')
    fireEvent.changeText(screen.getByTestId('bug-details-input'), 'It stopped at 0:42')
    await act(async () => {
      fireEvent.press(screen.getByTestId('bug-submit-button'))
    })
    return screen
  }

  async function sendIdea() {
    const screen = render(
      <FeatureRequestSheet open onOpenChange={jest.fn()} screenRoute="/(athlete)/profile" />,
      { wrapper: AllTheProviders }
    )
    await act(async () => {})
    fireEvent.changeText(screen.getByTestId('feature-title-input'), 'Home mode')
    fireEvent.changeText(screen.getByTestId('feature-details-input'), 'Dumbbells only')
    await act(async () => {
      fireEvent.press(screen.getByTestId('feature-submit-button'))
    })
    return screen
  }

  it('tells the athlete when they can send another bug report', async () => {
    mockSubmitBugReport.mockRejectedValueOnce(limited())
    const { getByText, queryByText } = await sendBug()
    expect(getByText(LIMIT)).toBeTruthy()
    expect(queryByText(/Server Error/)).toBeNull()
    expect(mockToastShow).not.toHaveBeenCalled()
  })

  it('tells the athlete when they can send another idea', async () => {
    mockSubmitFeatureRequest.mockRejectedValueOnce(limited())
    const { getByText, queryByText } = await sendIdea()
    expect(getByText(LIMIT)).toBeTruthy()
    expect(queryByText(/Server Error/)).toBeNull()
    expect(mockToastShow).not.toHaveBeenCalled()
  })

  it('tells the athlete when they can send another rating', async () => {
    mockSubmitRating.mockRejectedValueOnce(limited())
    const { getByTestId, getByText, queryByText } = render(
      <RatingFeedbackSheet
        open
        onOpenChange={jest.fn()}
        trigger="profile_manual"
        screenRoute="/(athlete)/profile"
      />,
      { wrapper: AllTheProviders }
    )
    await act(async () => {})
    fireEvent.press(getByTestId('rating-star-4'))
    await act(async () => {
      fireEvent.press(getByTestId('rating-submit-button'))
    })
    expect(getByText(LIMIT)).toBeTruthy()
    expect(queryByText(/Server Error/)).toBeNull()
    expect(mockToastShow).not.toHaveBeenCalled()
  })

  it('shows the sheet’s own words, never raw Convex text, for any other failure', async () => {
    mockSubmitBugReport.mockRejectedValueOnce(serverError())
    const bug = await sendBug()
    expect(bug.getByText('Could not send your report. Try again.')).toBeTruthy()
    expect(bug.queryByText(/CONVEX/)).toBeNull()
    bug.unmount()

    mockSubmitFeatureRequest.mockRejectedValueOnce(serverError())
    const idea = await sendIdea()
    expect(idea.getByText('Could not send idea. Please try again.')).toBeTruthy()
    expect(idea.queryByText(/CONVEX/)).toBeNull()
  })
})
