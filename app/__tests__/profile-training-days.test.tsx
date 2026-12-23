import React from 'react'
import { ScrollView } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import type { ChangeInput } from '../../convex/trainingDaysChange'

// #266: change training days from Profile. The previews are worked out by the
// app's own planTrainingDaysChange, for an athlete on Monday, Wednesday and
// Friday who finished week 1 of four and opens Profile on Tuesday, January 15.

const mockSave = jest.fn()
const mockPush = jest.fn()
let mockUser: any
let mockNow: any
let mockPlan: Partial<ChangeInput>
/** Choices the server hasn't answered yet, as "1,5". */
let mockLoading: string[]
/** Answers the server hasn't worked with yet: a choice with this many of them. */
let mockLoadingAnswers: number | null
let mockWindow = { width: 402, height: 874, scale: 3, fontScale: 1 }
const mockPreviews = new Map<string, unknown>()

function mockPreview(args: { days: number[]; answers?: ChangeInput['answers']; today: string }) {
  if (mockLoading.includes(args.days.join())) return undefined
  if (args.answers?.length === mockLoadingAnswers) return undefined
  const key = JSON.stringify([args, mockPlan])
  if (!mockPreviews.has(key)) {
    const { planTrainingDaysChange } = jest.requireActual('../../convex/trainingDaysChange')
    const at = new Date(2030, 0, 7, 9).getTime()
    const NAMES = ['', 'Lower Body A', 'Upper Body A', 'Power & Conditioning', 'Lower Body B']
    const { preview } = planTrainingDaysChange({
      program: {
        _id: 'program',
        currentPhase: 'GPP',
        currentWeek: 2,
        currentDay: 1,
        createdAt: at,
        phaseStartDate: at,
        weeksPerPhase: 4,
      },
      intake: { preferredTrainingDaysPerWeek: 3, selectedTrainingDays: [1, 3, 5] },
      isDone: (slot: any) => slot.phase === 'GPP' && slot.week === 1,
      finishedWeeks: new Set([1]),
      openWeeks: new Set(),
      defaultAt: (slot: any) => ({
        templateId: `${slot.phase}${slot.week}${slot.day}`,
        name: NAMES[slot.day] ?? `Workout ${slot.day}`,
      }),
      workoutById: (id: string) => ({ templateId: id, name: id }),
      activeSwaps: [],
      slotOverrides: [],
      dateOverrides: [],
      ...mockPlan,
      days: args.days,
      answers: args.answers ?? [],
      today: args.today,
    })
    mockPreviews.set(key, { status: 'ready', preview })
  }
  return mockPreviews.get(key)
}

const mockProgram = { phase: 'GPP', week: 2, day: 1, skillLevel: 'Moderate', gppCategoryId: 2 }
const mockIntakes = [
  { preferredTrainingDaysPerWeek: 3, yearsOfExperience: 2, completedAt: Date.UTC(2030, 0, 7) },
]
const mockNone: never[] = []
jest.mock('convex/react', () => ({
  useQuery: (name: string, args: any) => {
    if (args === 'skip') return undefined
    if (name === 'getCurrentProgramState') return mockProgram
    if (name === 'getIntakeHistory') return mockIntakes
    if (name === 'getCoreLiftExercises') return mockNone
    if (name === 'getTrainingDays') return mockNow
    if (name === 'previewTrainingDays') return mockPreview(args)
    return undefined
  },
  useMutation: (name: string) => (name === 'saveTrainingDays' ? mockSave : jest.fn()),
}))
jest.mock('../../convex/_generated/api', () => ({
  api: new Proxy({}, { get: () => new Proxy({}, { get: (_t, name) => name }) }),
}))
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush, replace: jest.fn() }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))
const mockToday = new Date(2030, 0, 15, 12)
jest.mock('../../hooks/useCurrentDate', () => ({ useCurrentDate: () => mockToday }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 62, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false }),
}))
jest.mock('../../components/SignOutButton', () => ({
  useSignOut: () => jest.fn(),
  useSignOutFollow: () => {},
}))
jest.mock('../../components/feedback', () => ({
  BugReportSheet: () => null,
  FeatureRequestSheet: () => null,
  RatingFeedbackSheet: () => null,
}))

