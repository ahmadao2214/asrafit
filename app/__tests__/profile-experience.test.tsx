import React from 'react'
import * as RN from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { ConvexError } from 'convex/values'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { YEARS_CHOICES, skillLevelLabel, yearsForChoice } from '../../lib/firstRun'

let mockProgram: any
let mockIntakes: any[] | null = []
const mockChange = jest.fn()

jest.mock('convex/react', () => ({
  useQuery: (name: string) =>
    name === 'getCurrentProgramState'
      ? mockProgram
      : name === 'getIntakeHistory'
        ? mockIntakes
        : name === 'getCoreLiftExercises'
          ? []
          : name === 'getTrainingDays'
            ? null
            : undefined,
  useMutation: (name: string) => (name === 'changeExperience' ? mockChange : jest.fn()),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    users: { setGender: 'setGender', setName: 'setName' },
    trainingDaysChange: { getTrainingDays: 'getTrainingDays' },
    userPrograms: {
      getCurrentProgramState: 'getCurrentProgramState',
      getProgressSummary: 'getProgressSummary',
      getIntakeHistory: 'getIntakeHistory',
      changeExperience: 'changeExperience',
    },
    userMaxes: {
      getCoreLiftExercises: 'getCoreLiftExercises',
      setMaxBySlug: 'setMaxBySlug',
      setMultipleMaxes: 'setMultipleMaxes',
    },
  },
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))
let mockUser: any
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false }),
}))
jest.mock('../../components/SignOutButton', () => ({
  useSignOut: () => jest.fn(),
  useSignOutFollow: () => {},
}))
jest.mock('../../components/feedback/RatingFeedbackSheet', () => ({
  RatingFeedbackSheet: () => null,
}))
jest.mock('../../components/feedback/BugReportSheet', () => ({ BugReportSheet: () => null }))
jest.mock('../../components/feedback/FeatureRequestSheet', () => ({
  FeatureRequestSheet: () => null,
}))

import ProfilePage from '../(athlete)/profile'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const intake = (yearsOfExperience: number, more = {}) => ({
  preferredTrainingDaysPerWeek: 3,
  yearsOfExperience,
  completedAt: new Date(2026, 8, 28, 10).getTime(),
  intakeType: 'initial',
  ...more,
})
/** An athlete with this answer, on this level. */
function athlete(years: number, skillLevel: string, id = 'user_1') {
  mockUser = { _id: id, name: 'Test Athlete', email: 'athlete@example.com' }
  mockIntakes = [intake(years)]
  mockProgram = { phase: 'GPP', week: 4, day: 1, skillLevel, sportName: 'Basketball' }
}
function openSheet() {
  const view = render(<ProfilePage />, { wrapper: AllTheProviders })
  fireEvent.press(view.getByTestId('profile-experience'))
  const pick = (choice: string) => fireEvent.press(view.getByTestId(`experience-sheet-${choice}`))
  // Not returned to act: it would wait for a save the test holds open
  const save = () =>
    act(async () => {
      fireEvent.press(view.getByTestId('experience-sheet-save'))
    })
  const checked = () =>
    YEARS_CHOICES.map((c) => c.value).filter(
      (c) => view.getByTestId(`experience-sheet-${c}`).props.accessibilityState.checked
    )
  const isOpen = () => view.queryByTestId('experience-sheet-save') !== null
  return { view, pick, save, checked, isOpen }
}

