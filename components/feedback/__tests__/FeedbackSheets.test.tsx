import React from 'react'
import { Platform, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { act, fireEvent, render as renderNative } from '@testing-library/react-native'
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
    userPrograms: { getCurrentProgramState: 'program' },
  },
}))

let mockProgram: object | undefined
const mockAskProgram = jest.fn()
jest.mock('../../../hooks/useOptionalQuery', () => ({
  useOptionalQuery: (_query: unknown, args: unknown) => {
    mockAskProgram(args)
    return mockProgram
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

import { FeedbackChoices, FeedbackField } from '../FeedbackParts'
import type { FeedbackKind, FeedbackOrigin } from '../opener'
import { RatingPromptSheet } from '../RatingPromptSheet'
import { SendFeedbackSheet, type SendFeedbackSheetProps } from '../SendFeedbackSheet'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

/** The sheet opened from App settings. `render` below taps `kind`'s choice. */
function Sheet({
  kind: _,
  origin,
  onClose = jest.fn(),
  ...rest
}: Partial<Omit<SendFeedbackSheetProps, 'origin'>> & {
  kind?: FeedbackKind
  origin?: FeedbackOrigin
}) {
  return (
    <SendFeedbackSheet
      origin={{ screen: 'settings', control: 'screen', ...origin }}
      onClose={onClose}
      {...rest}
    />
  )
}

/** Renders, then taps the choice a `<Sheet kind>` names. The sheet always opens on Bug. */
function render(...args: Parameters<typeof renderNative>) {
  const view = renderNative(...args)
  const { kind } = args[0].props as { kind?: FeedbackKind }
  if (kind) fireEvent.press(view.getByTestId(`feedback-kind-${kind}`))
  return view
}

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
      fields: ['bug-title-input', 'bug-details-input'],
      submit: 'bug-submit-button',
      sent: mockSubmitBugReport,
      expected: { title: 'Final 0', details: 'Final 1' },
      kind: 'bug',
    },
    {
      fields: ['feature-title-input', 'feature-details-input'],
      submit: 'feature-submit-button',
      sent: mockSubmitFeatureRequest,
      expected: { title: 'Final 0', details: 'Final 1' },
      kind: 'idea',
    },
    {
      fields: ['rating-note-input'],
      submit: 'rating-submit-button',
      sent: mockSubmitRating,
      expected: { note: 'Final 0' },
      kind: 'rating',
    },
  ] as const

  it.each(sheets)(
    '$kind on Android leaves typed text alone, clears it on reopen and sends the last edit',
    async ({ fields, submit, sent, expected, kind }) => {
      const sheet = (open: boolean) => (open ? <Sheet kind={kind} /> : <></>)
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
      fireEvent.press(getByTestId(`feedback-kind-${kind}`))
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

describe('Send feedback', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockPeriod = Symbol()
    mockProgram = undefined
  })

  const EXERCISE: FeedbackOrigin = {
    screen: 'workout_execute',
    control: 'exercise',
    source: 'workout_execute',
    workout: { workoutName: 'Lower Body Foundation', exerciseName: 'Goblet Squat', setNumber: 3 },
  }

  function writeBug(getByTestId: ReturnType<typeof render>['getByTestId']) {
    fireEvent.changeText(getByTestId('bug-title-input'), 'Timer froze')
    fireEvent.changeText(getByTestId('bug-details-input'), 'It stopped at 0:42')
  }
  function writeIdea(getByTestId: ReturnType<typeof render>['getByTestId']) {
    fireEvent.changeText(getByTestId('feature-title-input'), 'Home mode')
    fireEvent.changeText(getByTestId('feature-details-input'), 'Dumbbells only')
  }
  async function press(node: ReturnType<ReturnType<typeof render>['getByTestId']>) {
    await act(async () => {
      fireEvent.press(node)
    })
  }

  describe('Bug, Idea and Rating', () => {
    it('opens on Bug and names the three choices', () => {
      const { getByTestId, getByText } = render(<Sheet />, { wrapper: AllTheProviders })
      expect(getByText('Send feedback')).toBeTruthy()
      expect(getByText('Bug')).toBeTruthy()
      expect(getByText('Idea')).toBeTruthy()
      expect(getByText('Rating')).toBeTruthy()
      expect(getByTestId('feedback-kind-bug').props.accessibilityState).toMatchObject({
        checked: true,
      })
      expect(getByTestId('bug-title-input')).toBeTruthy()
    })

    it.each(['ios', 'android'] as const)(
      'keeps what was typed while the athlete moves between them, on %s',
      (os) => {
        jest.replaceProperty(Platform, 'OS', os)
        try {
          const { getByTestId, queryByTestId } = render(<Sheet />, { wrapper: AllTheProviders })
          const shown = (id: string) => {
            const { value, defaultValue } = getByTestId(id).props
            return value ?? defaultValue
          }
          writeBug(getByTestId)
          fireEvent.press(getByTestId('bug-severity-minor'))
          fireEvent.press(getByTestId('feedback-kind-idea'))
          expect(queryByTestId('bug-title-input')).toBeNull()
          writeIdea(getByTestId)
          fireEvent.press(getByTestId('feature-category-other'))
          fireEvent.press(getByTestId('feedback-kind-rating'))
          fireEvent.press(getByTestId('rating-star-4'))
          fireEvent.changeText(getByTestId('rating-note-input'), 'Clear plan')

          fireEvent.press(getByTestId('feedback-kind-bug'))
          expect([shown('bug-title-input'), shown('bug-details-input')]).toEqual([
            'Timer froze',
            'It stopped at 0:42',
          ])
          const checked = (id: string) => getByTestId(id).props.accessibilityState.checked
          expect(checked('bug-severity-minor')).toBe(true)
          fireEvent.press(getByTestId('feedback-kind-idea'))
          expect([shown('feature-title-input'), shown('feature-details-input')]).toEqual([
            'Home mode',
            'Dumbbells only',
          ])
          expect(checked('feature-category-other')).toBe(true)
          fireEvent.press(getByTestId('feedback-kind-rating'))
          expect(shown('rating-note-input')).toBe('Clear plan')
          expect(checked('rating-star-4')).toBe(true)
        } finally {
          jest.restoreAllMocks()
        }
      }
    )

    it('sends once for two presses in the same frame, and keeps the answer still meanwhile', async () => {
      let resolveSubmit: (value: unknown) => void = () => {}
      mockSubmitRating.mockReturnValueOnce(new Promise((resolve) => (resolveSubmit = resolve)))
      const view = render(<Sheet kind="rating" />, { wrapper: AllTheProviders })
      fireEvent.press(view.getByTestId('rating-star-3'))
      act(() => {
        const send = view.getByTestId('rating-submit-button')
        fireEvent.press(send)
        fireEvent.press(send)
      })
      expect(mockSubmitRating).toHaveBeenCalledTimes(1)
      fireEvent.press(view.getByTestId('rating-star-5'))
      expect(view.getByTestId('rating-star-label')).toHaveTextContent('Okay')
      expect(view.getByTestId('rating-star-5').props.accessibilityState.disabled).toBe(true)
      await act(async () => resolveSubmit({ ratingId: 'rating_2' }))
    })

    it('holds the choices while one is sending, and drops its error on a switch', async () => {
      let fail: (error: Error) => void = () => {}
      mockSubmitBugReport.mockImplementationOnce(
        () => new Promise((_resolve, reject) => (fail = reject))
      )
      const { getByTestId, queryByTestId } = render(<Sheet />, { wrapper: AllTheProviders })
      writeBug(getByTestId)
      await press(getByTestId('bug-submit-button'))
      fireEvent.press(getByTestId('feedback-kind-idea'))
      expect(getByTestId('bug-title-input')).toBeTruthy()
      await act(async () => fail(new Error('offline')))
      expect(getByTestId('bug-error')).toBeTruthy()
      fireEvent.press(getByTestId('feedback-kind-idea'))
      expect(queryByTestId('feature-error')).toBeNull()
      fireEvent.press(getByTestId('feedback-kind-bug'))
      expect(queryByTestId('bug-error')).toBeNull()
    })
  })

  describe('Rating', () => {
    it('sends the stars, the note and the program, thanks the athlete, and never asks for a store review', async () => {
      mockProgram = { phase: 'GPP', week: 2, day: 1, skillLevel: 'Novice', sportName: 'Soccer' }
      const onClose = jest.fn()
      const { getByTestId, queryByText } = render(<Sheet kind="rating" onClose={onClose} />, {
        wrapper: AllTheProviders,
      })
      expect(queryByText(/App Store|Google Play/i)).toBeNull()
      expect(getByTestId('rating-submit-button').props.accessibilityState).toMatchObject({
        disabled: true,
      })
      fireEvent.press(getByTestId('rating-star-5'))
      fireEvent.changeText(getByTestId('rating-note-input'), ' Super clean workout flow ')
      await press(getByTestId('rating-submit-button'))

      expect(mockSubmitRating.mock.calls).toEqual([
        [
          {
            stars: 5,
            note: 'Super clean workout flow',
            trigger: 'profile_manual',
            context: expect.objectContaining({
              screenRoute: 'settings',
              programContext: { phase: 'GPP', week: 2, day: 1, skillLevel: 'Novice' },
            }),
          },
        ],
      ])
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
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('shows only the placeholder on the note, and still names it for a screen reader', () => {
      const { getByTestId, queryByText } = render(<Sheet kind="rating" />, {
        wrapper: AllTheProviders,
      })
      expect(getByTestId('rating-note-input').props).toMatchObject({
        placeholder: 'Quick thoughts for the team...',
        accessibilityLabel: 'Note (optional)',
      })
      expect(queryByText('Note (optional)')).toBeNull()
    })

    it('does not track a rating submitted while opted out after a later opt-in', async () => {
      mockPeriod = null
      mockSubmitRating.mockImplementationOnce(async () => {
        mockPeriod = Symbol()
      })
      const { getByTestId } = render(<Sheet kind="rating" />, { wrapper: AllTheProviders })
      fireEvent.press(getByTestId('rating-star-4'))
      await press(getByTestId('rating-submit-button'))
      expect(mockSubmitRating).toHaveBeenCalledTimes(1)
      expect(mockTrackFeedback).not.toHaveBeenCalled()
    })
  })

  describe('the rating the app asks for by itself', () => {
    it('shows only the rating, and sends it as the prompt', async () => {
      const onSent = jest.fn()
      const onDismiss = jest.fn()
      const { getByTestId, getByText, queryByTestId } = render(
        <RatingPromptSheet onSent={onSent} onDismiss={onDismiss} />,
        { wrapper: AllTheProviders }
      )
      expect(getByText('How’s AsraFit feeling?')).toBeTruthy()
      expect(queryByTestId('feedback-kind-bug')).toBeNull()
      fireEvent.press(getByTestId('rating-star-4'))
      await press(getByTestId('rating-submit-button'))
      expect(mockSubmitRating).toHaveBeenCalledWith(
        expect.objectContaining({
          stars: 4,
          trigger: 'post_workout_prompt',
          context: expect.objectContaining({ screenRoute: 'today' }),
        })
      )
      expect(onSent).toHaveBeenCalledTimes(1)
      expect(onDismiss).not.toHaveBeenCalled()
    })

    it('records a dismissal from Not now', () => {
      const onDismiss = jest.fn()
      const { getByTestId } = render(
        <RatingPromptSheet onSent={jest.fn()} onDismiss={onDismiss} />,
        { wrapper: AllTheProviders }
      )
      fireEvent.press(getByTestId('rating-dismiss-button'))
      expect(onDismiss).toHaveBeenCalledTimes(1)
    })

    it('records the dismissal when the athlete closes it while a rating is still sending', async () => {
      let rejectSubmit: (error: Error) => void = () => {}
      mockSubmitRating.mockImplementationOnce(
        () => new Promise((_resolve, reject) => (rejectSubmit = reject))
      )
      const onDismiss = jest.fn()
      const { getByTestId, getByLabelText } = render(
        <RatingPromptSheet onSent={jest.fn()} onDismiss={onDismiss} />,
        { wrapper: AllTheProviders }
      )
      fireEvent.press(getByTestId('rating-star-4'))
      await press(getByTestId('rating-submit-button'))
      fireEvent.press(getByLabelText('Close'))
      expect(onDismiss).toHaveBeenCalledTimes(1)

      // The send then fails (e.g. the hourly limit); the dismissal still stands
      await act(async () => rejectSubmit(new Error('Too many submissions')))
      expect(onDismiss).toHaveBeenCalledTimes(1)
    })
  })

  describe('Bug', () => {
    it('says what goes with it from an exercise, and sends exactly that', async () => {
      const onClose = jest.fn()
      const { getByTestId, getByText } = render(
        <Sheet origin={EXERCISE} onClose={onClose} sport="soccer" scheme="chalkboard" />,
        { wrapper: AllTheProviders }
      )
      expect(
        getByText(
          'Sent with your account, app version, Lower Body Foundation, Goblet Squat and set 3. Leave out health and personal details.'
        )
      ).toBeTruthy()
      writeBug(getByTestId)
      fireEvent.press(getByTestId('bug-severity-blocking'))
      await press(getByTestId('bug-submit-button'))

      expect(mockSubmitBugReport.mock.calls).toEqual([
        [
          {
            title: 'Timer froze',
            details: 'It stopped at 0:42',
            severity: 'blocking',
            source: 'workout_execute',
            control: 'exercise',
            context: {
              screenRoute: 'workout_execute',
              appVersion: expect.any(String),
              platform: expect.any(String),
            },
            workoutContext: EXERCISE.workout,
          },
        ],
      ])
      // #287: only the kind, severity and source. Never the text, screen or workout.
      expect(mockTrackFeedback.mock.calls).toEqual([
        [{ kind: 'bug_report', severity: 'blocking', source: 'workout_execute' }],
      ])
      expect(mockToastShow).toHaveBeenCalledWith('Bug report sent', {
        message: expect.any(String),
        customData: { sportTheme: { sport: 'soccer', scheme: 'chalkboard' } },
      })
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('starts at Blocking from an error screen', async () => {
      const { getByTestId } = render(
        <SendFeedbackSheet origin={{ screen: 'program', control: 'error' }} onClose={jest.fn()} />,
        { wrapper: AllTheProviders }
      )
      expect(getByTestId('bug-severity-blocking').props.accessibilityState.checked).toBe(true)
      writeBug(getByTestId)
      await press(getByTestId('bug-submit-button'))
      expect(mockSubmitBugReport).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'error_boundary', severity: 'blocking' })
      )
    })

    it('signed out: only the bug form, no program query, and only what the line says is sent', async () => {
      const previous = process.env.EXPO_PUBLIC_CONVEX_URL
      process.env.EXPO_PUBLIC_CONVEX_URL = 'https://example.convex.cloud'
      const request = jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce({ status: 429 } as Response)
        .mockResolvedValueOnce({ status: 200, json: async () => ({ ok: true }) } as Response)
      try {
        const onClose = jest.fn()
        const { getByTestId, getByText, queryByTestId } = render(
          <Sheet
            anonymous
            origin={{
              screen: 'sign_in',
              control: 'screen',
              source: 'screen',
              workout: { exerciseName: 'Hidden' },
            }}
            onClose={onClose}
          />,
          { wrapper: AllTheProviders }
        )
        expect(queryByTestId('feedback-kind-idea')).toBeNull()
        expect(mockAskProgram).toHaveBeenCalledWith('skip')
        expect(mockAskProgram).not.toHaveBeenCalledWith({})
        expect(
          getByText(
            'Sent with your app version and the screen you’re on. Leave out sign-in codes, health and personal details.'
          )
        ).toBeTruthy()
        fireEvent.changeText(getByTestId('bug-title-input'), ' No code ')
        fireEvent.changeText(getByTestId('bug-details-input'), 'Waited ten minutes')
        await press(getByTestId('bug-submit-button'))
        expect(getByTestId('bug-error')).toBeTruthy()
        expect(onClose).not.toHaveBeenCalled()
        expect(getByTestId('bug-title-input').props.value).toBe(' No code ')
        expect(getByTestId('bug-details-input').props.value).toBe('Waited ten minutes')
        await press(getByTestId('bug-submit-button'))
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
        expect(onClose).toHaveBeenCalledTimes(1)
        expect(mockSubmitBugReport).not.toHaveBeenCalled()
        expect(mockTrackFeedback.mock.calls).toEqual([
          [{ kind: 'bug_report', severity: 'annoying', source: 'screen' }],
        ])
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
      const onClose = jest.fn()
      const { getByTestId, getByLabelText, rerender } = render(<Sheet onClose={onClose} />, {
        wrapper: AllTheProviders,
      })
      writeBug(getByTestId)
      await press(getByTestId('bug-submit-button'))

      // Offline: the send is still pending, but Close still works
      fireEvent.press(getByLabelText('Close'))
      expect(onClose).toHaveBeenCalledTimes(1)
      rerender(<></>)
      rerender(<Sheet onClose={onClose} />)
      await act(async () => resolveSubmit({ bugReportId: 'bug_2' }))
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(mockToastShow).toHaveBeenCalledTimes(1)
    })

    it('does not track a failed send', async () => {
      mockSubmitBugReport.mockRejectedValueOnce(new Error('offline'))
      const { getByTestId } = render(<Sheet />, { wrapper: AllTheProviders })
      writeBug(getByTestId)
      await press(getByTestId('bug-submit-button'))
      expect(getByTestId('bug-error')).toBeTruthy()
      expect(mockTrackFeedback).not.toHaveBeenCalled()
    })

    it('does not track a report sent across an opt-out or account switch', async () => {
      mockSubmitBugReport.mockImplementationOnce(async () => {
        mockPeriod = Symbol()
        return { bugReportId: 'bug_3' }
      })
      const { getByTestId } = render(<Sheet />, { wrapper: AllTheProviders })
      writeBug(getByTestId)
      await press(getByTestId('bug-submit-button'))
      expect(mockSubmitBugReport).toHaveBeenCalledTimes(1)
      expect(mockTrackFeedback).not.toHaveBeenCalled()
    })
  })

  describe('Idea', () => {
    it('sends the area, title and details, then thanks the athlete', async () => {
      const onClose = jest.fn()
      const { getByTestId } = render(
        <Sheet kind="idea" onClose={onClose} sport="track" scheme="whiteboard" />,
        { wrapper: AllTheProviders }
      )
      const disabled = () =>
        getByTestId('feature-submit-button').props.accessibilityState.disabled as boolean
      expect(disabled()).toBe(true)
      fireEvent.press(getByTestId('feature-category-equipment_gym_home'))
      writeIdea(getByTestId)
      expect(disabled()).toBe(false)
      await press(getByTestId('feature-submit-button'))

      expect(mockSubmitFeatureRequest.mock.calls).toEqual([
        [
          {
            category: 'equipment_gym_home',
            title: 'Home mode',
            details: 'Dumbbells only',
            context: expect.objectContaining({ screenRoute: 'settings' }),
          },
        ],
      ])
      expect(mockTrackFeedback).toHaveBeenCalledWith({
        kind: 'feature_request',
        category: 'equipment_gym_home',
        source: 'screen',
      })
      expect(mockToastShow).toHaveBeenCalledWith('Idea sent!', {
        message: expect.any(String),
        customData: { sportTheme: { sport: 'track-sprints-jumps', scheme: 'whiteboard' } },
      })
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('does not attribute an idea to another account after a switch', async () => {
      mockSubmitFeatureRequest.mockImplementationOnce(async () => {
        mockPeriod = Symbol()
      })
      const { getByTestId } = render(<Sheet kind="idea" />, { wrapper: AllTheProviders })
      writeIdea(getByTestId)
      await press(getByTestId('feature-submit-button'))
      expect(mockSubmitFeatureRequest).toHaveBeenCalledTimes(1)
      expect(mockTrackFeedback).not.toHaveBeenCalled()
    })
  })

  describe('on the design system', () => {
    it.each(['chalkboard', 'whiteboard'] as const)(
      'sits on the instrument ground with one filled button and Close as text, on %s',
      (scheme) => {
        const theme = sportTheme('soccer', scheme)
        const { getByTestId, getAllByTestId, getByLabelText } = render(
          <Sheet kind="idea" sport="soccer" scheme={scheme} />,
          { wrapper: AllTheProviders }
        )
        expect(flatStyle(getAllByTestId('feedback-sheet-frame')[0]).backgroundColor).toBe(
          theme.instrumentBackground.hex
        )
        expect(flatStyle(getByLabelText('Close')).backgroundColor).toBe('transparent')
        expect(flatStyle(getByTestId('feature-submit-button')).backgroundColor).toBe(
          theme.button.hex
        )

        // What is chosen takes the marker as its stroke, never a fill
        for (const [on, off] of [
          ['feedback-kind-idea', 'feedback-kind-bug'],
          ['feature-category-workouts_exercises', 'feature-category-other'],
        ]) {
          const chosen = getByTestId(on)
          expect(chosen.props.accessibilityState).toMatchObject({ checked: true })
          expect(flatStyle(chosen).borderColor).toBe(theme.marker.hex)
          expect(flatStyle(chosen).backgroundColor).toBe('transparent')
          expect(flatStyle(getByTestId(off)).borderColor).not.toBe(theme.marker.hex)
        }
      }
    )

    it('fills chosen stars with the words colour, not the marker, and names the rating in words', () => {
      const theme = sportTheme('basketball', 'whiteboard')
      const { getByTestId, UNSAFE_root } = render(
        <Sheet kind="rating" sport="basketball" scheme="whiteboard" />,
        { wrapper: AllTheProviders }
      )
      expect(getByTestId('rating-star-label').props.children).toBe('Tap a star to rate')
      fireEvent.press(getByTestId('rating-star-4'))
      expect(getByTestId('rating-star-label').props.children).toBe('Really good')
      expect(getByTestId('rating-star-4').props.accessibilityState).toMatchObject({ checked: true })
      const filledWith = (hex: string) =>
        UNSAFE_root.findAll(
          (node) =>
            typeof node.props.fill === 'string' &&
            node.props.fill.toLowerCase() === hex.toLowerCase()
        )
      // Whiteboard: the words are ink
      expect(filledWith(theme.ink.hex).length).toBeGreaterThanOrEqual(4)
      expect(filledWith(theme.marker.hex)).toHaveLength(0)
    })
  })

  describe('a refused send', () => {
    const LIMIT =
      "You've sent a lot of feedback this hour. Thanks! You can send more in about 40 minutes."
    // What a production app receives: the message hidden, the ConvexError's data kept
    const limited = () => {
      const error = new ConvexError(LIMIT)
      error.message = '[CONVEX M(feedback:submitBugReport)] [Request ID: abc] Server Error'
      return error
    }
    const KINDS = [
      {
        kind: 'bug',
        write: writeBug,
        send: 'bug-submit-button',
        error: 'bug-error',
        mutation: mockSubmitBugReport,
        words: 'Could not send your report. Try again.',
      },
      {
        kind: 'idea',
        write: writeIdea,
        send: 'feature-submit-button',
        error: 'feature-error',
        mutation: mockSubmitFeatureRequest,
        words: 'Could not send idea. Please try again.',
      },
      {
        kind: 'rating',
        write: (getByTestId: ReturnType<typeof render>['getByTestId']) =>
          fireEvent.press(getByTestId('rating-star-4')),
        send: 'rating-submit-button',
        error: 'rating-error',
        mutation: mockSubmitRating,
        words: 'Could not send rating. Please try again.',
      },
    ] as const

    it.each(KINDS)(
      '$kind: says when they can send again, and never shows raw Convex text',
      async ({ kind, write, send, error, mutation, words }) => {
        const { getByTestId } = render(<Sheet kind={kind} />, { wrapper: AllTheProviders })
        write(getByTestId)
        mutation.mockRejectedValueOnce(limited())
        await press(getByTestId(send))
        expect(getByTestId(error).props).toMatchObject({ role: 'alert', children: LIMIT })

        mutation.mockRejectedValueOnce(
          new Error('[CONVEX M(feedback:x)] [Request ID: abc] Server Error')
        )
        await press(getByTestId(send))
        expect(getByTestId(error).props.children).toBe(words)
        expect(mockToastShow).not.toHaveBeenCalled()
      }
    )

    it.each([
      { ...KINDS[0], title: 'Bug report not sent' },
      { ...KINDS[1], title: 'Idea not sent' },
      { ...KINDS[2], title: 'Rating not sent' },
    ])(
      '$kind: a toast says it was not sent when it fails after the sheet closed',
      async ({ kind, write, send, mutation, title }) => {
        for (const [failure, message] of [
          [limited(), LIMIT],
          [
            new Error('[CONVEX M(feedback:x)] [Request ID: abc] Server Error'),
            'Please send it again.',
          ],
        ] as const) {
          mockToastShow.mockClear()
          let reject: (error: Error) => void = () => {}
          mutation.mockImplementationOnce(() => new Promise((_resolve, no) => (reject = no)))
          const view = render(<Sheet kind={kind} sport="soccer" scheme="chalkboard" />, {
            wrapper: AllTheProviders,
          })
          write(view.getByTestId)
          await press(view.getByTestId(send))
          view.unmount()
          expect(mockToastShow).not.toHaveBeenCalled()
          await act(async () => reject(failure))
          // Nothing else: never what the athlete wrote
          expect(mockToastShow.mock.calls).toEqual([
            [
              title,
              { message, customData: { sportTheme: { sport: 'soccer', scheme: 'chalkboard' } } },
            ],
          ])
        }
        expect(mockTrackFeedback).not.toHaveBeenCalled()
      }
    )

    it('leaves a sheet opened since then without the old error', async () => {
      let reject: (error: Error) => void = () => {}
      mockSubmitBugReport.mockImplementationOnce(() => new Promise((_resolve, no) => (reject = no)))
      const { getByTestId, queryByTestId, rerender } = render(<Sheet />, {
        wrapper: AllTheProviders,
      })
      writeBug(getByTestId)
      await press(getByTestId('bug-submit-button'))
      rerender(<></>)
      rerender(<Sheet />)
      await act(async () => reject(limited()))
      expect(queryByTestId('bug-error')).toBeNull()
      expect(mockToastShow).toHaveBeenCalledTimes(1)
    })
  })
})
