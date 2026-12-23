import React from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

let mockProgram: any
let mockIntakes: any[] | undefined = []
let mockCoreLifts: any[] | undefined = []
const mockSetMax = jest.fn()
const mockSetMultiple = jest.fn()
const mockSetGender = jest.fn()
const mockSetName = jest.fn()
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
        : name === 'setName'
          ? mockSetName
          : mockSetMax,
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    trainingDaysChange: { getTrainingDays: 'getTrainingDays' },
    users: { setGender: 'setGender', setName: 'setName' },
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

import ProfilePage from '../(athlete)/profile'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function renderProfile() {
  return render(<ProfilePage />, { wrapper: AllTheProviders })
}

// #386: the name is one button that opens the Name sheet. Save writes the
// trimmed name through users.setName; Cancel leaves it. Email is read-only.
describe('Profile name', () => {
  beforeEach(() => {
    mockProgram = {
      phase: 'GPP',
      week: 4,
      day: 1,
      skillLevel: 'Novice',
      gppCategoryId: 2,
      sportName: 'Basketball',
      categoryName: 'Power',
    }
    mockIntakes = []
    mockCoreLifts = []
    mockUser = {
      _id: 'user_1',
      name: 'Test Athlete',
      email: 'athlete@example.com',
    }
    mockSetName.mockReset().mockResolvedValue('Jordan Lee')
  })

  it('is one 44pt button labelled with the name', () => {
    const view = renderProfile()
    const button = view.getByTestId('profile-title-action')
    expect(button.props.accessibilityRole).toBe('button')
    expect(button.props.accessibilityLabel).toBe('Name, Test Athlete. Edit')
    expect(view.getByTestId('profile-title')).toHaveTextContent('Test Athlete')
    expect(view.getAllByRole('button', { name: /Test Athlete/ })).toHaveLength(1)
  })

  it('stays a 44pt target each way for a one-letter name', () => {
    mockUser = { ...mockUser, name: 'J' }
    const view = renderProfile()
    expect(view.getByTestId('profile-title-action')).toHaveStyle({
      minWidth: 44,
      minHeight: 44,
    })
  })

  it('bounds the edit button to the screen for an unbroken 50-character name', () => {
    const name = 'W'.repeat(50)
    mockUser = { ...mockUser, name }
    const view = renderProfile()
    expect(view.getByTestId('profile-title-action')).toHaveStyle({ maxWidth: '100%' })
    expect(view.getByTestId('profile-title')).toHaveTextContent(name)
  })

  it('selects the prefilled name on focus, so typing replaces it', () => {
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    expect(view.getByTestId('name-sheet-input').props.selectTextOnFocus).toBe(true)
  })

  it('keeps Save off for a saved name with padding when only the padding changes', () => {
    mockUser = { ...mockUser, name: '  Test Athlete ' }
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    expect(view.getByTestId('name-sheet-save')).toBeDisabled()
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Test Athlete')
    expect(view.getByTestId('name-sheet-save')).toBeDisabled()
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Test Athletes')
    expect(view.getByTestId('name-sheet-save')).toBeEnabled()
  })

  it('opens on the saved name with the email read-only, and Save waits for a change', () => {
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    expect(view.getByTestId('name-sheet-input').props.value).toBe('Test Athlete')
    expect(view.getByTestId('name-sheet-email')).toHaveTextContent(/^Emailathlete@example\.com$/)
    expect(view.queryByDisplayValue('athlete@example.com')).toBeNull()
    expect(view.getByTestId('name-sheet-save')).toBeDisabled()
    fireEvent.changeText(view.getByTestId('name-sheet-input'), '  Test Athlete ')
    expect(view.getByTestId('name-sheet-save')).toBeDisabled()
  })

  it('checks pasted names after trimming without silently cutting off the end', async () => {
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    const input = view.getByTestId('name-sheet-input')
    const name = 'A'.repeat(49) + 'Z'
    fireEvent.changeText(input, '  ' + name + 'X  ')
    expect(view.getByTestId('name-sheet-save')).toBeDisabled()
    expect(view.getByText('Use 50 characters or fewer.')).toBeTruthy()
    fireEvent.changeText(input, '  ' + name + '  ')
    await act(async () => fireEvent.press(view.getByTestId('name-sheet-save')))
    expect(mockSetName).toHaveBeenCalledWith({ name, expectedUserId: 'user_1' })
  })

  it('saves the trimmed name and closes', async () => {
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    fireEvent.changeText(view.getByTestId('name-sheet-input'), '  Jordan Lee  ')
    await act(async () => fireEvent.press(view.getByTestId('name-sheet-save')))
    expect(mockSetName.mock.calls).toEqual([[{ name: 'Jordan Lee', expectedUserId: 'user_1' }]])
    expect(view.queryByTestId('name-sheet-save')).toBeNull()
  })

  it('cannot save a blank name, and says why', () => {
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    fireEvent.changeText(view.getByTestId('name-sheet-input'), '   ')
    expect(view.getByTestId('name-sheet-empty')).toHaveTextContent('Enter your name to save it.')
    expect(view.getByTestId('name-sheet-save')).toBeDisabled()
    fireEvent.press(view.getByTestId('name-sheet-save'))
    expect(mockSetName).not.toHaveBeenCalled()
  })

  it('Cancel closes without saving, and the next open starts from the saved name', () => {
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Draft')
    fireEvent.press(view.getByTestId('name-sheet-cancel'))
    expect(view.queryByTestId('name-sheet-save')).toBeNull()
    expect(mockSetName).not.toHaveBeenCalled()
    fireEvent.press(view.getByTestId('profile-title-action'))
    expect(view.getByTestId('name-sheet-input').props.value).toBe('Test Athlete')
  })

  // #387: a controlled value sent back mid-delete moves the cursor on Android.
  it('leaves the text to the field while typing on Android, and still saves it', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android')
    try {
      const view = renderProfile()
      fireEvent.press(view.getByTestId('profile-title-action'))
      const input = view.getByTestId('name-sheet-input')
      fireEvent.changeText(input, 'Tst Athlete')
      const { value, defaultValue } = view.getByTestId('name-sheet-input').props
      expect({ value, defaultValue }).toEqual({ value: undefined, defaultValue: 'Test Athlete' })
      await act(async () => fireEvent.press(view.getByTestId('name-sheet-save')))
      expect(mockSetName).toHaveBeenCalledWith({ name: 'Tst Athlete', expectedUserId: 'user_1' })
      mockUser = { ...mockUser, name: 'Tst Athlete' }
      view.rerender(<ProfilePage />)
      fireEvent.press(view.getByTestId('profile-title-action'))
      expect(view.getByTestId('name-sheet-input').props.defaultValue).toBe('Tst Athlete')
    } finally {
      os.restore()
    }
  })

  it('can close and reopen a pending rename without submitting twice', async () => {
    let finish!: () => void
    mockSetName.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)))
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Jordan Lee')
    fireEvent.press(view.getByTestId('name-sheet-save'))
    fireEvent.press(view.getByText('Close'))
    expect(view.queryByTestId('name-sheet-input')).toBeNull()
    fireEvent.press(view.getByTestId('profile-title-action'))
    expect(view.getByTestId('name-sheet-input').props.value).toBe('Jordan Lee')
    expect(view.getByTestId('name-sheet-input').props.editable).toBe(false)
    fireEvent.press(view.getByTestId('name-sheet-save'))
    expect(mockSetName).toHaveBeenCalledTimes(1)
    await act(async () => finish())
    expect(view.queryByTestId('name-sheet-input')).toBeNull()
  })

  it('keeps a failed background save available to retry after reopening', async () => {
    let reject!: (reason: Error) => void
    mockSetName.mockImplementationOnce(() => new Promise((_, fail) => (reject = fail)))
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Jordan Lee')
    fireEvent.press(view.getByTestId('name-sheet-save'))
    fireEvent.press(view.getByText('Close'))
    await act(async () => reject(new Error('offline')))
    fireEvent.press(view.getByTestId('profile-title-action'))
    expect(view.getByTestId('name-sheet-input').props.value).toBe('Jordan Lee')
    expect(view.getByTestId('name-sheet-error')).toBeTruthy()
    await act(async () => fireEvent.press(view.getByTestId('name-sheet-save')))
    expect(mockSetName).toHaveBeenCalledTimes(2)
    expect(view.queryByTestId('name-sheet-input')).toBeNull()
  })

  it('keeps the draft for a retry when the save fails', async () => {
    mockSetName.mockRejectedValueOnce(new Error('offline'))
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Jordan Lee')
    await act(async () => fireEvent.press(view.getByTestId('name-sheet-save')))
    expect(view.getByTestId('name-sheet-error')).toHaveTextContent(
      'Could not save. Check your connection and try again.'
    )
    expect(view.getByTestId('name-sheet-input').props.value).toBe('Jordan Lee')
    await act(async () => fireEvent.press(view.getByTestId('name-sheet-save')))
    expect(mockSetName.mock.calls).toEqual([
      [{ name: 'Jordan Lee', expectedUserId: 'user_1' }],
      [{ name: 'Jordan Lee', expectedUserId: 'user_1' }],
    ])
    expect(view.queryByTestId('name-sheet-save')).toBeNull()
  })

  it('shows the live name after it changes on the server', () => {
    const view = renderProfile()
    mockUser = { ...mockUser, name: 'Jordan Lee' }
    view.rerender(<ProfilePage />)
    expect(view.getByTestId('profile-title')).toHaveTextContent('Jordan Lee')
  })

  it('closes and drops the draft when another account signs in', () => {
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Draft for user 1')
    mockUser = { _id: 'user_2', name: 'Other', email: 'o@example.com' }
    view.rerender(<ProfilePage />)
    expect(view.queryByTestId('name-sheet-save')).toBeNull()
    fireEvent.press(view.getByTestId('profile-title-action'))
    expect(view.getByTestId('name-sheet-input').props.value).toBe('Other')
  })

  // Open and edit the next account's sheet, and start its save, while the last
  // account's save is still pending. Then settle the old save both ways.
  async function switchMidSave() {
    let settleOld!: {
      resolve: (v?: unknown) => void
      reject: (e: Error) => void
    }
    let finishNew!: (v?: unknown) => void
    mockSetName
      .mockImplementationOnce(
        () => new Promise((resolve, reject) => (settleOld = { resolve, reject }))
      )
      .mockImplementationOnce(() => new Promise((resolve) => (finishNew = resolve)))
    const view = renderProfile()
    fireEvent.press(view.getByTestId('profile-title-action'))
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Jordan Lee')
    await act(async () => {
      fireEvent.press(view.getByTestId('name-sheet-save'))
    })
    mockUser = { _id: 'user_2', name: 'Other', email: 'o@example.com' }
    view.rerender(<ProfilePage />)
    fireEvent.press(view.getByTestId('profile-title-action'))
    expect(view.getByTestId('name-sheet-input').props.value).toBe('Other')
    fireEvent.changeText(view.getByTestId('name-sheet-input'), 'Other Name')
    expect(view.getByTestId('name-sheet-save')).toBeEnabled()
    return { view, settleOld: () => settleOld, finishNew: () => finishNew }
  }

  it.each(['resolves', 'rejects'] as const)(
    "lets the next account edit and save while the last account's save is pending, then %s",
    async (outcome) => {
      const { view, settleOld, finishNew } = await switchMidSave()
      // The old save settles while the new account is still editing.
      await act(async () =>
        outcome === 'resolves' ? settleOld().resolve() : settleOld().reject(new Error('offline'))
      )
      expect(view.getByTestId('name-sheet-input').props.value).toBe('Other Name')
      expect(view.getByTestId('name-sheet-input').props.editable).toBe(true)
      expect(view.queryByTestId('name-sheet-error')).toBeNull()
      expect(view.getByTestId('name-sheet-save')).toBeEnabled()

      await act(async () => {
        fireEvent.press(view.getByTestId('name-sheet-save'))
      })
      expect(mockSetName.mock.calls).toEqual([
        [{ name: 'Jordan Lee', expectedUserId: 'user_1' }],
        [{ name: 'Other Name', expectedUserId: 'user_2' }],
      ])
      await act(async () => finishNew()())
      expect(view.queryByTestId('name-sheet-save')).toBeNull()
    }
  )

  it("doesn't let the last account's pending save unlock or close the next account's save", async () => {
    const { view, settleOld, finishNew } = await switchMidSave()
    await act(async () => {
      fireEvent.press(view.getByTestId('name-sheet-save'))
    })
    expect(view.getByTestId('name-sheet-input').props.editable).toBe(false)
    await act(async () => settleOld().reject(new Error('offline')))
    // Still saving for user 2: the old save neither unlocked nor marked it.
    expect(view.getByTestId('name-sheet-input').props.editable).toBe(false)
    expect(view.getByTestId('name-sheet-input').props.value).toBe('Other Name')
    expect(view.queryByTestId('name-sheet-error')).toBeNull()
    await act(async () => finishNew()())
    expect(view.queryByTestId('name-sheet-save')).toBeNull()
    expect(mockSetName.mock.calls.map(([args]) => args.expectedUserId)).toEqual([
      'user_1',
      'user_2',
    ])
  })
})