// #385: the Experience row corrects the answer, and with it the skill level.
describe('Profile experience', () => {
  beforeEach(() => {
    athlete(0, 'Novice')
    mockChange.mockReset().mockResolvedValue({ changed: true })
  })

  it('offers the First Run choices in its words, on the saved one, with nothing to save yet', () => {
    const { view, checked } = openSheet()
    for (const { value, label } of YEARS_CHOICES) {
      expect(view.getByTestId(`experience-sheet-${value}`)).toHaveTextContent(label)
    }
    expect(checked()).toEqual(['new'])
    expect(view.getByTestId('experience-sheet-save')).toBeDisabled()
    expect(view.getByTestId('experience-sheet-preview')).toHaveTextContent(
      'Your answer sets your skill level and the workouts in your plan.'
    )
  })

  const choices = YEARS_CHOICES.map((c) => c.value)
  it.each(choices.flatMap((a) => choices.filter((b) => b !== a).map((b) => [a, b] as const)))(
    'from %s to %s: says what changes, then saves and closes',
    async (from, to) => {
      const [before, after] = [from, to].map(skillLevelLabel)
      athlete(yearsForChoice(from), before)
      const { view, pick, save, checked, isOpen } = openSheet()
      expect(checked()).toEqual([from])
      pick(to)
      const preview = view.getByTestId('experience-sheet-preview')
      expect(preview).toHaveTextContent(`Your plan goes from ${before} to ${after}.`, {
        exact: false,
      })
      expect(preview).toHaveTextContent('Finished and open workouts', { exact: false })
      expect(preview.props.accessibilityLiveRegion).toBe('polite')
      expect(view.getByTestId('experience-sheet-save')).toHaveTextContent(`Switch to ${after}`)
      expect(mockChange).not.toHaveBeenCalled()
      await save()
      expect(mockChange.mock.calls).toEqual([[{ experience: to, expectedUserId: 'user_1' }]])
      expect(isOpen()).toBe(false)
    }
  )

  it('says so when the level stays: an athlete already moved up at a check-in', () => {
    athlete(0, 'Moderate')
    const { view, pick } = openSheet()
    pick('1-2')
    expect(view.getByTestId('experience-sheet-preview')).toHaveTextContent(
      'Your plan stays Moderate.',
      { exact: false }
    )
    expect(view.getByTestId('experience-sheet-save')).toHaveTextContent('Save')
  })

  it('has nothing to save after picking the saved answer again', async () => {
    const { view, pick, save } = openSheet()
    pick('3+')
    pick('new')
    expect(view.getByTestId('experience-sheet-save')).toBeDisabled()
    await save()
    expect(mockChange).not.toHaveBeenCalled()
  })

  it('Close saves nothing, and the next open starts from the saved answer', () => {
    const { view, pick, checked, isOpen } = openSheet()
    pick('3+')
    fireEvent.press(view.getByTestId('experience-sheet-close'))
    expect(isOpen()).toBe(false)
    fireEvent.press(view.getByTestId('profile-experience'))
    expect(checked()).toEqual(['new'])
    expect(mockChange).not.toHaveBeenCalled()
  })

  it('saves once, with the choices locked until it lands', async () => {
    let finish!: () => void
    mockChange.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)))
    const { view, pick, save, isOpen } = openSheet()
    pick('3+')
    await save()
    expect(view.getByTestId('experience-sheet-1-2')).toBeDisabled()
    expect(view.getByTestId('experience-sheet-close')).toBeEnabled()
    // The plan updates before the save returns: the sheet keeps what it opened on
    athlete(3, 'Advanced')
    view.rerender(<ProfilePage />)
    expect(view.getByTestId('experience-sheet-preview')).toHaveTextContent(
      'Your plan goes from Novice to Advanced.',
      { exact: false }
    )
    await save()
    expect(mockChange).toHaveBeenCalledTimes(1)
    await act(async () => finish())
    expect(isOpen()).toBe(false)
    expect(view.getByTestId('profile-experience').props.accessibilityLabel).toBe(
      'Experience, 3+ years'
    )
  })

  // Convex holds a save until the connection is back, so waiting can't lock the athlete in
  describe('closed while it saves', () => {
    async function closeMidSave() {
      let finish!: () => void
      let fail!: (e: Error) => void
      mockChange.mockImplementationOnce(
        () => new Promise<void>((resolve, reject) => ((finish = resolve), (fail = reject)))
      )
      const sheet = openSheet()
      sheet.pick('3+')
      await sheet.save()
      fireEvent.press(sheet.view.getByTestId('experience-sheet-close'))
      expect(sheet.isOpen()).toBe(false)
      const reopen = () => fireEvent.press(sheet.view.getByTestId('profile-experience'))
      return { ...sheet, reopen, finish: () => finish(), fail: () => fail(new Error('offline')) }
    }

    it('opens again on the save in flight, and closes when it lands', async () => {
      const { view, reopen, checked, save, isOpen, finish } = await closeMidSave()
      reopen()
      expect(checked()).toEqual(['3+'])
      expect(view.getByTestId('experience-sheet-1-2')).toBeDisabled()
      await save()
      expect(mockChange).toHaveBeenCalledTimes(1)
      await act(async () => finish())
      expect(isOpen()).toBe(false)
    })

    it('opens on the new answer once it has landed', async () => {
      const { view, reopen, checked, finish } = await closeMidSave()
      await act(async () => finish())
      athlete(3, 'Advanced')
      view.rerender(<ProfilePage />)
      reopen()
      expect(checked()).toEqual(['3+'])
      expect(view.getByTestId('experience-sheet-save')).toBeDisabled()
    })

    it('says it failed at the next open, with the pick kept, until that is closed', async () => {
      const { view, reopen, checked, isOpen, fail } = await closeMidSave()
      await act(async () => fail())
      expect(isOpen()).toBe(false)
      reopen()
      expect(view.getByTestId('experience-sheet-error')).toBeTruthy()
      expect(checked()).toEqual(['3+'])
      expect(view.getByTestId('experience-sheet-save')).toBeEnabled()
      fireEvent.press(view.getByTestId('experience-sheet-close'))
      reopen()
      expect(view.queryByTestId('experience-sheet-error')).toBeNull()
      expect(checked()).toEqual(['new'])
    })
  })

  it.each([
    ['no connection', new Error('offline'), 'Could not save. Check your connection and try again.'],
    [
      'a reason from the server',
      new ConvexError("That level's workouts aren't available yet."),
      "That level's workouts aren't available yet.",
    ],
  ])('keeps the pick for a retry after %s', async (_, error, message) => {
    mockChange.mockRejectedValueOnce(error)
    const { view, pick, save, checked, isOpen } = openSheet()
    pick('1-2')
    await save()
    expect(view.getByTestId('experience-sheet-error')).toHaveTextContent(message)
    expect(checked()).toEqual(['1-2'])
    await save()
    expect(mockChange).toHaveBeenCalledTimes(2)
    expect(isOpen()).toBe(false)
  })

  it("closes for another account, and the last one's save can't mark its sheet", async () => {
    let fail!: (e: Error) => void
    mockChange.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
    const { view, pick, save, checked, isOpen } = openSheet()
    pick('3+')
    await save()
    athlete(1, 'Moderate', 'user_2')
    view.rerender(<ProfilePage />)
    expect(isOpen()).toBe(false)
    fireEvent.press(view.getByTestId('profile-experience'))
    expect(checked()).toEqual(['1-2'])
    await act(async () => fail(new Error('offline')))
    expect(view.queryByTestId('experience-sheet-error')).toBeNull()
    pick('new')
    await save()
    expect(mockChange.mock.calls.at(-1)).toEqual([{ experience: 'new', expectedUserId: 'user_2' }])
  })

  it('dates Last assessment from the assessment, not the correction', () => {
    mockIntakes = [
      intake(3, { intakeType: 'correction', completedAt: new Date(2026, 10, 3).getTime() }),
      intake(0),
    ]
    const { view } = openSheet()
    expect(view.getByTestId('profile-experience').props.accessibilityLabel).toBe(
      'Experience, 3+ years'
    )
    expect(view.getByTestId('profile-assessment').props.accessibilityLabel).toBe(
      'Last assessment, Sep 28'
    )
  })

  it('only explains the answer when there is no plan to change', () => {
    mockProgram = null
    const { view, isOpen } = openSheet()
    expect(isOpen()).toBe(false)
    expect(view.getByTestId('profile-experience-explanation')).toBeTruthy()
  })

  it('at the largest text wraps the choices and clips no words', () => {
    jest
      .spyOn(RN, 'useWindowDimensions')
      .mockReturnValue({ width: 375, height: 667, scale: 2, fontScale: 3.1 })
    try {
      const { view, pick } = openSheet()
      pick('3+')
      const sheet = view.getByTestId('experience-sheet-preview')
      const texts = [
        ...sheet.findAllByType(RN.Text),
        ...YEARS_CHOICES.flatMap(({ value }) =>
          view.getByTestId(`experience-sheet-${value}`).findAllByType(RN.Text)
        ),
      ]
      expect(texts.length).toBeGreaterThanOrEqual(5)
      expect(texts.filter((text) => text.props.numberOfLines)).toEqual([])
      for (const { value } of YEARS_CHOICES) {
        // A minimum, never a fixed height or width, so the chip grows with its label
        const style = RN.StyleSheet.flatten(
          view.getByTestId(`experience-sheet-${value}`).props.style
        )
        expect(style).toMatchObject({ minHeight: 44 })
        expect([style.height, style.width]).toEqual([undefined, undefined])
      }
      const group = view.getByLabelText('Training experience')
      expect(RN.StyleSheet.flatten(group.props.style)).toMatchObject({ flexWrap: 'wrap' })
    } finally {
      jest.restoreAllMocks()
    }
  })
})
