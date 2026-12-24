import { AccessibilityInfo, Platform, type GestureResponderEvent } from 'react-native'
import { act, renderHook } from '@testing-library/react-native'
import { useByTouch } from '../pressPoint'

const event = (nativeEvent: object) => ({ nativeEvent }) as GestureResponderEvent
const TOUCH = event({ locationX: 12, locationY: 8 })
const { OS } = Platform

afterEach(() => {
  Platform.OS = OS
  jest.restoreAllMocks()
})

const heard = async (on: boolean) => {
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(on)
  const { result } = renderHook(() => useByTouch())
  await act(async () => {})
  return result.current
}

it('knows a finger from a screen reader, which presses the middle of the control', async () => {
  expect((await heard(false))(TOUCH)).toBe(true)
  expect((await heard(true))(TOUCH)).toBe(false)
})

it('knows a click from a key press on the web', async () => {
  Platform.OS = 'web'
  const byTouch = await heard(false)
  const at = { offsetX: 12, offsetY: 8 }
  expect([
    byTouch(event({ ...at, detail: 1 })),
    byTouch(event({ ...at, detail: 0 })),
    byTouch(undefined),
  ]).toEqual([true, false, false])
})
