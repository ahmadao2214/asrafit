import { act, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { useWebKeyboardHeight, useWebKeyboardInset } from '../../../../hooks/useWebKeyboardInset'

const page = global.window as unknown as { innerHeight?: number; visualViewport?: unknown }
const before = { ...page, os: Platform.OS }
const listeners = new Set<() => void>()
const visible = {
  height: 800,
  offsetTop: 0,
  scale: 1,
  addEventListener: (_: string, listener: () => void) => listeners.add(listener),
  removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
}

afterEach(() => {
  Platform.OS = before.os
  page.innerHeight = before.innerHeight
  page.visualViewport = before.visualViewport
})

it('gives the height a phone browser’s keyboard covers, and nothing for its bars or a pinch', () => {
  Platform.OS = 'web'
  page.innerHeight = 800
  page.visualViewport = visible
  const { result } = renderHook(() => [useWebKeyboardInset(), useWebKeyboardHeight()])
  const at = (next: Partial<typeof visible>) => {
    Object.assign(visible, { height: 800, offsetTop: 0, scale: 1 }, next)
    act(() => listeners.forEach((listener) => listener()))
    return result.current
  }
  expect([
    at({ height: 480 }),
    at({ height: 480, offsetTop: 120 }),
    at({ height: 744 }),
    at({ height: 400, scale: 2 }),
    at({}),
  ]).toEqual([
    [320, 320],
    // The browser slid the page up: less of its bottom is covered, by the same keyboard.
    [200, 320],
    [0, 0],
    [0, 0],
    [0, 0],
  ])
})

it('is 0 on native, where there is no visual viewport', () => {
  expect(renderHook(() => useWebKeyboardInset()).result.current).toBe(0)
  expect(renderHook(() => useWebKeyboardHeight()).result.current).toBe(0)
})