import ProfilePage from '../(athlete)/profile'
import { STILL_SAVING } from '../../lib/trainingDaysSheet'
import { SCROLL_AFTER_MS } from '../../components/screens/record/TrainingDaysSheet'

const page = () => (
  <TamaguiProvider config={config}>
    <ProfilePage />
  </TamaguiProvider>
)
const SHEET = 'training-days-sheet'
const DAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

function openSheet() {
  const view = render(page())
  fireEvent.press(view.getByTestId('profile-training-days'))
  fireEvent.press(view.getByTestId('profile-training-days-change'))
  const tap = (...days: (keyof typeof DAY)[]) => {
    for (const day of days) fireEvent.press(view.getByTestId(`${SHEET}-day-${DAY[day]}`))
  }
  const save = () => view.getByTestId(`${SHEET}-save`)
  const pressSave = async () => {
    // Not returned: a save under way would hold up the test
    await act(async () => {
      fireEvent.press(save())
    })
  }
  const spoken = () =>
    view
      .getAllByTestId(new RegExp(`^${SHEET}-day-\\d$`))
      .filter((row) => row.props.accessibilityState.selected)
      .map((row) => row.props.accessibilityLabel)
  /** The words beside a day, which its button already says to a screen reader. */
  const caption = (day: number) =>
    view.getByTestId(`${SHEET}-workout-${day}-when`, { includeHiddenElements: true })
  return { view, tap, save, pressSave, spoken, caption }
}
const MOVED_IN_WEEK_3 = {
  dateOverrides: [{ phase: 'GPP' as const, week: 3, day: 3, dateISO: '2030-01-26' }],
}

beforeEach(() => {
  mockUser = { _id: 'user_1', name: 'Maya Torres', email: 'maya@example.com' }
  mockNow = { days: [1, 3, 5], waiting: [] }
  mockPlan = {}
  mockLoading = []
  mockLoadingAnswers = null
  mockWindow = { width: 402, height: 874, scale: 3, fontScale: 1 }
  mockSave.mockReset().mockResolvedValue({ status: 'saved' })
})

