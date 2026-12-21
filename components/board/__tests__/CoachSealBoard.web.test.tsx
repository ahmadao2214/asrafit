import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { CoachSealBoard } from '../CoachSealBoard.web'
import { buildFinishClapDeck } from '../../../lib/workoutScreens'

// The web board drives two HTML canvases. Under Jest there is no DOM, so the
// canvases, their 2D contexts and the board's elements are stand-ins that
// record their listeners and the face's transform; the engine and the frame
// loop are the real ones.

const mockReduced = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced.value }))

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

/** Counts what the board paints, so a test can tell a frame from rest. */
const painted = { fillText: 0, clearRect: 0 }

function fakeContext(canvas: { width: number; height: number }) {
  return new Proxy(
    { canvas },
    {
      get: (target, key) => {
        if (key === 'canvas') return target.canvas
        if (key === 'measureText')
          return (text: string) => ({
            width: text.length * 6,
            actualBoundingBoxAscent: 52,
            actualBoundingBoxDescent: 0,
          })
        if (key === 'createRadialGradient' || key === 'createLinearGradient')
          return () => ({ addColorStop: () => {} })
        if (key === 'fillText') return () => painted.fillText++
        if (key === 'clearRect') return () => painted.clearRect++
        return () => {}
      },
      set: () => true,
    }
  )
}

function fakeCanvas() {
  const canvas = {
    ...fakeElement(),
    width: 0,
    height: 0,
    style: { transform: '' },
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 339, height: 232 }),
    setPointerCapture: () => {},
  }
  const context = fakeContext(canvas)
  return canvas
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
const SETS = 'Lower Body Foundation, 16 sets logged.'
const VOLUME = 'Total volume, 7,485 lb moved.'
const TOP = 'Top set, Trap Bar Deadlift, 185 lb.'

