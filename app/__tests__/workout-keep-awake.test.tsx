import { renderHook } from '@testing-library/react-native'

// Whether the workout screen is focused: focus runs the callback, blur its cleanup
let mockFocused = true
jest.mock('expo-router', () => {
  const ReactActual = jest.requireActual('react')
  return {
    useFocusEffect: (cb: () => void | (() => void)) => {
      const focused = mockFocused
      ReactActual.useEffect(() => (focused ? cb() : undefined), [cb, focused])
    },
  }
})

const mockActivate = jest.fn()
const mockDeactivate = jest.fn()
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: (...args: unknown[]) => mockActivate(...args),
  deactivateKeepAwake: (...args: unknown[]) => mockDeactivate(...args),
}))

import { useKeepScreenAwake, WORKOUT_KEEP_AWAKE_TAG } from '../../hooks/useKeepScreenAwake'

describe('useKeepScreenAwake', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockFocused = true
    mockActivate.mockResolvedValue(undefined)
    mockDeactivate.mockResolvedValue(undefined)
  })

  it('keeps the screen on while the workout screen is focused and the workout is under way', () => {
    renderHook(() => useKeepScreenAwake(true))
    expect(mockActivate).toHaveBeenCalledTimes(1)
    expect(mockActivate).toHaveBeenCalledWith(WORKOUT_KEEP_AWAKE_TAG)
    expect(mockDeactivate).not.toHaveBeenCalled()
  })

  it('does nothing when there is no workout under way', () => {
    renderHook(() => useKeepScreenAwake(false))
    expect(mockActivate).not.toHaveBeenCalled()
  })

  it('lets the screen lock again when the athlete leaves the screen', () => {
    const { rerender } = renderHook(() => useKeepScreenAwake(true))
    mockFocused = false
    rerender({})
    expect(mockDeactivate).toHaveBeenCalledWith(WORKOUT_KEEP_AWAKE_TAG)
  })

  it('lets the screen lock again once the workout is finished or exited', () => {
    const { rerender } = renderHook(
      ({ active }: { active: boolean }) => useKeepScreenAwake(active),
      {
        initialProps: { active: true },
      }
    )
    rerender({ active: false })
    expect(mockDeactivate).toHaveBeenCalledTimes(1)
    expect(mockActivate).toHaveBeenCalledTimes(1)
  })

  it('releases on unmount, and never stacks a second request', () => {
    const { rerender, unmount } = renderHook(() => useKeepScreenAwake(true))
    rerender({})
    expect(mockActivate).toHaveBeenCalledTimes(1)
    unmount()
    expect(mockDeactivate).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when the browser refuses the wake lock', async () => {
    mockActivate.mockRejectedValue(new Error('NotAllowedError'))
    mockDeactivate.mockRejectedValue(new Error('NotAllowedError'))
    const { unmount } = renderHook(() => useKeepScreenAwake(true))
    unmount()
    // Let the rejected promises settle: an unhandled rejection would fail the run
    await Promise.resolve()
    await Promise.resolve()
  })
})