describe('Change training days from Profile', () => {
  it('opens from the Training days row on the plan as it is', () => {
    const { view, save, spoken } = openSheet()
    expect(view.getByTestId('profile-training-days-explanation')).toHaveTextContent(
      'Your plan schedules 3 workouts a week: Mon, Wed and Fri.',
      { exact: false }
    )
    // One action in the row
    expect(view.queryByTestId('profile-training-days-learn-more')).toBeNull()
    expect(spoken()).toEqual([
      'Monday, Lower Body A, Jan 21',
      'Wednesday, Upper Body A, Jan 23',
      'Friday, Power & Conditioning, Jan 25',
    ])
    expect(save()).toBeDisabled()
  })

  it('lists no day until it knows the order, so none moves under a finger', () => {
    mockPlan = { intake: { preferredTrainingDaysPerWeek: 3, selectedTrainingDays: [2, 4, 6] } }
    mockNow = { days: [2, 4, 6], waiting: [] }
    mockLoading = ['2,4,6']
    const { view, save } = openSheet()
    const days = () =>
      view
        .queryAllByTestId(new RegExp(`^${SHEET}-day-\\d$`))
        .map((row) => row.props.accessibilityLabel.split(',')[0].slice(0, 3))
    expect(days()).toEqual([])
    expect(save()).toBeDisabled()

    mockLoading = []
    view.rerender(page())
    expect(days()).toEqual(['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon'])
  })

  it('updates the workouts, dates and totals on a tap', () => {
    const { view, tap, save, spoken, caption } = openSheet()
    tap('Wed')
    expect(view.getByTestId(`${SHEET}-intro`)).toHaveTextContent(
      'First week: Jan 21 to Jan 27. This week stays as is.'
    )
    expect(spoken()).toEqual([
      'Monday, Lower Body A, Jan 21',
      'Friday, Upper Body A, Jan 25, was Wednesday',
    ])
    expect(caption(5)).toHaveTextContent('Jan 25, was Wed')
    expect(view.getByTestId(`${SHEET}-leaving`)).toHaveTextContent(
      'Power & ConditioningLeaves every week from Jan 21.'
    )
    expect(view.getByTestId(`${SHEET}-total-week`)).toHaveTextContent('3 to 2 workouts')
    expect(view.getByTestId(`${SHEET}-total-phase`)).toHaveTextContent('12 to 10 workouts')
    expect(save()).toHaveTextContent('Save Mon, Fri')
  })

  it('saves what was shown, then Profile repeats when it starts', async () => {
    const { view, tap, pressSave, caption } = openSheet()
    tap('Sat')
    expect(caption(6)).toHaveTextContent('Jan 26, added to your week')
    mockSave.mockImplementation(async () => {
      mockNow = {
        days: [1, 3, 5],
        waiting: [{ days: [1, 3, 5, 6], phase: 'GPP', week: 3, startDate: '2030-01-21' }],
      }
      mockPlan = {
        dateOverrides: [{ phase: 'GPP', week: 4, day: 2, dateISO: '2030-01-31' }],
      }
      return { status: 'saved' }
    })
    await pressSave()
    expect(mockSave).toHaveBeenCalledWith({
      today: '2030-01-15',
      timezoneOffsetMinutes: mockToday.getTimezoneOffset(),
      days: [1, 3, 5, 6],
      answers: [],
      fingerprint: expect.any(String),
    })
    expect(view.queryByTestId(`${SHEET}-week`)).toBeNull()
    expect(view.getByTestId('profile-training-days-value')).toHaveTextContent(
      '4 a week from Jan 21'
    )
    const row = view.getByTestId('profile-training-days-explanation')
    expect(row).toHaveTextContent('New days start Mon, Jan 21: Mon, Wed, Fri and Sat.', {
      exact: false,
    })
    expect(row).toHaveTextContent('In week 4, Upper Body A is on Thu, Jan 31.', { exact: false })

    // Moved back in Program
    mockPlan = {}
    view.rerender(page())
    expect(view.getByTestId('profile-training-days-explanation')).not.toHaveTextContent('In week', {
      exact: false,
    })
  })

  it('keeps the last day on and says why', () => {
    const { view, tap, spoken } = openSheet()
    tap('Wed', 'Fri', 'Mon')
    expect(spoken()).toEqual(['Monday, Lower Body A, Jan 21'])
    expect(view.getByTestId(`${SHEET}-note`)).toHaveTextContent('Keep at least one day.', {
      exact: false,
    })
    tap('Tue')
    expect(view.queryByTestId(`${SHEET}-note`)).toBeNull()
  })

  it('asks about a moved workout before it can save, and the answer can change', async () => {
    mockPlan = MOVED_IN_WEEK_3
    const { view, tap, save, pressSave } = openSheet()
    tap('Wed')
    expect(view.getByTestId(`${SHEET}-question`)).toHaveTextContent(
      'In week 3 you moved Power & Conditioning to Sat, Jan 26, and your new days have no place for it.',
      { exact: false }
    )
    expect(view.getByTestId(`${SHEET}-gist`)).toHaveTextContent('Choose what happens in week 3.')
    expect(save()).toBeDisabled()
    fireEvent.press(view.getByTestId(`${SHEET}-answer-keep`))
    expect(save()).not.toBeDisabled()
    expect(view.getByTestId(`${SHEET}-answer-keep`).props.accessibilityState.selected).toBe(true)
    fireEvent.press(view.getByTestId(`${SHEET}-answer-plan`))
    await pressSave()
    expect(mockSave.mock.calls[0][0].answers).toEqual([{ id: expect.any(String), answer: 'plan' }])
  })

  it('goes to the question only once the taps stop, so no day moves under a finger', () => {
    jest.useFakeTimers()
    try {
      mockPlan = MOVED_IN_WEEK_3
      const { view, tap } = openSheet()
      // The mock's scroll views share their methods
      const { scrollToEnd } = view.UNSAFE_getAllByType(ScrollView)[0].instance
      scrollToEnd.mockClear()
      tap('Wed')
      act(() => jest.advanceTimersByTime(SCROLL_AFTER_MS - 100))
      tap('Fri')
      act(() => jest.advanceTimersByTime(SCROLL_AFTER_MS - 100))
      expect(view.getByTestId(`${SHEET}-question`)).toBeTruthy()
      expect(scrollToEnd).not.toHaveBeenCalled()
      act(() => jest.advanceTimersByTime(100))
      expect(scrollToEnd).toHaveBeenCalledTimes(1)
    } finally {
      jest.useRealTimers()
    }
  })

  it('asks one week at a time, and an earlier answer can be given again', () => {
    mockPlan = {
      dateOverrides: [
        ...MOVED_IN_WEEK_3.dateOverrides,
        { phase: 'GPP', week: 4, day: 3, dateISO: '2030-02-02' },
      ],
    }
    const { view, tap, save } = openSheet()
    tap('Wed')
    fireEvent.press(view.getByTestId(`${SHEET}-answer-keep`))
    expect(view.getByTestId(`${SHEET}-question`)).toHaveTextContent(/^In week 4/)
    expect(save()).toBeDisabled()
    fireEvent.press(view.getByTestId(`${SHEET}-reask-3`))
    expect(view.getByTestId(`${SHEET}-question`)).toHaveTextContent(/^In week 3/)
    expect(view.queryByTestId(`${SHEET}-reask-3`)).toBeNull()
  })

  it('keeps the sheet and the choice when a save fails, and saves on a second try', async () => {
    mockSave.mockRejectedValueOnce(new Error('offline'))
    const { view, tap, save, pressSave, spoken } = openSheet()
    tap('Wed')
    await pressSave()
    expect(view.getByTestId(`${SHEET}-note`)).toHaveTextContent(
      'Not saved. Your training days have not changed. Check your connection and try again.'
    )
    expect(spoken()).toHaveLength(2)
    expect(save()).toHaveTextContent('Try again')
    await pressSave()
    expect(mockSave).toHaveBeenCalledTimes(2)
    expect(view.queryByTestId(`${SHEET}-week`)).toBeNull()
  })

  it('shows the plan again when it changed before the save', async () => {
    mockPlan = MOVED_IN_WEEK_3
    const { view, tap, save, pressSave } = openSheet()
    tap('Wed')
    fireEvent.press(view.getByTestId(`${SHEET}-answer-keep`))
    mockSave.mockResolvedValueOnce({ status: 'stale' })
    await pressSave()
    expect(view.getByTestId(`${SHEET}-note`)).toHaveTextContent('Your plan changed', {
      exact: false,
    })
    // The question is asked again, about the plan as it is now
    expect(view.getByTestId(`${SHEET}-answer-keep`).props.accessibilityState.selected).toBe(false)
    expect(save()).toBeDisabled()
  })

  it('Cancel leaves everything as it was', () => {
    const { view, tap, spoken } = openSheet()
    tap('Wed', 'Sat')
    fireEvent.press(view.getByTestId(`${SHEET}-cancel`))
    expect(view.queryByTestId(`${SHEET}-week`)).toBeNull()
    fireEvent.press(view.getByTestId('profile-training-days-change'))
    expect(spoken()).toHaveLength(3)
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('says on Profile when a save fails after the sheet closed, and reopens on the choice', async () => {
    let fail = (_: Error) => {}
    mockSave.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
    const { view, tap, pressSave, spoken } = openSheet()
    tap('Wed')
    await pressSave()
    expect(view.getByTestId(`${SHEET}-cancel`)).toHaveTextContent('Close')
    fireEvent.press(view.getByTestId(`${SHEET}-cancel`))
    await act(async () => fail(new Error('offline')))
    expect(view.getByTestId('profile-training-days-explanation')).toHaveTextContent(/^Not saved\./)
    fireEvent.press(view.getByTestId('profile-training-days-change'))
    expect(spoken()).toHaveLength(2)
    expect(view.getByTestId(`${SHEET}-save`)).toHaveTextContent('Try again')
  })

  it('holds Save while a choice loads', () => {
    mockLoading = ['1,5']
    const { view, tap, save, spoken } = openSheet()
    tap('Wed')
    expect(save()).toBeDisabled()
    expect(spoken()).toHaveLength(2)
    mockLoading = []
    view.rerender(page())
    expect(save()).not.toBeDisabled()
  })

  it('takes no answer while the days it is about are loading', () => {
    mockPlan = MOVED_IN_WEEK_3
    const { view, tap, save } = openSheet()
    tap('Wed')
    mockLoading = ['1']
    tap('Fri')
    const keep = () => view.getByTestId(`${SHEET}-answer-keep`)
    fireEvent.press(keep())
    expect(keep().props.accessibilityState.selected).toBe(false)
    mockLoading = []
    view.rerender(page())
    // The answer wasn't kept for the new days
    expect(keep().props.accessibilityState.selected).toBe(false)
    expect(save()).toBeDisabled()
  })

  it('keeps the answered question on screen until the next one is known', () => {
    mockPlan = {
      dateOverrides: [
        ...MOVED_IN_WEEK_3.dateOverrides,
        { phase: 'GPP', week: 4, day: 3, dateISO: '2030-02-02' },
      ],
    }
    const { view, tap } = openSheet()
    const question = () => view.getByTestId(`${SHEET}-question`)
    const chosen = (answer: string) =>
      view.getByTestId(`${SHEET}-answer-${answer}`).props.accessibilityState.selected
    tap('Wed')
    mockLoadingAnswers = 1
    fireEvent.press(view.getByTestId(`${SHEET}-answer-keep`))
    expect(question()).toHaveTextContent(/^In week 3/)
    expect(chosen('keep')).toBe(true)
    // Too early to be an answer about week 4, or another one about week 3
    fireEvent.press(view.getByTestId(`${SHEET}-answer-plan`))
    expect(chosen('keep')).toBe(true)
    mockLoadingAnswers = null
    view.rerender(page())
    expect(question()).toHaveTextContent(/^In week 4/)
    expect(chosen('keep')).toBe(false)
    expect(chosen('plan')).toBe(false)
  })

  it('takes no answer with a day tapped in the same moment', async () => {
    mockPlan = MOVED_IN_WEEK_3
    const { view, tap, pressSave } = openSheet()
    tap('Wed')
    act(() => {
      fireEvent.press(view.getByTestId(`${SHEET}-day-${DAY.Sat}`))
      fireEvent.press(view.getByTestId(`${SHEET}-answer-keep`))
    })
    // Saturday has a place for the moved workout, so there is nothing to ask
    expect(view.queryByTestId(`${SHEET}-question`)).toBeNull()
    await pressSave()
    expect(mockSave.mock.calls[0][0]).toMatchObject({ days: [1, 5, 6], answers: [] })
  })

  it('saves the plan each refusal returned when the open sheet was never told of it', async () => {
    const { view, tap, save, pressSave } = openSheet()
    tap('Wed')
    const { preview } = mockPreview({ days: [1, 5], today: '2030-01-15' }) as any
    for (const fingerprint of ['second', 'third']) {
      mockSave.mockResolvedValueOnce({ status: 'stale', preview: { ...preview, fingerprint } })
      await pressSave()
      expect(view.getByTestId(`${SHEET}-note`)).toHaveTextContent(/Your plan changed/)
      // Android reads the note out because it is in here
      expect(view.getByTestId(`${SHEET}-status`).props.accessibilityLiveRegion).toBe('polite')
      expect(save()).not.toBeDisabled()
    }
    await pressSave()
    const sent = mockSave.mock.calls.map(([args]) => args.fingerprint)
    expect(sent).toEqual([preview.fingerprint, 'second', 'third'])
    expect(view.queryByTestId(`${SHEET}-week`)).toBeNull()
  })

  it('says when a save hangs, in the sheet and on Profile after it closed', async () => {
    jest.useFakeTimers()
    try {
      mockSave.mockReturnValueOnce(new Promise(() => {}))
      const { view, tap, pressSave } = openSheet()
      tap('Wed')
      await pressSave()
      expect(view.queryByTestId(`${SHEET}-note`)).toBeNull()
      act(() => jest.advanceTimersByTime(5000))
      expect(view.getByTestId(`${SHEET}-note`)).toHaveTextContent(STILL_SAVING)
      fireEvent.press(view.getByTestId(`${SHEET}-cancel`))
      expect(view.getByTestId('profile-training-days-explanation')).toHaveTextContent(
        STILL_SAVING,
        { exact: false }
      )
    } finally {
      jest.useRealTimers()
    }
  })

  it('keeps Profile and the open choice while a new day loads', () => {
    const { view, tap, spoken } = openSheet()
    tap('Wed')
    mockNow = undefined
    view.rerender(page())
    expect(spoken()).toHaveLength(2)
    // But never shows one account's days to another
    mockUser = { _id: 'user_2', name: 'Someone Else' }
    view.rerender(page())
    expect(view.queryByTestId('profile-training-days')).toBeNull()
  })

  it('stays closed when a program is back after there was none', () => {
    const { view, tap } = openSheet()
    tap('Wed')
    const before = mockNow
    mockNow = null
    view.rerender(page())
    expect(view.queryByTestId(`${SHEET}-week`)).toBeNull()
    mockNow = before
    view.rerender(page())
    expect(view.queryByTestId(`${SHEET}-week`)).toBeNull()
  })

  it('shows no dates in a phase’s last week, where the check-in sets them', () => {
    mockPlan = { finishedWeeks: new Set([1, 2, 3, 4]) }
    const { view, tap, spoken } = openSheet()
    tap('Wed')
    expect(view.getByTestId(`${SHEET}-intro`)).toHaveTextContent(
      'First week: week 1 of Train, after your check-in. This week stays as is.'
    )
    expect(spoken()).toEqual(['Monday, Lower Body A', 'Friday, Upper Body A, was Wednesday'])
  })

  it('puts one sentence in place of the totals with large text or on a short phone', () => {
    for (const small of [{ fontScale: 1.5 }, { height: 667 }]) {
      mockWindow = { width: 375, height: 874, scale: 2, fontScale: 1, ...small }
      const { view, tap } = openSheet()
      tap('Wed')
      expect(view.queryByTestId(`${SHEET}-total-week`)).toBeNull()
      expect(view.getByTestId(`${SHEET}-gist`)).toHaveTextContent(
        'Power & Conditioning leaves from Jan 21. Build: 12 to 10 workouts.'
      )
      view.unmount()
    }
  })

  it('drops the choice when another account signs in', () => {
    const { view, tap } = openSheet()
    tap('Wed')
    mockUser = { _id: 'user_2', name: 'Someone Else' }
    view.rerender(page())
    expect(view.queryByTestId(`${SHEET}-week`)).toBeNull()
  })

  it('offers no change without a program to change', () => {
    mockNow = null
    const view = render(page())
    fireEvent.press(view.getByTestId('profile-training-days'))
    expect(view.getByTestId('profile-training-days-explanation')).toHaveTextContent(
      'the number of days you said you can train.',
      { exact: false }
    )
    expect(view.queryByTestId('profile-training-days-change')).toBeNull()
  })
})
