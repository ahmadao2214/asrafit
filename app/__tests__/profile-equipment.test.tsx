import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import type { EquipmentSetup } from '../../lib/trainingEquipment'

let mockProgram: any
let mockHomeWeights: any
const mockSaveEquipment = jest.fn()
const mockSaveWeights = jest.fn()
jest.mock('convex/react', () => ({
  useQuery: (name: string) => {
    if (name === 'getCurrentProgramState') return mockProgram
    if (name === 'getTrainingDays') return null
    if (name === 'getIntakeHistory') return []
    if (name === 'getCoreLiftExercises') return []
    return undefined
  },
  useQueries: (queries: Record<string, { query: string }>) =>
    queries.answer?.query === 'getCurrentUserProgram' ? { answer: mockHomeWeights } : {},
  useMutation: (name: string) =>
    name === 'setEquipmentSetup'
      ? mockSaveEquipment
      : name === 'setHomeWeights'
        ? mockSaveWeights
        : jest.fn(),
}))
jest.mock('convex/server', () => ({ getFunctionName: (query: string) => query }))
const mockReport = jest.fn()
jest.mock('../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockReport(...args),
}))
jest.mock('../../convex/_generated/api', () => ({
  api: {
    streak: { setHold: 'setHold', answerAway: 'answerAway' },
    trainingDaysChange: { getTrainingDays: 'getTrainingDays' },
    users: { setGender: 'setGender' },
    userPrograms: {
      getCurrentProgramState: 'getCurrentProgramState',
      getIntakeHistory: 'getIntakeHistory',
      setEquipmentSetup: 'setEquipmentSetup',
      getCurrentUserProgram: 'getCurrentUserProgram',
      setHomeWeights: 'setHomeWeights',
    },
    userMaxes: { getCoreLiftExercises: 'getCoreLiftExercises', setMaxBySlug: 'setMaxBySlug' },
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
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser, isLoading: false }) }))

import ProfilePage from '../(athlete)/profile'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const PROGRAM = {
  phase: 'SPP',
  week: 2,
  day: 3,
  skillLevel: 'Moderate',
  gppCategoryId: 2,
  sportName: 'Basketball',
  equipmentSetup: { mode: 'gym', gear: [] },
}

