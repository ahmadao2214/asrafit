import React from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'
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
const mockPreviews = new Map<string, unknown>()

function mockPreview(args: { days: number[]; answers?: ChangeInput['answers']; today: string }) {
  if (mockLoading.includes(args.days.join())) return undefined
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
import { NOT_SAVED, STILL_SAVING } from '../../lib/trainingDaysSheet'

const page = () => (
  <TamaguiProvider config={config}>
    <ProfilePage />
  </TamaguiProvider>
)
const SHEET = 'training-days-sheet'
const DAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

function openSheet() {
  const view = render(page())
  const row = () => view.getByTestId('profile-training-days')
  const value = () => view.getByTestId('profile-training-days-value')
  fireEvent.press(row())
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
  const close = () => fireEvent.press(view.getByTestId(`${SHEET}-close`))
  const isOpen = () => view.queryByTestId(`${SHEET}-days`) !== null
  const chosen = () =>
    view
      .getAllByTestId(new RegExp(`^${SHEET}-day-\\d$`))
      .filter((day) => day.props.accessibilityState.selected)
      .map((day) => day.props.accessibilityLabel.slice(0, 3))
  const line = () => view.getByTestId(`${SHEET}-line`)
  const note = () => view.getByTestId(`${SHEET}-note`)
  return { view, row, value, tap, save, pressSave, close, isOpen, chosen, line, note }
}
const waitingFrom = (days: number[], startDate: string | null) => ({
  days: [1, 3, 5],
  waiting: [{ days, phase: 'GPP', week: 3, startDate }],
})

beforeEach(() => {
  mockUser = { _id: 'user_1', name: 'Maya Torres', email: 'maya@example.com' }
  mockNow = { days: [1, 3, 5], waiting: [] }
  mockPlan = {}
  mockLoading = []
  mockSave.mockReset().mockResolvedValue({ status: 'saved' })
})

describe('Change training days from Profile', () => {
  it('opens from the row, with the days as they are and nothing to save', () => {
    const { view, chosen, line, save } = openSheet()
    // One tap: no explanation in between
    expect(view.queryByTestId('profile-training-days-explanation')).toBeNull()
    expect(chosen()).toEqual(['Mon', 'Wed', 'Fri'])
    expect(line()).toHaveTextContent(/^$/)
    expect(save()).toBeDisabled()
  })

  it('shows the days, when they start and Save, and no workouts', () => {
    mockPlan = {
      dateOverrides: [{ phase: 'GPP' as const, week: 3, day: 3, dateISO: '2030-01-26' }],
    }
    const { view, tap, chosen, line, save } = openSheet()
    tap('Wed')
    expect(chosen()).toEqual(['Mon', 'Fri'])
    expect(line()).toHaveTextContent(/^Starts Jan 21$/)
    expect(save()).not.toBeDisabled()
    const words = within(view.getByTestId(`${SHEET}-dialog`))
      .getAllByText(/./)
      .map((text) => [text.props.children].flat().join(''))
    expect(words).toEqual(['Training days', 'Close', ...'MTWTFSS', 'Starts Jan 21', 'Save'])
  })

  it('has nothing to save once the days are back as they were', () => {
    const { tap, line, save } = openSheet()
    tap('Wed', 'Wed')
    expect(line()).toHaveTextContent(/^$/)
    expect(save()).toBeDisabled()
  })

  it('saves, closes, and the row says when the days start', async () => {
    const { tap, pressSave, isOpen, value } = openSheet()
    tap('Sat')
    mockSave.mockImplementation(async () => {
      mockNow = waitingFrom([1, 3, 5, 6], '2030-01-21')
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
    expect(isOpen()).toBe(false)
    expect(value()).toHaveTextContent('4 a week from Jan 21')
  })

  it('starts from the days that are waiting, and says when', () => {
    mockNow = waitingFrom([1, 5], '2030-01-21')
    // A new save would start a week later: a workout of that week is done early
    mockPlan = { openWeeks: new Set([3]) }
    const { chosen, line, save } = openSheet()
    expect(chosen()).toEqual(['Mon', 'Fri'])
    expect(line()).toHaveTextContent('Starts Jan 21')
    expect(save()).toBeDisabled()
  })

  it('keeps the last day on', () => {
    const { view, tap, chosen } = openSheet()
    tap('Wed', 'Fri', 'Mon')
    expect(chosen()).toEqual(['Mon'])
    expect(view.getByTestId(`${SHEET}-day-1`).props.accessibilityHint).toBe('Keep at least one day')
  })

  it('keeps a workout the athlete moved without asking', async () => {
    mockPlan = {
      dateOverrides: [
        { phase: 'GPP', week: 3, day: 3, dateISO: '2030-01-26' },
        { phase: 'GPP', week: 4, day: 3, dateISO: '2030-02-02' },
      ],
    }
    const { tap, pressSave } = openSheet()
    tap('Wed')
    await pressSave()
    expect(mockSave.mock.calls[0][0].answers).toEqual([
      { id: expect.stringMatching(/^GPP-3-/), answer: 'keep' },
      { id: expect.stringMatching(/^GPP-4-/), answer: 'keep' },
    ])
  })

  it('closes without a change', () => {
    const { row, tap, close, isOpen, chosen } = openSheet()
    tap('Wed', 'Sat')
    close()
    expect(isOpen()).toBe(false)
    fireEvent.press(row())
    expect(chosen()).toEqual(['Mon', 'Wed', 'Fri'])
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('keeps the choice when a save fails, and saves on a second try', async () => {
    mockSave.mockRejectedValueOnce(new Error('offline'))
    const { tap, pressSave, chosen, note, isOpen } = openSheet()
    tap('Wed')
    await pressSave()
    expect(note()).toHaveTextContent(NOT_SAVED)
    expect(chosen()).toEqual(['Mon', 'Fri'])
    await pressSave()
    expect(mockSave).toHaveBeenCalledTimes(2)
    expect(isOpen()).toBe(false)
  })

  it('says on Profile when a save fails after the sheet closed, and reopens on the choice', async () => {
    let fail = (_: Error) => {}
    mockSave.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
    const { row, value, tap, pressSave, close, chosen, note } = openSheet()
    tap('Wed')
    await pressSave()
    close()
    expect(value()).toHaveTextContent('Saving…')
    await act(async () => fail(new Error('offline')))
    expect(value()).toHaveTextContent('Not saved')
    fireEvent.press(row())
    expect(chosen()).toEqual(['Mon', 'Fri'])
    expect(note()).toHaveTextContent(NOT_SAVED)
    // Seen now, so the row is back to the days
    close()
    expect(value()).toHaveTextContent('3 a week')
  })

  it('saves a choice whose preview is still loading as soon as it is here', async () => {
    mockLoading = ['1,5']
    const { view, tap, pressSave } = openSheet()
    tap('Wed')
    await pressSave()
    expect(mockSave).not.toHaveBeenCalled()
    // A tap during the save doesn't change what is saved, and the tiles say so
    tap('Mon')
    expect(view.getByTestId(`${SHEET}-day-1`).props.accessibilityState.disabled).toBe(true)
    mockLoading = []
    await act(async () => view.rerender(page()))
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockSave.mock.calls[0][0].days).toEqual([1, 5])
  })

  it('still saves when the sheet closes before the preview is here', async () => {
    mockLoading = ['1,5']
    const { view, tap, pressSave, close } = openSheet()
    tap('Wed')
    await pressSave()
    close()
    mockLoading = []
    await act(async () => view.rerender(page()))
    expect(mockSave).toHaveBeenCalledTimes(1)
  })

  it('sends a plan that changed again as it is now, when the start is the same', async () => {
    const { tap, pressSave, isOpen } = openSheet()
    tap('Wed')
    const { preview } = mockPreview({ days: [1, 5], today: '2030-01-15' }) as any
    mockSave.mockResolvedValueOnce({
      status: 'stale',
      preview: { ...preview, fingerprint: 'second' },
    })
    await pressSave()
    const sent = mockSave.mock.calls.map(([args]) => args.fingerprint)
    expect(sent).toEqual([preview.fingerprint, 'second'])
    expect(isOpen()).toBe(false)
  })

  it('shows a new start before it saves', async () => {
    const { view, tap, pressSave, note, isOpen } = openSheet()
    tap('Wed')
    const { preview } = mockPreview({ days: [1, 5], today: '2030-01-15' }) as any
    const later = {
      ...preview,
      fingerprint: 'later',
      firstWeek: { ...preview.firstWeek, week: 4, startDate: '2030-01-28' },
    }
    mockSave.mockResolvedValueOnce({ status: 'stale', preview: later })
    await pressSave()
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(note()).toHaveTextContent('Not saved. New days now start Jan 28.')
    // Android reads the note out because it is in here
    expect(view.getByTestId(`${SHEET}-status`).props.accessibilityLiveRegion).toBe('polite')
    await pressSave()
    expect(mockSave.mock.calls[1][0].fingerprint).toBe('later')
    expect(isOpen()).toBe(false)
  })

  it('does not save a start the athlete has not seen', async () => {
    const { view, tap, pressSave, line, note, isOpen } = openSheet()
    tap('Wed')
    expect(line()).toHaveTextContent('Starts Jan 21')
    // The next choice starts later, and Save is tapped before the sheet knows
    mockLoading = ['1']
    tap('Fri')
    await pressSave()
    mockPlan = { openWeeks: new Set([3]) }
    mockLoading = []
    await act(async () => view.rerender(page()))
    expect(mockSave).not.toHaveBeenCalled()
    expect(note()).toHaveTextContent('Not saved. New days now start Jan 28.')
    await pressSave()
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(isOpen()).toBe(false)
  })

  it('waits with Save until the first start is on screen', async () => {
    mockLoading = ['1,3,5', '1,5']
    const { view, tap, save, pressSave, line } = openSheet()
    tap('Wed')
    expect(save()).toBeDisabled()
    await pressSave()
    mockLoading = []
    await act(async () => view.rerender(page()))
    expect(mockSave).not.toHaveBeenCalled()
    expect(line()).toHaveTextContent('Starts Jan 21')
    expect(save()).toBeEnabled()
  })

  it('keeps its answers when it sends a changed plan again', async () => {
    mockPlan = { dateOverrides: [{ phase: 'GPP', week: 3, day: 3, dateISO: '2030-01-26' }] }
    const { tap, pressSave, isOpen } = openSheet()
    tap('Wed')
    // The server leaves out of its preview what the save already answered
    mockSave.mockImplementationOnce(async ({ days, answers, today }: any) => {
      const { preview } = mockPreview({ days, answers, today }) as any
      expect(preview.conflicts).toEqual([])
      return { status: 'stale', preview: { ...preview, fingerprint: 'second' } }
    })
    await pressSave()
    const [first, second] = mockSave.mock.calls.map(([args]) => args.answers)
    expect(first).toEqual([{ id: expect.stringMatching(/^GPP-3-/), answer: 'keep' }])
    expect(second).toEqual(first)
    expect(isOpen()).toBe(false)
  })

  it('drops a save that has not gone when the program does', async () => {
    mockLoading = ['1,5']
    const { view, tap, pressSave, value } = openSheet()
    tap('Wed')
    await pressSave()
    const before = mockNow
    mockNow = null
    await act(async () => view.rerender(page()))
    mockNow = before
    mockLoading = []
    await act(async () => view.rerender(page()))
    expect(mockSave).not.toHaveBeenCalled()
    expect(value()).toHaveTextContent('3 a week')
  })

  it('forgets a failed save when its program goes', async () => {
    mockSave.mockRejectedValueOnce(new Error('offline'))
    const { view, tap, pressSave, note, value } = openSheet()
    tap('Wed')
    await pressSave()
    expect(note()).toHaveTextContent(/^Not saved/)
    const before = mockNow
    mockNow = null
    await act(async () => view.rerender(page()))
    mockNow = before
    await act(async () => view.rerender(page()))
    expect(value()).toHaveTextContent('3 a week')
  })

  it('says when a save hangs', async () => {
    jest.useFakeTimers()
    try {
      mockSave.mockReturnValueOnce(new Promise(() => {}))
      const { view, tap, pressSave, note } = openSheet()
      tap('Wed')
      await pressSave()
      expect(view.queryByTestId(`${SHEET}-note`)).toBeNull()
      act(() => jest.advanceTimersByTime(5000))
      expect(note()).toHaveTextContent(STILL_SAVING)
    } finally {
      jest.useRealTimers()
    }
  })

  it('keeps Profile and the open choice while a new day loads', () => {
    const { view, tap, chosen } = openSheet()
    tap('Wed')
    mockNow = undefined
    view.rerender(page())
    expect(chosen()).toEqual(['Mon', 'Fri'])
    // But never shows one account's days to another
    mockUser = { _id: 'user_2', name: 'Someone Else' }
    view.rerender(page())
    expect(view.queryByTestId('profile-training-days')).toBeNull()
  })

  it('stays closed when a program is back after there was none', () => {
    const { view, tap, isOpen } = openSheet()
    tap('Wed')
    const before = mockNow
    mockNow = null
    view.rerender(page())
    expect(isOpen()).toBe(false)
    mockNow = before
    view.rerender(page())
    expect(isOpen()).toBe(false)
  })

  it('gives no date in a phase’s last week, where the check-in sets it', () => {
    mockPlan = { finishedWeeks: new Set([1, 2, 3, 4]) }
    const { tap, line } = openSheet()
    tap('Wed')
    expect(line()).toHaveTextContent('Starts after check-in')
  })

  it('drops the choice when another account signs in', () => {
    const { view, tap, isOpen } = openSheet()
    tap('Wed')
    mockUser = { _id: 'user_2', name: 'Someone Else' }
    view.rerender(page())
    expect(isOpen()).toBe(false)
  })

  it('only states the number without a program to change', () => {
    mockNow = null
    const view = render(page())
    expect(view.getByTestId('profile-training-days-value')).toHaveTextContent('3 a week')
    expect(view.getByTestId('profile-training-days').props.accessibilityRole).not.toBe('button')
  })
})
