import React from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render, userEvent } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { dragSheet, webConfig } from '../../../jest/webSheet'
import { DeleteAccountSheet } from '../DeleteAccountSheet'

const mockDelete = jest.fn()
const mockSignOut = jest.fn()
const mockForget = jest.fn()
const mockClear = jest.fn()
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
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

function openSheet(settings = config) {
  const close = jest.fn()
  const view = render(
    <TamaguiProvider config={settings}>
      <DeleteAccountSheet open onOpenChange={close} />
    </TamaguiProvider>
  )
  return { ...view, close }
}
describe('DeleteAccountSheet', () => {
  beforeEach(() => jest.clearAllMocks())
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })
  it('cancels before confirmation without erasing data', async () => {
    const { getByTestId, close } = openSheet()
    await act(async () => {})
    fireEvent.press(getByTestId('delete-account-cancel'))
    expect(close).toHaveBeenCalledWith(false)
    expect(mockDelete).not.toHaveBeenCalled()
    expect(mockForget).not.toHaveBeenCalled()
  })
  it.each([
    [
      'swiped down',
      async (
        _view: ReturnType<typeof openSheet>,
        { drag, release }: ReturnType<typeof dragSheet>
      ) => {
        drag(400)
        release()
      },
    ],
    [
      'left with a tap outside',
      (view: ReturnType<typeof openSheet>) =>
        userEvent
          .setup({ advanceTimers: jest.advanceTimersByTime })
          .press(view.getByTestId('delete-account-sheet-sheet-overlay')),
    ],
  ])('stays put when %s while it deletes, so a failure can be read', async (_way, leave) => {
    jest.useFakeTimers()
    jest.replaceProperty(Platform, 'OS', 'web')
    jest.spyOn(console, 'error').mockImplementation(() => {})
    let fail!: (error: Error) => void
    mockDelete.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)))
    const view = openSheet(webConfig)
    fireEvent.press(view.getByTestId('delete-account-continue'))
    fireEvent.changeText(view.getByTestId('delete-account-confirm-input'), 'DELETE')
    const finger = dragSheet(view, 'delete-account-sheet-sheet')
    const rest = finger.top()
    fireEvent.press(view.getByTestId('delete-account-submit'))
    await leave(view, finger)
    expect(view.close).not.toHaveBeenCalled()
    await act(async () => fail(new Error('network')))
    expect(view.getByTestId('delete-account-error')).toBeTruthy()
    expect(finger.top()).toBe(rest)
    // It lets go again once nothing is being deleted
    await leave(view, finger)
    expect(view.close).toHaveBeenCalledWith(false)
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
    expect(mockForget.mock.invocationCallOrder[0]).toBeLessThan(
      mockSignOut.mock.invocationCallOrder[0]
    )
    expect(mockReplace).toHaveBeenCalledWith('/(first-run)')
  })
})
