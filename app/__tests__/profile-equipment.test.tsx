import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import type { EquipmentSetup } from '../../lib/trainingEquipment'

let mockProgram: any
const mockSaveEquipment = jest.fn()
jest.mock('convex/react', () => ({
  useQuery: (name: string) => {
    if (name === 'getCurrentProgramState') return mockProgram
    if (name === 'getTrainingDays') return null
    if (name === 'getIntakeHistory') return []
    if (name === 'getCoreLiftExercises') return []
    return undefined
  },
  useMutation: (name: string) => (name === 'setEquipmentSetup' ? mockSaveEquipment : jest.fn()),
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
    mockSaveEquipment.mockReset()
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
})