describe('CoachSealBoard (web)', () => {
  const saved = { document: (global as { document?: unknown }).document }
  let surface: ReturnType<typeof fakeCanvas>
  let face: ReturnType<typeof fakeCanvas>
  let touching: boolean[]

  beforeEach(() => {
    jest.useFakeTimers()
    mockReduced.value = false
    surface = fakeCanvas()
    face = fakeCanvas()
    touching = []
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

  const board = (deck = EARLY) => (
    <CoachSealBoard
      sport="basketball"
      scheme="chalkboard"
      deck={deck}
      onTouchingChange={(t) => touching.push(t)}
      testID="board"
    />
  )
  const renderBoard = (deck = EARLY) =>
    render(board(deck), {
      createNodeMock: (element: { type: unknown; props: unknown }) =>
        element.type === 'canvas'
          ? (element.props as Record<string, unknown>)['data-testid'] === 'board-face'
            ? face
            : surface
          : null,
    })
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
  const live = (r: ReturnType<typeof render>) => r.getByTestId('board-live').props.children
  const key = (r: ReturnType<typeof render>, k: string) =>
    fireEvent(r.getByTestId('board'), 'keyDown', { key: k, preventDefault: () => {} })
  const pointer = (clientX: number, extra: Record<string, unknown> = {}) => ({
    pointerId: 3,
    clientX,
    clientY: 100,
    preventDefault: () => {},
    ...extra,
  })

  it('is a button with no visible text, on the board surface, 232 tall', () => {
    const r = renderBoard()
    const strip = r.getByTestId('board')
    expect(strip.props.accessibilityRole).toBe('button')
    expect(strip.props.accessibilityLabel).toBe(VOLUME)
    expect(strip.props.style).toMatchObject({ height: 232 })
    expect(live(r)).toBe('')
    r.unmount()
  })

  it('opens, then rests: no frames once the seal has locked', () => {
    const r = renderBoard()
    layout(r)
    tick(1500)
    expect(face.style.transform).toBe('none')
    const before = { ...painted }
    tick(2000)
    expect(painted).toEqual(before)
    r.unmount()
  })

  it('steps with Enter, Space and the arrows, and says each card', () => {
    const r = renderBoard()
    layout(r)
    tick(1500)
    key(r, 'Enter')
    expect(label(r)).toBe(SETS)
    expect(live(r)).toBe(SETS)
    // The flip turns the face in 3D, then comes to rest flat
    tick(200)
    expect(face.style.transform).toMatch(/perspective\(760px\) translateX\(.*px\) rotateY\(.*rad\)/)
    tick(1000)
    expect(face.style.transform).toBe('none')
    key(r, 'ArrowLeft')
    expect(label(r)).toBe(VOLUME)
    expect(live(r)).toBe(VOLUME)
    key(r, ' ')
    key(r, 'ArrowRight')
    expect(label(r)).toBe(TOP)
    r.unmount()
  })

  it('steps once while Enter or Space is held', () => {
    const r = renderBoard()
    layout(r)
    tick(1500)
    for (const held of ['Enter', ' ']) {
      fireEvent(r.getByTestId('board'), 'keyDown', {
        key: held,
        repeat: true,
        preventDefault: () => {},
      })
    }
    expect(label(r)).toBe(VOLUME)
    r.unmount()
  })

  it('flips once on a tap, and never again for the click that follows it', () => {
    const r = renderBoard()
    layout(r)
    tick(1500)
    act(() => surface.fire('pointerdown', pointer(100)))
    expect(touching).toEqual([true])
    act(() => surface.fire('pointerup', pointer(100)))
    expect(touching).toEqual([true, false])
    // The browser's own lost capture after a lift is not a second gesture
    act(() => surface.fire('lostpointercapture', pointer(100)))
    fireEvent(r.getByTestId('board'), 'click', { detail: 1 })
    tick(1000)
    expect(label(r)).toBe(SETS)
    // A pointer tap says nothing: the athlete saw it
    expect(live(r)).toBe('')
    // A screen reader's click (detail 0) steps with no motion
    fireEvent(r.getByTestId('board'), 'click', { detail: 0 })
    expect(label(r)).toBe(TOP)
    expect(live(r)).toBe(TOP)
    expect(face.style.transform).toBe('none')
    r.unmount()
  })

  it('clears stale live-region text on pointer flips so returning by keyboard announces again', () => {
    const r = renderBoard()
    layout(r)
    tick(1500)
    key(r, 'Enter')
    expect(label(r)).toBe(SETS)
    expect(live(r)).toBe(SETS)
    act(() => surface.fire('pointerdown', pointer(100)))
    act(() => surface.fire('pointerup', pointer(100)))
    tick(1000)
    expect(label(r)).toBe(TOP)
    expect(live(r)).toBe('')
    key(r, 'ArrowLeft')
    expect(label(r)).toBe(SETS)
    expect(live(r)).toBe(SETS)
    r.unmount()
  })

  it('ignores a second finger and a right click', () => {
    const r = renderBoard()
    layout(r)
    tick(1500)
    act(() => surface.fire('pointerdown', pointer(100, { isPrimary: false })))
    act(() => surface.fire('pointerdown', pointer(100, { button: 2 })))
    act(() => surface.fire('pointerup', pointer(100)))
    tick(1000)
    expect(label(r)).toBe(VOLUME)
    expect(touching).toEqual([])
    r.unmount()
  })

  it('springs home when the browser cancels a drag', () => {
    const r = renderBoard()
    layout(r)
    tick(1500)
    act(() => surface.fire('pointerdown', pointer(100)))
    act(() => surface.fire('pointermove', pointer(220)))
    tick(100)
    expect(face.style.transform).toMatch(/rotateY/)
    act(() => surface.fire('pointercancel', pointer(220)))
    tick(1000)
    expect(label(r)).toBe(VOLUME)
    expect(face.style.transform).toBe('none')
    expect(touching).toEqual([true, false])
    r.unmount()
  })

  it('keeps the card and the drag when late cards land mid-drag', () => {
    const r = renderBoard()
    layout(r)
    tick(1500)
    expect(surface.listeners.get('pointerdown')?.length).toBe(1)
    key(r, 'Enter')
    tick(1000)
    expect(label(r)).toBe(SETS)
    act(() => surface.fire('pointerdown', pointer(40)))
    act(() => surface.fire('pointermove', pointer(140)))
    tick(100)
    // The week and a new best land
    r.rerender(board(LATE))
    tick(2000)
    expect(label(r)).toBe(SETS)
    expect(live(r)).toBe('')
    // The seal wasn't rebuilt: the same canvas keeps the same listeners
    expect(surface.listeners.get('pointerdown')?.length).toBe(1)
    act(() => surface.fire('pointerup', pointer(220)))
    tick(1000)
    // The long drag flips to the card after Sets in the new deck
    expect(label(r)).toBe(TOP)
    key(r, 'ArrowRight')
    expect(label(r)).toBe('New estimated 1RM, Back Squat, 240 lb.')
    r.unmount()
  })

  it('opens on the new deck when it lands before the board is used', () => {
    const r = renderBoard()
    layout(r)
    tick(50)
    r.rerender(board(LATE))
    expect(label(r)).toBe('New estimated 1RM, Back Squat, 240 lb.')
    expect(live(r)).toBe('')
    tick(1500)
    expect(label(r)).toBe('New estimated 1RM, Back Squat, 240 lb.')
    r.unmount()
  })

  // #256: a best that lands 515 ms into the opening restarted it from blank
  it('keeps the opening running when a new best lands mid-opening', () => {
    const r = renderBoard()
    layout(r)
    tick(515)
    r.rerender(board(LATE))
    expect(label(r)).toBe('New estimated 1RM, Back Squat, 240 lb.')
    // The opening ends on its own clock (860 ms), not 860 ms after the new deck
    tick(500)
    const before = { ...painted }
    tick(1000)
    expect(painted).toEqual(before)
    expect(label(r)).toBe('New estimated 1RM, Back Squat, 240 lb.')
    r.unmount()
  })

  it('steps before its first layout, and opens settled on that card', () => {
    const r = renderBoard()
    key(r, 'Enter')
    expect(label(r)).toBe(SETS)
    expect(live(r)).toBe(SETS)
    key(r, 'ArrowLeft')
    expect(label(r)).toBe(VOLUME)
    key(r, 'ArrowLeft')
    expect(label(r)).toBe(TOP)
    layout(r)
    tick(1500)
    expect(label(r)).toBe(TOP)
    r.unmount()
  })

  it('never animates under Reduce Motion: steps jump and the board rests', () => {
    mockReduced.value = true
    const r = renderBoard()
    layout(r)
    tick(100)
    const before = { ...painted }
    tick(2000)
    expect(painted).toEqual(before)
    key(r, 'Enter')
    expect(label(r)).toBe(SETS)
    expect(face.style.transform).toBe('none')
    act(() => surface.fire('pointerdown', pointer(100)))
    act(() => surface.fire('pointermove', pointer(300)))
    expect(face.style.transform).toBe('none')
    act(() => surface.fire('pointerup', pointer(300)))
    expect(label(r)).toBe(TOP)
    // A short high-velocity flick still advances under Reduce Motion via event.timeStamp
    const raf = jest.spyOn(globalThis, 'requestAnimationFrame')
    try {
      raf.mockClear()
      act(() => surface.fire('pointerdown', pointer(100, { timeStamp: 1000 })))
      act(() => surface.fire('pointermove', pointer(139, { timeStamp: 1050 })))
      act(() => surface.fire('pointerup', pointer(139, { timeStamp: 1050 })))
      expect(label(r)).toBe(VOLUME)
      expect(raf).not.toHaveBeenCalled()
    } finally {
      raf.mockRestore()
    }
    r.unmount()
  })

  it('stays on a one-card deck, whatever the keys or pointer do', () => {
    const one = buildFinishClapDeck({ ...base, totalWeightMoved: 0, topSet: null })
    expect(one).toHaveLength(1)
    const r = renderBoard(one)
    layout(r)
    tick(1500)
    const only = label(r)
    key(r, 'Enter')
    key(r, 'ArrowLeft')
    act(() => surface.fire('pointerdown', pointer(100)))
    act(() => surface.fire('pointerup', pointer(100)))
    tick(1000)
    expect(label(r)).toBe(only)
    expect(live(r)).toBe('')
    r.unmount()
  })

  it('stops its frames and listeners on unmount', () => {
    const r = renderBoard()
    layout(r)
    tick(100)
    r.unmount()
    const before = { ...painted }
    tick(2000)
    expect(painted).toEqual(before)
    expect(surface.listeners.get('pointerdown')).toEqual([])
  })
})
