import React from 'react'
import { Alert, Platform } from 'react-native'
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { OfflineLineContext } from '../../hooks/useOffline'
import { SLOW_SAVE_MS } from '../../hooks/useSlow'
import {
  SHEET_SAVE_FAILED,
  STILL_SAVING_SHEET,
  STILL_SAVING_SHEET_OFFLINE,
  notSavedTitle,
} from '../../lib/saveMessages'

let mockProgram: any
let mockIntakes: any[] | undefined = []
let mockCoreLifts: any[] | undefined = []
const mockSetMax = jest.fn()
const mockSetMultiple = jest.fn()
const mockSetGender = jest.fn()
const mockPush = jest.fn()
const mockSignOut = jest.fn()

jest.mock('convex/react', () => ({
  useQuery: (name: string) => {
    if (name === 'getProgressSummary') return { daysCompleted: 5, weeksOnPlan: 3 }
    if (name === 'getCurrentProgramState') return mockProgram
    if (name === 'getTrainingDays') return null
    if (name === 'getIntakeHistory') return mockIntakes
    if (name === 'getCoreLiftExercises') return mockCoreLifts
    return undefined
  },
  useMutation: (name: string) =>
    name === 'setMultipleMaxes'
      ? mockSetMultiple
      : name === 'setGender'
        ? mockSetGender
        : mockSetMax,
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    trainingDaysChange: { getTrainingDays: 'getTrainingDays' },
    users: { setGender: 'setGender' },
    userPrograms: {
      getCurrentProgramState: 'getCurrentProgramState',
      getProgressSummary: 'getProgressSummary',
      getIntakeHistory: 'getIntakeHistory',
    },
    userMaxes: {
      getCoreLiftExercises: 'getCoreLiftExercises',
      setMaxBySlug: 'setMaxBySlug',
      setMultipleMaxes: 'setMultipleMaxes',
    },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush, replace: jest.fn() }),
}))

jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'
jest.mock('../../hooks/useSportScheme', () => ({
  useSportScheme: () => mockScheme,
}))

let mockUser: any = {
  _id: 'user_1',
  name: 'Test Athlete',
  email: 'athlete@example.com',
}
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false }),
}))

jest.mock('../../components/SignOutButton', () => ({
  useSignOut: () => mockSignOut,
  useSignOutFollow: () => {},
}))

jest.mock('../../components/feedback/RatingFeedbackSheet', () => ({
  RatingFeedbackSheet: ({ open }: { open: boolean }) => {
    const { Text } = require('react-native')
    return open ? <Text testID="rating-sheet-open">Rating open</Text> : null
  },
}))

jest.mock('../../components/feedback/BugReportSheet', () => ({
  BugReportSheet: ({ open }: { open: boolean }) => {
    const { Text } = require('react-native')
    return open ? <Text testID="bug-sheet-open">Bug open</Text> : null
  },
}))

jest.mock('../../components/feedback/FeatureRequestSheet', () => ({
  FeatureRequestSheet: ({ open }: { open: boolean }) => {
    const { Text } = require('react-native')
    return open ? <Text testID="feature-sheet-open">Feature open</Text> : null
  },
}))

import { useProfileScreen } from '../../hooks/useProfileScreen'
import ProfilePage from '../(athlete)/profile'
import { SPORT_SCHEMES, paint, paintedColors, sportPaint } from '../../jest/sportPaint'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const PROGRAM = {
  phase: 'GPP',
  week: 4,
  day: 1,
  skillLevel: 'Novice',
  gppCategoryId: 2,
  sportName: 'Basketball',
  categoryName: 'Power',
}

const lift = (slug: string, currentMax: number | null, lastUpdated: number | null = null) => ({
  _id: `ex_${slug}`,
  slug,
  name: slug,
  currentMax,
  lastUpdated,
})

function renderProfile() {
  return render(<ProfilePage />, { wrapper: AllTheProviders })
}

