import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { ChalkClapBoard } from '../ChalkClapBoard.web'
import { buildFinishClapDeck } from '../../../lib/workoutScreens'

// The web board drives an HTML canvas. Under Jest there is no DOM, so the
// canvas, its 2D context and the board's own element are stand-ins that
// record their listeners; the engine and the frame loop are the real ones.

jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))

type Listener = (event: Record<string, unknown>) => void

function fakeElement() {
  const listeners = new Map<string, Listener[]>()
  return {
    listeners,
    addEventListener: (type: string, fn: Listener) =>
      listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    removeEventListener: (type: string, fn: Listener) =>
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((f) => f !== fn)
      ),
    fire(type: string, event: Record<string, unknown>) {
      for (const fn of listeners.get(type) ?? []) fn(event)
    },
  }
}

const context = new Proxy(
  {},
  {
    get: (_target, key) => {
      if (key === 'getImageData')
        return (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
        })
      if (key === 'createRadialGradient' || key === 'createLinearGradient')
        return () => ({ addColorStop: () => {} })
      return () => {}
    },
    set: () => true,
  }
)

function fakeCanvas() {
  return {
    ...fakeElement(),
    width: 0,
    height: 0,
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture: () => {},
  }
}

const base = {
  workoutName: 'Lower Body Foundation',
  setsLogged: 16,
  totalWeightMoved: 7485,
  topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
}
const EARLY = buildFinishClapDeck(base)
const LATE = buildFinishClapDeck({
  ...base,
  weekProgress: { completed: 3, total: 3, week: 4, phase: 'GPP' },
  newPR: { load: 240, liftName: 'Back Squat', single: false },
})

describe('ChalkClapBoard (web)', () => {
  const saved = { document: (global as { document?: unknown }).document }
  let canvas: ReturnType<typeof fakeCanvas>

  beforeEach(() => {
    jest.useFakeTimers()
    canvas = fakeCanvas()
    // The board listens for window resizes (the device pixel ratio)
    Object.assign(global, {
      document: { createElement: () => fakeCanvas() },
      addEventListener: () => {},
      removeEventListener: () => {},
    })
  })
  afterEach(() => {
    jest.useRealTimers()
    // The window listeners stay no-ops: an unmount after this still removes its own
    Object.assign(global, saved)
  })

  const renderBoard = (deck = EARLY) =>
    render(<ChalkClapBoard sport="basketball" scheme="chalkboard" deck={deck} testID="board" />, {
      createNodeMock: (element: { type: unknown }) => (element.type === 'canvas' ? canvas : null),
    })
  const tick = (ms: number) =>
    act(() => {
      jest.advanceTimersByTime(ms)
    })
  const label = (r: ReturnType<typeof render>) => r.getByTestId('board').props.accessibilityLabel
  const live = (r: ReturnType<typeof render>) => r.getByTestId('board-live').props.children

  it('keeps the card and says nothing new when late cards land mid-wipe', () => {
    const r = renderBoard()
    act(() => {
      fireEvent(r.getByTestId('board'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 339, height: 232 } },
      })
    })
    tick(2000)
    expect(canvas.listeners.get('pointerdown')?.length).toBe(1)
    // Keyboard: Enter moves to Sets and the live region says so
    fireEvent(r.getByTestId('board'), 'keyDown', { key: 'Enter', preventDefault: () => {} })
    expect(label(r)).toBe('Lower Body Foundation, 16 sets logged.')
    expect(live(r)).toBe('Lower Body Foundation, 16 sets logged.')
    // A wipe in progress
    const pointer = (clientX: number) => ({
      pointerId: 3,
      clientX,
      clientY: 100,
      preventDefault: () => {},
    })
    act(() => canvas.fire('pointerdown', pointer(40)))
    act(() => canvas.fire('pointermove', pointer(140)))
    tick(100)
    // The week and a new best land
    r.rerender(<ChalkClapBoard sport="basketball" scheme="chalkboard" deck={LATE} testID="board" />)
    tick(2000)
    expect(label(r)).toBe('Lower Body Foundation, 16 sets logged.')
    expect(live(r)).not.toMatch(/New estimated|Week 4/)
    // The engine wasn't rebuilt: the same canvas keeps the same listeners
    expect(canvas.listeners.get('pointerdown')?.length).toBe(1)
    act(() => canvas.fire('pointerup', pointer(220)))
    tick(2000)
    expect(label(r)).toBe('Lower Body Foundation, 16 sets logged.')
    // The next card is the one after Sets in the new deck
    fireEvent(r.getByTestId('board'), 'keyDown', { key: ' ', preventDefault: () => {} })
    expect(label(r)).toBe('Top set, Trap Bar Deadlift, 185 lb.')
    expect(live(r)).toBe('Top set, Trap Bar Deadlift, 185 lb.')
    r.unmount()
  })

  it('opens on the new deck when it lands before the board is used', () => {
    const r = renderBoard()
    r.rerender(<ChalkClapBoard sport="basketball" scheme="chalkboard" deck={LATE} testID="board" />)
    expect(label(r)).toBe('New estimated 1RM, Back Squat, 240 lb.')
    expect(live(r)).toBe('')
    r.unmount()
  })
})
