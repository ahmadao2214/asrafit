import React from 'react'
import { Dimensions, Text } from 'react-native'
import { act, fireEvent, render, renderHook } from '@testing-library/react-native'
import * as Haptics from 'expo-haptics'
import { ReplayMask } from '../../ReplayMask'
import { CoachSealBoard } from '../CoachSealBoard'
import { forgetBoardFaces } from '../boardFaces'
import { useActiveCard } from '../chalkClapShared'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
  setMockTypeface,
} from '../../../jest/skiaMock'
import { sealScale } from '../../../lib/coachSealEngine'
import { buildFinishClapDeck } from '../../../lib/workoutScreens'

type Deck = ReturnType<typeof buildFinishClapDeck>

// The native board with the real engine and frame loop; Skia and Reanimated
// are the Jest stand-ins, so a test reads the board's choices, not its pixels.

// The Reduce Motion setting the app started with (Reanimated reads it synchronously)
const mockStartup = { value: false }
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../../jest/reanimatedMock'),
  useReducedMotion: () => mockStartup.value,
}))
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
    mockStartup.value = false
    setMockTypeface({ face: true })
    jest.mocked(Haptics.notificationAsync).mockClear()
    jest.mocked(Haptics.impactAsync).mockClear()
  })
  afterEach(() => {
    jest.useRealTimers()
    recordMockCanvasCalls(false)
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

    it('keeps the lettering above both canvases once Skia draws, and Skia draws no text', () => {
      setMockTypeface({ face: true })
      recordMockCanvasCalls(true)
      const r = render(board())
      layout(r)
      expect(mockCanvasCalls()).not.toContain('drawText')
      // The replay mask holds every layer, and the lettering is the last of them: it paints
      // over the ground and the face
      const mask = r.getByTestId('board').props.children as React.ReactElement<{
        children: React.ReactElement[]
      }>
      expect(mask.type).toBe(ReplayMask)
      const last = [mask.props.children]
        .flat(Infinity)
        .filter(Boolean)
        .pop() as React.ReactElement<{
        testID?: string
      }>
      expect(last.props.testID).toBe('board-static')
      expect(r.getByText('7,485', HIDDEN)).toBeTruthy()
      expect(buzzes()).toBe(0)
      clearMockCanvasCalls()
      r.unmount()
    })

    const heroStyle = (r: ReturnType<typeof render>, hero: string) => {
      const text = r.getByText(hero, HIDDEN)
      expect(text.props.allowFontScaling).toBe(false)
      return Object.assign({}, ...[text.props.style].flat()) as { fontSize: number }
    }

    // One scale for the lettering and the seal: on a 288 pt board the seal is 0.847 of reference
    it('scales the lettering with the seal on a narrow board, and keeps it through layout', () => {
      const narrow = 75 * sealScale(288, 232).scale
      const window = Dimensions.get('window')
      const size = jest.spyOn(Dimensions, 'get').mockReturnValue({ ...window, width: 320 })
      const r = render(board())
      size.mockRestore()
      expect(heroStyle(r, '7,485').fontSize).toBeCloseTo(narrow)
      fireEvent(r.getByTestId('board'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 288, height: 232 } },
      })
      expect(heroStyle(r, '7,485').fontSize).toBeCloseTo(narrow)
      r.unmount()
    })

    it('fits a long eyebrow to the seal in fixed metrics, one line per text', () => {
      const deck = buildFinishClapDeck({
        ...base,
        newPR: { load: 240, liftName: 'Trap Bar Deadlift', single: false },
      })
      const r = render(board(deck))
      const lines = r
        .UNSAFE_getAllByType(Text)
        .filter((t) => t.props.allowFontScaling === false && t.props.numberOfLines === 1)
        .map((t) => String(t.props.children))
      // Eyebrow (wrapped at its dot), hero and unit: every word of the eyebrow is drawn
      expect(lines.join(' ')).toContain(deck[0].eyebrow.replace(' · ', ' '))
      expect(lines.length).toBeGreaterThanOrEqual(4)
      r.unmount()
    })

    it('flips on a physical tap before Skia is ready', () => {
      const r = render(board())
      const touch = { identifier: 1, locationX: 150, locationY: 100, timestamp: 0 }
      const event = { nativeEvent: { changedTouches: [touch], touches: [touch] } }
      act(() => {
        fireEvent(r.getByTestId('board'), 'responderGrant', event)
        fireEvent(r.getByTestId('board'), 'responderRelease', {
          nativeEvent: { changedTouches: [touch], touches: [] },
        })
      })
      expect(label(r)).toBe(SETS)
      expect(r.getByText('16', HIDDEN)).toBeTruthy()
      // A best that lands after the tap leaves the athlete on their card
      r.rerender(board(LATE))
      expect(label(r)).toBe(SETS)
      expect(r.getByText('16', HIDDEN)).toBeTruthy()
      r.unmount()
    })

    it('uses the startup setting while the live one is unknown', () => {
      mockReduced.value = null
      mockStartup.value = true
      const r = render(board())
      expect(r.getByText('7,485', HIDDEN)).toBeTruthy()
      r.unmount()
    })

    it('lets the live setting win once it answers', () => {
      mockStartup.value = true
      mockReduced.value = false
      const r = render(board())
      expect(r.queryByTestId('board-static', HIDDEN)).toBeNull()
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

// #256: the card the board shows when a new deck arrives, before its effects catch up
describe('useActiveCard', () => {
  it('resolves a used board to the same kind of card in a new deck', () => {
    const { result, rerender } = renderHook((props: { deck: Deck }) => useActiveCard(props.deck), {
      initialProps: { deck: EARLY },
    })
    act(() => {
      result.current.engagedRef.current = true
      result.current.select(1)
    })
    expect(result.current.card.accessibilityLabel).toBe(SETS)
    rerender({ deck: LATE })
    expect(result.current.card.accessibilityLabel).toBe(SETS)
  })

  it('resolves an unused board to the new first card', () => {
    const { result, rerender } = renderHook((props: { deck: Deck }) => useActiveCard(props.deck), {
      initialProps: { deck: EARLY },
    })
    rerender({ deck: LATE })
    expect(result.current.card.accessibilityLabel).toBe(PR)
  })
})
