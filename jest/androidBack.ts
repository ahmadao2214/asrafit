import { act } from '@testing-library/react-native'
import { BackHandler, Platform } from 'react-native'

type Handler = () => boolean | null | undefined

/**
 * Runs the test as Android with a working Back button. Like the phone, `press()` asks the
 * newest handler first and stops at the first that returns true. It returns whether one did:
 * false means Android would close the app. Call `restore()` in `afterEach`.
 */
export function mockAndroidBack() {
  const handlers: Handler[] = []
  const platform = jest.replaceProperty(Platform, 'OS', 'android')
  const listener = jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_event, handler) => {
      const entry = handler as unknown as Handler
      handlers.push(entry)
      return {
        remove: () => {
          const at = handlers.indexOf(entry)
          if (at >= 0) handlers.splice(at, 1)
        },
      }
    })
  return {
    press(): boolean {
      let handled = false
      act(() => {
        handled = [...handlers].reverse().some((handler) => handler() === true)
      })
      return handled
    },
    restore() {
      platform.restore()
      listener.mockRestore()
    },
  }
}
