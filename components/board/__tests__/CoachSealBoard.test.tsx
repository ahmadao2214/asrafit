import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import * as Haptics from 'expo-haptics'
import { CoachSealBoard } from '../CoachSealBoard'
import { forgetBoardFaces } from '../boardFaces'
import { setMockTypeface } from '../../../jest/skiaMock'
import { buildFinishClapDeck } from '../../../lib/workoutScreens'

// The native board with the real engine and frame loop; Skia and Reanimated
// are the Jest stand-ins, so a test reads the board's choices, not its pixels.

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  impactAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Medium: 'medium' },
}))
const mockReduced = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced.value }))

const base = {
  workoutName: 'Lower Body Foundation',
  setsLogged: 16,
  totalWeightMoved: 7485,
  topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
}
const EARLY = buildFinishClapDeck(base)
const LATE = buildFinishClapDeck({
  ...base,
  newPR: { load: 240, liftName: 'Back Squat', single: false },
})
const PR = 'New estimated 1RM, Back Squat, 240 lb.'
const VOLUME = 'Total volume, 7,485 lb moved.'
const SETS = 'Lower Body Foundation, 16 sets logged.'
// The static lettering is hidden from screen readers, so queries must ask for hidden elements
const HIDDEN = { includeHiddenElements: true }

describe('CoachSealBoard (native)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockReduced.value = false
    setMockTypeface({ face: true })
    jest.mocked(Haptics.notificationAsync).mockClear()
    jest.mocked(Haptics.impactAsync).mockClear()
  })
  afterEach(() => {
    jest.useRealTimers()
    setMockTypeface(null)
    forgetBoardFaces()
  })

  const board = (deck = EARLY) => (
    <CoachSealBoard sport="basketball" scheme="whiteboard" deck={deck} testID="board" />
  )
  const layout = (r: ReturnType<typeof render>) =>
    act(() => {
      fireEvent(r.getByTestId('board'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 339, height: 232 } },
      })
    })
  const tick = (ms: number) =>
    act(() => {
      jest.advanceTimersByTime(ms)
    })
  const label = (r: ReturnType<typeof render>) => r.getByTestId('board').props.accessibilityLabel
  const buzzes = () =>
    jest.mocked(Haptics.notificationAsync).mock.calls.length +
    jest.mocked(Haptics.impactAsync).mock.calls.length

  // #256: a best that lands 515 ms into the opening restarted it from blank
  it('keeps the opening running when a new best lands mid-opening: one lock, one success buzz', () => {
    const r = render(board())
    layout(r)
    tick(515)
    expect(buzzes()).toBe(0)
    r.rerender(board(LATE))
    expect(label(r)).toBe(PR)
    // The opening locks on its own clock (about 660 ms in), not 660 ms after the new deck
    tick(250)
    expect(buzzes()).toBe(1)
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success')
    tick(2000)
    expect(buzzes()).toBe(1)
    expect(label(r)).toBe(PR)
    r.unmount()
  })

  it('keeps the card on screen when a new best lands after the opening locked', () => {
    const r = render(board())
    layout(r)
    tick(1500)
    expect(label(r)).toBe(VOLUME)
    r.rerender(board(LATE))
    tick(1500)
    expect(label(r)).toBe(VOLUME)
    expect(buzzes()).toBe(1)
    r.unmount()
  })

  describe('under Reduce Motion', () => {
    beforeEach(() => {
      mockReduced.value = true
      // Skia not ready: no typeface yet, so no face has been drawn
      setMockTypeface(null)
      forgetBoardFaces()
    })

    it('shows the card as plain lettering on its first paint, hidden from screen readers', () => {
      const r = render(board())
      const still = r.getByTestId('board-static', HIDDEN)
      expect(still.props.accessibilityElementsHidden).toBe(true)
      expect(still.props.importantForAccessibility).toBe('no-hide-descendants')
      expect(still.props.pointerEvents).toBe('none')
      expect(r.getByText('7,485', HIDDEN)).toBeTruthy()
      expect(r.queryByText('7,485')).toBeNull()
      // The board itself stays the one button, labelled with the card
      expect(label(r)).toBe(VOLUME)
      r.unmount()
    })

    it('follows the card a screen reader moves to before Skia is ready', () => {
      const r = render(board())
      act(() => {
        fireEvent(r.getByTestId('board'), 'accessibilityAction', {
          nativeEvent: { actionName: 'activate' },
        })
      })
      expect(label(r)).toBe(SETS)
      expect(r.getByText('16', HIDDEN)).toBeTruthy()
      expect(r.queryByText('7,485', HIDDEN)).toBeNull()
      r.unmount()
    })

    it('steps aside once Skia has drawn the face, and never buzzes', () => {
      setMockTypeface({ face: true })
      const r = render(board())
      layout(r)
      r.rerender(board())
      const style = [r.getByTestId('board-static', HIDDEN).props.style].flat(Infinity)
      expect(style.some((s: { opacity?: number } | undefined) => s?.opacity === 0)).toBe(true)
      expect(buzzes()).toBe(0)
      r.unmount()
    })

    it('not shown when motion is allowed: the opening draws the lettering', () => {
      mockReduced.value = false
      const r = render(board())
      expect(r.queryByTestId('board-static', HIDDEN)).toBeNull()
      r.unmount()
    })
  })
})
