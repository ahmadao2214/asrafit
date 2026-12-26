import React from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render, userEvent } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import { dragSheet, webConfig } from '../../../jest/webSheet'
import { DeleteAccountSheet } from '../DeleteAccountSheet'

const mockDelete = jest.fn()
jest.mock('convex/react', () => ({ useAction: () => mockDelete }))
jest.mock('@clerk/clerk-expo', () => ({
  useClerk: () => ({ signOut: jest.fn(), user: { id: 'user_1' } }),
}))
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn() }) }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.setTimeout(20000)

const SHEET = 'delete-account-sheet-sheet'

function openSheet() {
  const props = { userId: 'user_1', open: true, onOpenChange: jest.fn() }
  const view = render(
    <TamaguiProvider config={webConfig}>
      <DeleteAccountSheet {...props} />
    </TamaguiProvider>
  )
  return { view, close: props.onOpenChange }
}
type View = ReturnType<typeof openSheet>['view']

describe('DeleteAccountSheet on web', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.replaceProperty(Platform, 'OS', 'web')
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it.each([
    [
      'swiped down',
      async (_view: View, { drag, release }: ReturnType<typeof dragSheet>) => {
        drag(400)
        release()
      },
    ],
    [
      'left with a tap outside',
      (view: View) =>
        userEvent
          .setup({ advanceTimers: jest.advanceTimersByTime })
          .press(view.getByTestId(`${SHEET}-overlay`)),
    ],
  ])('stays put when %s while it deletes, so a failure can be read', async (_way, leave) => {
    let fail!: (error: Error) => void
    mockDelete.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)))
    const { view, close } = openSheet()
    fireEvent.press(view.getByTestId('delete-account-continue'))
    fireEvent.changeText(view.getByTestId('delete-account-confirm-input'), 'DELETE')
    const finger = dragSheet(view, SHEET)
    const rest = finger.top()
    fireEvent.press(view.getByTestId('delete-account-submit'))
    await leave(view, finger)
    expect(close).not.toHaveBeenCalled()
    await act(async () => fail(new Error('network')))
    expect(view.getByTestId('delete-account-error')).toBeTruthy()
    expect(finger.top()).toBe(rest)
    // It lets go again once nothing is being deleted
    await leave(view, finger)
    expect(close).toHaveBeenCalledWith(false)
  })
})
