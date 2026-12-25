import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { ConvexError } from 'convex/values'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

let mockProgram: any
const mockChange = jest.fn()

jest.mock('convex/react', () => ({
  useQuery: (name: string) =>
    name === 'getCurrentProgramState'
      ? mockProgram
      : name === 'getIntakeHistory'
        ? []
        : name === 'getCoreLiftExercises'
          ? []
          : name === 'getTrainingDays'
            ? null
            : undefined,
  useMutation: (name: string) => (name === 'changePosition' ? mockChange : jest.fn()),
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    users: { setGender: 'setGender', setName: 'setName' },
    trainingDaysChange: { getTrainingDays: 'getTrainingDays' },
    streak: { setHold: 'setHold', answerAway: 'answerAway' },
    userPrograms: {
      getCurrentProgramState: 'getCurrentProgramState',
      getProgressSummary: 'getProgressSummary',
      getIntakeHistory: 'getIntakeHistory',
      changeExperience: 'changeExperience',
      changePosition: 'changePosition',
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
import ProfilePage from '../(athlete)/profile'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

/** A soccer athlete on this position's plan. */
function athlete(position: string | null, gppCategoryId: number, id = 'user_1') {
  mockUser = { _id: id, name: 'Test Athlete', email: 'athlete@example.com' }
  mockProgram = {
    phase: 'GPP',
    week: 4,
    day: 1,
    skillLevel: 'Novice',
    sportName: 'Soccer',
    sportCategoryId: 1,
    gppCategoryId,
    position,
    asksPosition: true,
  }
}
const IDS = ['striker', 'midfielder', 'defender', 'goalkeeper', 'unsure']
function show() {
  const view = render(<ProfilePage />, { wrapper: AllTheProviders })
  const open = () => fireEvent.press(view.getByTestId('profile-position'))
  const pick = (id: string) => fireEvent.press(view.getByTestId(`position-sheet-picker-${id}`))
  const button = () => view.getByTestId('position-sheet-save')
  // Not returned to act: it would wait for a save the test holds open
  const save = () =>
    act(async () => {
      fireEvent.press(button())
    })
  const checked = () =>
    IDS.filter(
      (id) =>
        view.getByTestId(`position-sheet-picker-${id}`).props.accessibilityState.checked === true
    )
  const note = () => view.getByTestId('position-sheet-note')
  const isOpen = () => view.queryByTestId('position-sheet-save') !== null
  return { view, open, pick, button, save, checked, note, isOpen }
}
const STARTS = 'Starts with your next workout.\nYou keep your week and maxes.'
const STAYS = 'Your plan stays the same.'

// #499: the Position row changes what the athlete trains as.
describe('Profile position', () => {
  beforeEach(() => {
    athlete('striker', 5)
    mockChange.mockReset().mockResolvedValue({ changed: true })
  })

  it('states the position under its category, and says where the category comes from', () => {
    const { view } = show()
    expect(view.getByTestId('profile-position').props.accessibilityLabel).toBe('Position, Striker')
    expect(view.getByTestId('profile-category').props.accessibilityLabel).toBe('Category, Speed')
    fireEvent.press(view.getByTestId('profile-category'))
    expect(view.getByTestId('profile-category-explanation')).toHaveTextContent(
      'Speed is the training category for your position, Striker.',
      { exact: false }
    )
  })

  it('has no row for a sport that does not ask, or before the workouts are there', () => {
    mockProgram.asksPosition = false
    const { view } = show()
    expect(view.queryByTestId('profile-position')).toBeNull()
    expect(view.getByTestId('profile-category')).toBeTruthy()
  })

  it.each([
    ['Track (Sprints/Jumps)', 'Event, Not set'],
    ['Martial Arts', 'Style, Not set'],
  ])('calls it what %s calls it', (sportName, spoken) => {
    Object.assign(mockProgram, { sportName, position: null })
    expect(show().view.getByTestId('profile-position').props.accessibilityLabel).toBe(spoken)
  })

  it('opens on the saved one, says what a new one does, then saves and closes', async () => {
    const { open, pick, button, save, checked, note, isOpen } = show()
    open()
    expect(checked()).toEqual(['striker'])
    expect(button()).toBeDisabled()
    pick('goalkeeper')
    expect(note()).toHaveTextContent(STARTS)
    expect(note().props.accessibilityLiveRegion).toBe('polite')
    expect(button()).toHaveTextContent('Switch my plan')
    expect(mockChange).not.toHaveBeenCalled()
    await save()
    expect(mockChange.mock.calls).toEqual([[{ position: 'goalkeeper', expectedUserId: 'user_1' }]])
    expect(isOpen()).toBe(false)
  })

  it('without a position picks nothing for them, and "Not sure yet" keeps the plan', async () => {
    athlete(null, 1)
    const { open, pick, button, save, checked, note, isOpen } = show()
    open()
    expect(checked()).toEqual([])
    expect(button()).toBeDisabled()
    pick('unsure')
    expect(note()).toHaveTextContent(STAYS)
    expect(button()).toHaveTextContent('Keep my plan')
    await save()
    expect([mockChange.mock.calls, isOpen()]).toEqual([[], false])
  })

  it('goes back to the sport’s own plan with "Not sure yet"', async () => {
    const { open, pick, button, save, note } = show()
    open()
    pick('unsure')
    expect(note()).toHaveTextContent(STARTS)
    expect(button()).toHaveTextContent('Switch my plan')
    await save()
    expect(mockChange.mock.calls).toEqual([[{ position: null, expectedUserId: 'user_1' }]])
  })

  it('does not promise a switch when the category is the same', () => {
    athlete(null, 1)
    const { open, pick, button, note } = show()
    open()
    pick('midfielder')
    expect(note()).toHaveTextContent(STAYS)
    expect(button()).toHaveTextContent('Save')
  })

  it('Close saves nothing, and the next open starts from the saved one', () => {
    const { view, open, pick, checked, isOpen } = show()
    open()
    pick('defender')
    fireEvent.press(view.getByTestId('position-sheet-close'))
    expect(isOpen()).toBe(false)
    open()
    expect(checked()).toEqual(['striker'])
    expect(mockChange).not.toHaveBeenCalled()
  })

  it('saves once, with the field locked, and opens again on the save in flight', async () => {
    let finish!: () => void
    mockChange.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)))
    const { view, open, pick, save, checked, isOpen } = show()
    open()
    pick('unsure')
    await save()
    pick('defender')
    expect(checked()).toEqual(['unsure'])
    await save()
    fireEvent.press(view.getByTestId('position-sheet-close'))
    open()
    expect(checked()).toEqual(['unsure'])
    expect(mockChange).toHaveBeenCalledTimes(1)
    await act(async () => finish())
    expect(isOpen()).toBe(false)
  })

  it.each([
    ['no connection', new Error('offline'), 'Could not save. Check your connection and try again.'],
    [
      'a reason from the server',
      new ConvexError('Your sport doesn’t have that choice.'),
      'Your sport doesn’t have that choice.',
    ],
  ])('keeps the pick for a retry after %s', async (_, error, message) => {
    mockChange.mockRejectedValueOnce(error)
    const { view, open, pick, save, checked, isOpen } = show()
    open()
    pick('defender')
    await save()
    expect(view.getByTestId('position-sheet-error')).toHaveTextContent(message)
    expect(checked()).toEqual(['defender'])
    await save()
    expect([mockChange.mock.calls.length, isOpen()]).toEqual([2, false])
  })

  it("closes for another account, and the last one's save can't mark its sheet", async () => {
    let fail!: (e: Error) => void
    mockChange.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
    const { view, open, pick, save, checked, isOpen } = show()
    open()
    pick('defender')
    await save()
    athlete('goalkeeper', 7, 'user_2')
    view.rerender(<ProfilePage />)
    expect(isOpen()).toBe(false)
    open()
    expect(checked()).toEqual(['goalkeeper'])
    await act(async () => fail(new Error('offline')))
    expect(view.queryByTestId('position-sheet-error')).toBeNull()
    pick('striker')
    await save()
    expect(mockChange.mock.calls.at(-1)).toEqual([
      { position: 'striker', expectedUserId: 'user_2' },
    ])
  })
})
