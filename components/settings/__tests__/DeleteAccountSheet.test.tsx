import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { DeleteAccountSheet } from '../DeleteAccountSheet'

const mockDelete = jest.fn()
const mockSignOut = jest.fn()
const mockForget = jest.fn()
const mockClear = jest.fn()
const mockClearSets = jest.fn()
const mockReplace = jest.fn()
jest.mock('convex/react', () => ({ useAction: () => mockDelete }))
jest.mock('@clerk/clerk-expo', () => ({
  useClerk: () => ({ signOut: mockSignOut, user: { id: 'user_1' } }),
}))
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }))
jest.mock('../../../lib/analytics', () => ({
  analytics: { forgetDeletedAccount: () => mockForget() },
}))
jest.mock('../../../lib/firstRunStorage', () => ({
  firstRunDraft: { clear: (id?: string) => mockClear(id) },
}))
jest.mock('../../../lib/keptSetsStorage', () => ({
  keptSets: { clear: (id: string) => mockClearSets(id) },
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

function openSheet() {
  const close = jest.fn()
  const view = render(
    <TamaguiProvider config={config}>
      <DeleteAccountSheet userId="athlete_1" open onOpenChange={close} />
    </TamaguiProvider>
  )
  return { ...view, close }
}
describe('DeleteAccountSheet', () => {
  beforeEach(() => jest.clearAllMocks())
  afterEach(() => jest.restoreAllMocks())
  it('cancels before confirmation without erasing data', async () => {
    const { getByTestId, close } = openSheet()
    await act(async () => {})
    fireEvent.press(getByTestId('delete-account-cancel'))
    expect(close).toHaveBeenCalledWith(false)
    expect(mockDelete).not.toHaveBeenCalled()
    expect(mockForget).not.toHaveBeenCalled()
  })
  it('allows retry after failure and discards the local queue before signing out', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    mockDelete.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(null)
    const { getByTestId } = openSheet()
    fireEvent.press(getByTestId('delete-account-continue'))
    const submit = () => fireEvent.press(getByTestId('delete-account-submit'))
    submit()
    expect(mockDelete).not.toHaveBeenCalled()
    fireEvent.changeText(getByTestId('delete-account-confirm-input'), 'DELETE')
    await act(async () => {
      submit()
    })
    expect(getByTestId('delete-account-error')).toHaveTextContent(/try again/i)
    expect(mockForget).not.toHaveBeenCalled()
    expect(mockSignOut).not.toHaveBeenCalled()
    await act(async () => {
      submit()
    })
    expect(mockDelete).toHaveBeenCalledTimes(2)
    expect(mockForget).toHaveBeenCalledTimes(1)
    expect(mockClear.mock.calls).toEqual([['user_1']])
    expect(mockClearSets.mock.calls).toEqual([['athlete_1']])
    expect(mockForget.mock.invocationCallOrder[0]).toBeLessThan(
      mockSignOut.mock.invocationCallOrder[0]
    )
    expect(mockReplace).toHaveBeenCalledWith('/(first-run)')
  })
})