// Design audit F06: Profile holds settings and baseline facts, not a
// dashboard. Progress lives on History.
describe('Profile', () => {
  beforeEach(() => {
    mockProgram = PROGRAM
    mockIntakes = []
    mockCoreLifts = [
      lift('back_squat', 135),
      lift('bench_press', null),
      lift('trap_bar_deadlift', 235),
    ]
    mockUser = {
      _id: 'user_1',
      clerkId: 'clerk_1',
      name: 'Test Athlete',
      email: 'athlete@example.com',
    }
    mockSetMultiple.mockReset().mockResolvedValue({ summary: { created: 3, updated: 0 } })
    mockSetMax.mockReset()
    mockSetMax.mockResolvedValue(null)
    mockSetGender.mockReset().mockResolvedValue(null)
    mockPush.mockReset()
    mockSignOut.mockReset()
  })

  it('shows the loading state until the program, intake and maxes arrive', () => {
    mockCoreLifts = undefined
    const { getByTestId, queryByTestId } = renderProfile()
    expect(getByTestId('profile-loading')).toBeTruthy()
    expect(queryByTestId('profile')).toBeNull()
  })

  it('stays loading while signed out', () => {
    mockUser = null
    const { getByTestId } = renderProfile()
    expect(getByTestId('profile-loading')).toBeTruthy()
  })

  it('leaves gender unset until the athlete adds it, with nothing preselected', async () => {
    const view = renderProfile()
    expect(view.getByTestId('profile-gender-value')).toHaveTextContent('Not set')
    fireEvent.press(view.getByTestId('profile-gender'))
    expect(view.queryAllByRole('radio', { selected: true })).toHaveLength(0)
    expect(view.getByTestId('gender-sheet-save')).toBeDisabled()
    fireEvent.press(view.getByTestId('gender-sheet-female'))
    await act(async () => fireEvent.press(view.getByTestId('gender-sheet-save')))
    expect(mockSetGender.mock.calls).toEqual([[{ gender: 'female', expectedClerkId: 'clerk_1' }]])
    expect(view.queryByTestId('gender-sheet-save')).toBeNull()
  })

  it('clears a saved gender, keeping the answer for a retry when the save fails', async () => {
    mockUser = { ...mockUser, gender: 'male' }
    mockSetGender.mockRejectedValueOnce(new Error('offline'))
    const view = renderProfile()
    expect(view.getByTestId('profile-gender-value')).toHaveTextContent('Male')
    fireEvent.press(view.getByTestId('profile-gender'))
    fireEvent.press(view.getByTestId('gender-sheet-prefer_not_to_say'))
    await act(async () => fireEvent.press(view.getByTestId('gender-sheet-save')))
    expect(view.getByTestId('gender-sheet-error')).toBeTruthy()
    await act(async () => fireEvent.press(view.getByTestId('gender-sheet-save')))
    expect(mockSetGender.mock.calls).toEqual([
      [{ gender: null, expectedClerkId: 'clerk_1' }],
      [{ gender: null, expectedClerkId: 'clerk_1' }],
    ])
    expect(view.queryByTestId('gender-sheet-save')).toBeNull()
  })

  it('closes the gender sheet when another account signs in', () => {
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-gender'))
    expect(view.getByTestId('gender-sheet-save')).toBeTruthy()
    mockUser = { _id: 'user_2', name: 'Other', email: 'o@example.com' }
    view.rerender(<ProfilePage />)
    expect(view.queryByTestId('gender-sheet-save')).toBeNull()
  })

  it('leads with the name, then skill and sport, then the phase word and week', () => {
    const { getByTestId, queryByText } = renderProfile()
    expect(getByTestId('profile-title')).toHaveTextContent('Test Athlete')
    expect(getByTestId('profile-supporting')).toHaveTextContent('Novice · Basketball')
    expect(getByTestId('profile-phase')).toHaveTextContent('Build')
    expect(getByTestId('profile-week')).toHaveTextContent('Week 4')
    expect(getByTestId('profile-category-value')).toHaveTextContent('Power')
    expect(getByTestId('profile-email-value')).toHaveTextContent('athlete@example.com')
    expect(queryByText(/GPP|Preparedness/)).toBeNull()
  })

  it('shows no progress scoreboard, even with workouts done', () => {
    const { queryByTestId, queryByText } = renderProfile()
    expect(queryByTestId('profile-progress')).toBeNull()
    expect(queryByText(/workouts done|on plan/)).toBeNull()
  })

  it('states the assessment baseline in words, not a 0 tile', () => {
    mockIntakes = [
      {
        preferredTrainingDaysPerWeek: 3,
        yearsOfExperience: 0,
        completedAt: new Date(2026, 10, 15).getTime(),
      },
    ]
    const { getByTestId, queryByText } = renderProfile()
    expect(getByTestId('profile-training-days-value')).toHaveTextContent('3 a week')
    expect(getByTestId('profile-experience-value')).toHaveTextContent('New to training')
    expect(getByTestId('profile-assessment-value')).toHaveTextContent('Nov 15')
    expect(queryByText('0')).toBeNull()
  })

  it('leaves program rows off for an athlete with no program yet', () => {
    mockProgram = null
    const { getByTestId, queryByTestId } = renderProfile()
    expect(getByTestId('profile-title')).toHaveTextContent('Test Athlete')
    expect(queryByTestId('profile-phase-line')).toBeNull()
    expect(queryByTestId('profile-category')).toBeNull()
    expect(queryByTestId('profile-supporting')).toBeNull()
  })

  it('shows the three core maxes in order, with Add max for a missing one', () => {
    const { getByTestId } = renderProfile()
    expect(getByTestId('profile-max-back_squat-label')).toHaveTextContent('Back squat')
    expect(getByTestId('profile-max-back_squat-value')).toHaveTextContent('135')
    expect(getByTestId('profile-max-bench_press-value')).toHaveTextContent('Add max')
    expect(getByTestId('profile-max-bench_press').props.accessibilityLabel).toBe(
      'Add Bench press max'
    )
    expect(getByTestId('profile-max-back_squat').props.accessibilityLabel).toBe(
      'Edit Back squat max, 135 pounds'
    )
    expect(getByTestId('profile-max-trap_bar_deadlift-value')).toHaveTextContent('235')
  })

  it('opens App settings and each Feedback sheet from Profile', () => {
    const { getByTestId, queryByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-app-settings'))
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/settings')

    expect(queryByTestId('rating-sheet-open')).toBeNull()
    fireEvent.press(getByTestId('profile-feedback-rate'))
    expect(getByTestId('rating-sheet-open')).toBeTruthy()

    fireEvent.press(getByTestId('profile-feedback-bug'))
    expect(getByTestId('bug-sheet-open')).toBeTruthy()

    fireEvent.press(getByTestId('profile-feedback-feature'))
    expect(getByTestId('feature-sheet-open')).toBeTruthy()
  })

  it('opens Training Science', () => {
    const { getByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-training-science'))
    expect(mockPush).toHaveBeenCalledWith('/(athlete)/training-science')
  })

  it('links a Training info explanation to its Training Science section (#384)', () => {
    const { getByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-category'))
    fireEvent.press(getByTestId('profile-category-learn-more'))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(athlete)/training-science',
      params: { section: 'category' },
    })
  })

  it('signs out from the Sign out text action', () => {
    const { getByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-sign-out'))
    expect(mockSignOut).toHaveBeenCalled()
  })

  it('edits a saved max directly and saves it with setMaxBySlug', async () => {
    mockCoreLifts = [lift('back_squat', 135, new Date(2026, 8, 28).getTime())]
    const { getByTestId, queryByTestId, findByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-max-back_squat'))
    expect(await findByTestId('max-sheet-weight')).toHaveDisplayValue('135')
    expect(getByTestId('max-sheet-reps')).toHaveDisplayValue('1')
    expect(getByTestId('max-sheet-intro')).toHaveTextContent(
      /^Current max 135 lb, last tested Sep 28\./
    )
    expect(getByTestId('max-sheet-save')).toBeDisabled()
    fireEvent.changeText(getByTestId('max-sheet-weight'), '140')
    // A one-rep set is the max itself: no estimate line to read
    expect(queryByTestId('max-sheet-estimate')).toBeNull()
    expect(getByTestId('max-sheet-save')).toHaveTextContent('Save max')
    await act(async () => {
      fireEvent.press(getByTestId('max-sheet-save'))
    })
    expect(mockSetMax).toHaveBeenCalledWith({
      exerciseSlug: 'back_squat',
      oneRepMax: 140,
      source: 'user_input',
    })
    expect(queryByTestId('max-sheet-error')).toBeNull()
  })

  it('opens an unset lift blank, with no estimate until the set is valid', async () => {
    const { getByTestId, findByTestId, queryByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-max-bench_press'))
    expect(await findByTestId('max-sheet-weight')).toHaveDisplayValue('')
    expect(getByTestId('max-sheet-reps')).toHaveDisplayValue('')
    expect(queryByTestId('max-sheet-estimate')).toBeNull()
    fireEvent.changeText(getByTestId('max-sheet-weight'), '100')
    expect(queryByTestId('max-sheet-estimate')).toBeNull()
    expect(getByTestId('max-sheet-save')).toBeDisabled()
  })

  it('treats 01 reps as a known max without rounding or previewing an estimate', async () => {
    const { getByTestId, findByTestId, queryByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-max-bench_press'))
    fireEvent.changeText(await findByTestId('max-sheet-weight'), '100.5')
    fireEvent.changeText(getByTestId('max-sheet-reps'), '01')
    expect(queryByTestId('max-sheet-estimate')).toBeNull()
    await act(async () => {
      fireEvent.press(getByTestId('max-sheet-save'))
    })
    expect(mockSetMax).toHaveBeenCalledWith({
      exerciseSlug: 'bench_press',
      oneRepMax: 100.5,
      source: 'user_input',
    })
  })

  it('discards an unsaved set on close and reopens on the saved max', async () => {
    const { getByTestId, findByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-max-back_squat'))
    fireEvent.changeText(await findByTestId('max-sheet-weight'), '100')
    fireEvent.changeText(getByTestId('max-sheet-reps'), '5')
    expect(getByTestId('max-sheet-estimate')).toHaveTextContent('Estimated max 117 lb')
    fireEvent.press(getByTestId('max-sheet-close'))
    fireEvent.press(getByTestId('profile-max-back_squat'))
    await waitFor(() => expect(getByTestId('max-sheet-weight')).toHaveDisplayValue('135'))
    expect(getByTestId('max-sheet-reps')).toHaveDisplayValue('1')
    expect(mockSetMax).not.toHaveBeenCalled()
  })

  it.each([
    ['back_squat', '100', '5', 117, /lower max.*working weights/],
    ['bench_press', '150', '3', 165, /working weights will scale/],
    ['trap_bar_deadlift', '210', '10', 280, /higher max.*working weights/],
  ] as const)(
    'only writes the confirmed estimate for %s',
    async (slug, weight, reps, max, effect) => {
      const { getByTestId, findByTestId, getByText, getByRole, queryByTestId } = renderProfile()
      fireEvent.press(getByTestId(`profile-max-${slug}`))
      fireEvent.changeText(await findByTestId('max-sheet-weight'), weight)
      fireEvent.changeText(getByTestId('max-sheet-reps'), reps)
      expect(getByTestId('max-sheet-estimate')).toHaveTextContent(`Estimated max ${max} lb`)
      expect(getByText(effect)).toBeTruthy()
      expect(mockSetMax).not.toHaveBeenCalled()
      await act(async () => {
        fireEvent.press(getByRole('button', { name: `Use ${max} lb as my max` }))
      })
      expect(mockSetMax).toHaveBeenCalledTimes(1)
      expect(mockSetMax).toHaveBeenCalledWith({
        exerciseSlug: slug,
        oneRepMax: max,
        source: 'user_input',
      })
      expect(queryByTestId('max-sheet-dialog')).toBeNull()
    }
  )

  it('blocks unchanged maxes and drops a valid estimate as soon as the set is invalid', async () => {
    const { getByTestId, findByTestId, getByText, queryByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-max-back_squat'))
    fireEvent.changeText(await findByTestId('max-sheet-weight'), '135')
    expect(getByTestId('max-sheet-save')).toBeDisabled()
    fireEvent.changeText(getByTestId('max-sheet-reps'), '2')
    expect(getByTestId('max-sheet-save')).toBeEnabled()
    fireEvent.changeText(getByTestId('max-sheet-reps'), '2.5')
    expect(getByText(/whole number of reps/)).toBeTruthy()
    expect(queryByTestId('max-sheet-estimate')).toBeNull()
    fireEvent.press(getByTestId('max-sheet-save'))
    expect(mockSetMax).not.toHaveBeenCalled()
  })

  it('blocks a second confirmation in flight and keeps the set for retry on failure', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let rejectSave!: (error: Error) => void
      mockSetMax.mockReturnValueOnce(
        new Promise((_, reject) => {
          rejectSave = reject
        })
      )
      const { getByTestId, findByTestId } = renderProfile()
      fireEvent.press(getByTestId('profile-max-back_squat'))
      fireEvent.changeText(await findByTestId('max-sheet-weight'), '100')
      fireEvent.changeText(getByTestId('max-sheet-reps'), '5')
      fireEvent.press(getByTestId('max-sheet-save'))
      expect(getByTestId('max-sheet-save')).toBeDisabled()
      fireEvent.press(getByTestId('max-sheet-save'))
      expect(mockSetMax).toHaveBeenCalledTimes(1)
      await act(async () => rejectSave(new Error('offline')))
      expect(getByTestId('max-sheet-error')).toHaveTextContent(
        'Could not save. Check your connection and try again.'
      )
      expect(getByTestId('max-sheet-estimate')).toHaveTextContent('Estimated max 117 lb')
      expect(getByTestId('max-sheet-save')).toBeEnabled()
      expect(mockSetMax).toHaveBeenCalledTimes(1)
    } finally {
      log.mockRestore()
    }
  })

  describe('a slow save', () => {
    let alert: jest.SpyInstance
    beforeEach(() => {
      jest.useFakeTimers()
      alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    })
    afterEach(() => {
      alert.mockRestore()
      jest.useRealTimers()
    })
    const slow = () =>
      act(async () => {
        jest.advanceTimersByTime(SLOW_SAVE_MS)
      })

    it('says the max is still saving, can be closed, and reopens on it without sending it twice', async () => {
      let land!: (value: null) => void
      mockSetMax.mockReturnValueOnce(new Promise((resolve) => (land = resolve)))
      const view = renderProfile()
      fireEvent.press(view.getByTestId('profile-max-back_squat'))
      fireEvent.changeText(view.getByTestId('max-sheet-weight'), '150')
      fireEvent.press(view.getByTestId('max-sheet-save'))
      expect(view.queryByTestId('max-sheet-error')).toBeNull()
      await slow()
      expect(view.getByTestId('max-sheet-error')).toHaveTextContent(STILL_SAVING_SHEET)
      fireEvent.press(view.getByTestId('max-sheet-close'))
      expect(view.queryByTestId('max-sheet-weight')).toBeNull()
      fireEvent.press(view.getByTestId('profile-max-back_squat'))
      expect(view.getByTestId('max-sheet-weight').props.value).toBe('150')
      fireEvent.press(view.getByTestId('max-sheet-save'))
      expect(mockSetMax).toHaveBeenCalledTimes(1)
      await act(async () => land(null))
      expect(view.queryByTestId('max-sheet-weight')).toBeNull()
      expect(alert).not.toHaveBeenCalled()
    })

    it('leaves "keep the app open" to the offline line while that shows', async () => {
      mockSetMax.mockReturnValueOnce(new Promise(() => {}))
      const view = render(
        <OfflineLineContext.Provider value={true}>
          <ProfilePage />
        </OfflineLineContext.Provider>,
        { wrapper: AllTheProviders }
      )
      fireEvent.press(view.getByTestId('profile-max-back_squat'))
      fireEvent.changeText(view.getByTestId('max-sheet-weight'), '150')
      fireEvent.press(view.getByTestId('max-sheet-save'))
      await slow()
      expect(view.getByTestId('max-sheet-error')).toHaveTextContent(STILL_SAVING_SHEET_OFFLINE)
      expect(STILL_SAVING_SHEET_OFFLINE).not.toMatch(/app open/)
    })

    it('opens another lift on its own while one is saving, and says if that one fails', async () => {
      let fail!: (error: Error) => void
      mockSetMax.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
      const view = renderProfile()
      fireEvent.press(view.getByTestId('profile-max-back_squat'))
      fireEvent.changeText(view.getByTestId('max-sheet-weight'), '150')
      fireEvent.press(view.getByTestId('max-sheet-save'))
      fireEvent.press(view.getByTestId('max-sheet-close'))
      fireEvent.press(view.getByTestId('profile-max-trap_bar_deadlift'))
      expect(view.getByTestId('max-sheet-weight').props.value).toBe('235')
      await act(async () => fail(new Error('server')))
      expect(alert).toHaveBeenCalledTimes(1)
      expect(alert.mock.calls[0][0]).toBe(notSavedTitle('Your Back squat max'))
      expect(view.queryByTestId('max-sheet-error')).toBeNull()
      expect(view.getByTestId('max-sheet-weight').props.value).toBe('235')
    })

    it('lets a slow gender save be closed, and says if it then fails', async () => {
      let fail!: (error: Error) => void
      mockSetGender.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
      const view = renderProfile()
      fireEvent.press(view.getByTestId('profile-gender'))
      fireEvent.press(view.getByTestId('gender-sheet-female'))
      fireEvent.press(view.getByTestId('gender-sheet-save'))
      await slow()
      expect(view.getByTestId('gender-sheet-error')).toHaveTextContent(STILL_SAVING_SHEET)
      fireEvent.press(view.getByTestId('gender-sheet-close'))
      await act(async () => fail(new Error('server')))
      expect(alert.mock.calls[0][0]).toBe(notSavedTitle('Your gender'))
      // Opened again: the answer is kept, with why it isn't saved
      fireEvent.press(view.getByTestId('profile-gender'))
      expect(view.getByTestId('gender-sheet-error')).toHaveTextContent(SHEET_SAVE_FAILED)
      await act(async () => {
        fireEvent.press(view.getByTestId('gender-sheet-save'))
      })
      expect(mockSetGender).toHaveBeenCalledTimes(2)
    })
  })

  describe('Add your maxes', () => {
    beforeEach(() => {
      mockCoreLifts = [
        lift('back_squat', null),
        lift('bench_press', null),
        lift('trap_bar_deadlift', null),
      ]
    })

    it('enters all three lifts in one visit', async () => {
      const { getByTestId, findByTestId, queryByTestId } = renderProfile()
      expect(queryByTestId('profile-max-back_squat')).toBeNull()
      fireEvent.press(getByTestId('profile-add-maxes'))
      fireEvent.changeText(await findByTestId('max-sheet-back_squat-weight'), '185')
      fireEvent.changeText(getByTestId('max-sheet-back_squat-reps'), '1')
      fireEvent.changeText(getByTestId('max-sheet-bench_press-weight'), '100')
      fireEvent.changeText(getByTestId('max-sheet-bench_press-reps'), '5')
      fireEvent.changeText(getByTestId('max-sheet-trap_bar_deadlift-weight'), '225')
      fireEvent.changeText(getByTestId('max-sheet-trap_bar_deadlift-reps'), '1')
      expect(getByTestId('max-sheet-bench_press-estimate')).toHaveTextContent(
        'Estimated max 117 lb'
      )
      expect(getByTestId('max-sheet-save')).toHaveTextContent('Save 3 maxes')
      await act(async () => {
        fireEvent.press(getByTestId('max-sheet-save'))
      })
      expect(mockSetMax).not.toHaveBeenCalled()
      expect(mockSetMultiple).toHaveBeenCalledTimes(1)
      expect(mockSetMultiple).toHaveBeenCalledWith({
        maxes: [
          { exerciseSlug: 'back_squat', oneRepMax: 185 },
          { exerciseSlug: 'bench_press', oneRepMax: 117 },
          { exerciseSlug: 'trap_bar_deadlift', oneRepMax: 225 },
        ],
      })
    })

    it('keeps drafts visible if the server skips a lift', async () => {
      mockSetMultiple.mockResolvedValueOnce({
        summary: { created: 1, updated: 0, skippedNotFound: 1 },
      })
      const { getByTestId, findByTestId } = renderProfile()
      fireEvent.press(getByTestId('profile-add-maxes'))
      for (const slug of ['bench_press', 'back_squat']) {
        fireEvent.changeText(await findByTestId(`max-sheet-${slug}-weight`), '120')
        fireEvent.changeText(getByTestId(`max-sheet-${slug}-reps`), '1')
      }
      await act(async () => {
        fireEvent.press(getByTestId('max-sheet-save'))
      })
      expect(getByTestId('max-sheet-error')).toHaveTextContent(
        'Some lifts could not be saved. Check the values and try again.'
      )
      expect(getByTestId('max-sheet-back_squat-weight').props.value).toBe('120')
    })

    it('returns keyboard focus to the saved lift when the combined row is replaced', async () => {
      const os = jest.replaceProperty(Platform, 'OS', 'web')
      const focus = jest.fn()
      const querySelector = jest.fn(() => ({ focus }))
      const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
      try {
        const { result, rerender } = renderHook(useProfileScreen)
        act(() => result.current.addMaxes())
        await act(() => result.current.saveMaxes([{ slug: 'bench_press', oneRepMax: 145 }]))
        Object.defineProperty(globalThis, 'document', {
          configurable: true,
          value: { querySelector },
        })
        mockCoreLifts = [
          lift('back_squat', null),
          lift('bench_press', 145),
          lift('trap_bar_deadlift', null),
        ]
        rerender(undefined)
        expect(querySelector).toHaveBeenCalledWith('[data-testid="profile-max-bench_press"]')
        expect(focus).toHaveBeenCalledTimes(1)
      } finally {
        os.restore()
        if (original) Object.defineProperty(globalThis, 'document', original)
        else Reflect.deleteProperty(globalThis, 'document')
      }
    })

    it('saves only the lifts filled in, leaving the rest blank', async () => {
      const { getByTestId, findByTestId } = renderProfile()
      fireEvent.press(getByTestId('profile-add-maxes'))
      expect(getByTestId('max-sheet-save')).toBeDisabled()
      fireEvent.changeText(await findByTestId('max-sheet-bench_press-weight'), '145')
      fireEvent.changeText(getByTestId('max-sheet-bench_press-reps'), '1')
      expect(getByTestId('max-sheet-save')).toHaveTextContent('Save max')
      await act(async () => {
        fireEvent.press(getByTestId('max-sheet-save'))
      })
      expect(mockSetMax).toHaveBeenCalledTimes(1)
      expect(mockSetMax).toHaveBeenCalledWith({
        exerciseSlug: 'bench_press',
        oneRepMax: 145,
        source: 'user_input',
      })
    })

    it('waits while any lift is half filled or invalid', async () => {
      const { getByTestId, findByTestId } = renderProfile()
      fireEvent.press(getByTestId('profile-add-maxes'))
      fireEvent.changeText(await findByTestId('max-sheet-back_squat-weight'), '185')
      fireEvent.changeText(getByTestId('max-sheet-back_squat-reps'), '1')
      fireEvent.changeText(getByTestId('max-sheet-bench_press-weight'), '100')
      expect(getByTestId('max-sheet-save')).toBeDisabled()
      fireEvent.changeText(getByTestId('max-sheet-bench_press-reps'), '12')
      expect(getByTestId('max-sheet-bench_press-invalid')).toHaveTextContent(/1 to 10/)
      expect(getByTestId('max-sheet-save')).toBeDisabled()
    })

    it('keeps tiles once some max is set, and brings the row back when the last is cleared', () => {
      const rendered = renderProfile()
      expect(rendered.getByTestId('profile-add-maxes')).toBeTruthy()
      mockCoreLifts = [
        lift('back_squat', 185),
        lift('bench_press', null),
        lift('trap_bar_deadlift', null),
      ]
      rendered.rerender(<ProfilePage />)
      expect(rendered.queryByTestId('profile-add-maxes')).toBeNull()
      expect(rendered.getByTestId('profile-max-bench_press-value')).toHaveTextContent('Add max')
      mockCoreLifts = [
        lift('back_squat', 185),
        lift('bench_press', 145),
        lift('trap_bar_deadlift', 225),
      ]
      rendered.rerender(<ProfilePage />)
      expect(rendered.queryByTestId('profile-add-maxes')).toBeNull()
      mockCoreLifts = [
        lift('back_squat', null),
        lift('bench_press', null),
        lift('trap_bar_deadlift', null),
      ]
      rendered.rerender(<ProfilePage />)
      expect(rendered.getByTestId('profile-add-maxes')).toBeTruthy()
    })
  })

  it.each(SPORT_SCHEMES)('sits on the %s instrument ground, with no phase fill', (scheme) => {
    mockScheme = scheme
    try {
      const { getByTestId } = renderProfile()
      const root = getByTestId('profile') as unknown as Parameters<typeof paintedColors>[0]
      expect(paint(root).backgroundColor).toBe(sportPaint(scheme).ground)
      const fills = ['#3B82F6', '#1D4ED8', '#1E3A8A', '#BFDBFE', '#60A5FA']
      expect(
        paintedColors(root).filter((c) => [...fills, '#2563EB', '#EFF6FF', '#DBEAFE'].includes(c))
      ).toEqual([])
    } finally {
      mockScheme = 'whiteboard'
    }
  })
})