describe('Profile: Training equipment', () => {
  beforeEach(() => {
    mockProgram = PROGRAM
    mockHomeWeights = {}
    mockSaveEquipment.mockReset()
    mockSaveWeights.mockReset()
    mockReport.mockReset()
    mockUser = { _id: 'user_1', name: 'Test Athlete', email: 'athlete@example.com' }
  })

  it('edits the default in one row, saving only when confirmed', async () => {
    const { getByTestId, queryByTestId, rerender } = render(<ProfilePage />, { wrapper })
    expect(getByTestId('profile-equipment-value')).toHaveTextContent('Gym')
    fireEvent.press(getByTestId('profile-equipment'))
    fireEvent.press(getByTestId('profile-equipment-home'))
    fireEvent.press(getByTestId('profile-equipment-gear-pull_up_bar'))
    fireEvent.press(getByTestId('profile-equipment-cancel'))
    expect(mockSaveEquipment).not.toHaveBeenCalled()
    expect(queryByTestId('profile-equipment-selector')).toBeNull()
    fireEvent.press(getByTestId('profile-equipment'))
    expect(queryByTestId('profile-equipment-gear-pull_up_bar')).toBeNull()
    fireEvent.press(getByTestId('profile-equipment-home'))
    fireEvent.press(getByTestId('profile-equipment-gear-kettlebell'))
    const next: EquipmentSetup = { mode: 'home', gear: ['kettlebell'] }
    await act(async () => fireEvent.press(getByTestId('profile-equipment-save')))
    expect(mockSaveEquipment).toHaveBeenCalledWith({ equipmentSetup: next })
    expect(queryByTestId('profile-equipment-selector')).toBeNull()
    mockProgram = { ...PROGRAM, equipmentSetup: next }
    rerender(<ProfilePage />)
    expect(getByTestId('profile-equipment-value')).toHaveTextContent('Home')
    fireEvent.press(getByTestId('profile-equipment'))
    expect(getByTestId('profile-equipment-gear-kettlebell')).toBeChecked()
    expect(getByTestId('profile-equipment-save')).toBeDisabled()
    fireEvent.press(getByTestId('profile-equipment-gear-band'))
    fireEvent.press(getByTestId('profile-equipment-gear-band'))
    expect(getByTestId('profile-equipment-save')).toBeDisabled()
  })

  it('keeps a failed edit for retry and disables equipment while saving', async () => {
    mockProgram = { ...PROGRAM, equipmentSetup: { mode: 'home', gear: ['bench'] } }
    let fail!: (reason: Error) => void
    mockSaveEquipment.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject
      })
    )
    const { getByTestId, queryByTestId } = render(<ProfilePage />, { wrapper })
    fireEvent.press(getByTestId('profile-equipment'))
    fireEvent.press(getByTestId('profile-equipment-gear-bench'))
    fireEvent.press(getByTestId('profile-equipment-save'))
    expect(getByTestId('profile-equipment-gear-bench')).toBeDisabled()
    expect(getByTestId('profile-equipment-gym')).toBeDisabled()
    expect(getByTestId('profile-equipment-save')).toBeDisabled()
    await act(async () => fail(new Error('offline')))
    expect(getByTestId('profile-equipment-error')).toBeTruthy()
    expect(getByTestId('profile-equipment-gear-bench')).not.toBeChecked()
    await act(async () => fireEvent.press(getByTestId('profile-equipment-save')))
    expect(mockSaveEquipment).toHaveBeenCalledTimes(2)
    expect(mockSaveEquipment).toHaveBeenLastCalledWith({
      equipmentSetup: { mode: 'home', gear: [] },
    })
    expect(queryByTestId('profile-equipment-error')).toBeNull()
  })

  it('closes an edit on account change and shows no row before there is a program', () => {
    const { getByTestId, queryByTestId, rerender } = render(<ProfilePage />, { wrapper })
    fireEvent.press(getByTestId('profile-equipment'))
    fireEvent.press(getByTestId('profile-equipment-home'))
    mockUser = { ...mockUser, _id: 'other' }
    rerender(<ProfilePage />)
    expect(queryByTestId('profile-equipment-selector')).toBeNull()
    mockProgram = null
    rerender(<ProfilePage />)
    expect(queryByTestId('profile-equipment')).toBeNull()
    expect(mockSaveEquipment).not.toHaveBeenCalled()
  })

  it('saves the weights and the equipment, and after a failure only what is left', async () => {
    const { getByTestId, getByLabelText, queryByTestId, rerender } = render(<ProfilePage />, {
      wrapper,
    })
    fireEvent.press(getByTestId('profile-equipment'))
    fireEvent.press(getByTestId('profile-equipment-home'))
    fireEvent.press(getByTestId('profile-equipment-gear-dumbbell'))
    fireEvent.press(getByTestId('profile-weights-dumbbell'))
    fireEvent.press(getByTestId('profile-weights-rack-25'))
    fireEvent.press(getByTestId('profile-weights-done'))
    mockSaveEquipment.mockRejectedValueOnce(new Error('no'))
    await act(async () => fireEvent.press(getByTestId('profile-equipment-save')))
    const homeWeights = { dumbbell: { fixed: [{ lb: 25, count: 2 }] } }
    expect(mockSaveWeights.mock.calls).toEqual([
      [{ homeWeights, from: { dumbbell: { fixed: [] } } }],
    ])
    expect(getByTestId('profile-equipment-error')).toBeTruthy()

    // The saved weights arrive
    mockHomeWeights = { homeWeights }
    rerender(<ProfilePage />)
    expect(getByLabelText('Dumbbells, 25 lb pair')).toBeTruthy()
    await act(async () => fireEvent.press(getByTestId('profile-equipment-save')))
    expect(mockSaveWeights).toHaveBeenCalledTimes(1)
    expect(mockSaveEquipment).toHaveBeenLastCalledWith({
      equipmentSetup: { mode: 'home', gear: ['dumbbell'] },
    })
    expect(queryByTestId('profile-equipment-save')).toBeNull()
  })

  it('keeps Profile and its equipment working when the weights can’t be read', async () => {
    mockProgram = { ...PROGRAM, equipmentSetup: { mode: 'home', gear: ['dumbbell'] } }
    mockHomeWeights = new Error('Server Error')
    const { getByTestId, getByLabelText } = render(<ProfilePage />, { wrapper })
    expect(mockReport).toHaveBeenCalledTimes(1)
    fireEvent.press(getByTestId('profile-equipment'))
    expect(getByLabelText('Dumbbells, Loading…')).toBeDisabled()
    fireEvent.press(getByTestId('profile-equipment-gear-bench'))
    await act(async () => fireEvent.press(getByTestId('profile-equipment-save')))
    expect(mockSaveWeights).not.toHaveBeenCalled()
    expect(mockSaveEquipment).toHaveBeenCalledTimes(1)
  })
})
