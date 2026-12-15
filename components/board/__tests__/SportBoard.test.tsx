import React from 'react'
import { AccessibilityInfo, Platform, Text } from 'react-native'
import { render, waitFor } from '@testing-library/react-native'
import { Circle, Path, Rect, Svg, Text as SvgText } from 'react-native-svg'
import { DAY_CROSS_OUT_MS, SportBoard } from '../SportBoard'
import { MOTION } from '../../../lib/motion'
import { boardGeometry, type BoardVariant } from '../../../lib/sportBoards'
import { SPORT_BALLS } from '../../../lib/sportMarks'
import { sportTheme } from '../../../lib/sportTokens'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))

const mockReduced = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced.value }))

const ALL: BoardVariant[] = [
  'stage1',
  'stage2',
  'stage3',
  'stage4',
  'reveal',
  'program',
  'paywallStill',
  'finishStrip',
  'nextLeg',
]

type Rendered = ReturnType<typeof render>

/** Props of every SVG shape the board drew (the svg components, before native processing). */
function shapes(r: Rendered): Record<string, unknown>[] {
  return [Path, Circle, Rect].flatMap((t) =>
    r.UNSAFE_queryAllByType(t as React.ComponentType).map((n) => n.props as Record<string, unknown>)
  )
}
const words = (r: Rendered) =>
  r
    .UNSAFE_getAllByType(SvgText as React.ComponentType)
    .map((n) => String((n.props as { children: unknown }).children))

describe('SportBoard', () => {
  beforeEach(() => {
    mockReduced.value = false
  })

  it('renders every pilot sport in every variant', () => {
    for (const sport of ['basketball', 'soccer', 'track-sprints-jumps', 'baseball', 'swimming']) {
      for (const variant of ALL) {
        const { getByTestId, unmount } = render(
          <SportBoard sport={sport} scheme="chalkboard" variant={variant} testID="board" />
        )
        expect(getByTestId('board')).toBeTruthy()
        unmount()
      }
    }
  })

  it('reads as one plain sentence and hides the drawing from screen readers', () => {
    const r = render(
      <SportBoard sport="basketball" scheme="chalkboard" variant="reveal" testID="board" />
    )
    const board = r.getByLabelText(
      'Basketball training play showing Build, Train, and Sharpen leading to your first game.'
    )
    expect(board.props.accessible).toBe(true)
    expect(board.props.accessibilityRole).toBe('image')
    const hidden = r.UNSAFE_getByProps({ importantForAccessibility: 'no-hide-descendants' })
    expect(hidden.findAllByType(Svg as React.ComponentType)).toHaveLength(1)
    expect(hidden?.props.accessible).toBe(false)
    expect(hidden?.props.accessibilityElementsHidden).toBe(true)
    expect(hidden?.props.pointerEvents).toBe('none')
  })

  it('takes an accessibility label override', () => {
    const { getByLabelText } = render(
      <SportBoard
        sport="soccer"
        scheme="whiteboard"
        variant="program"
        accessibilityLabel="Your play."
      />
    )
    expect(getByLabelText('Your play.')).toBeTruthy()
  })

  it.each(['swimming', 'basketball', 'soccer', 'golf'] as const)(
    'paints %s only with sportTheme roles, the ball included',
    (sport) => {
      for (const scheme of ['chalkboard', 'whiteboard'] as const) {
        const theme = sportTheme(sport, scheme)
        const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
        const allowed = new Set(
          [words, theme.marker.hex, theme.boardSurface.hex, 'none'].map((c) => c.toLowerCase())
        )
        const colours = shapes(
          render(<SportBoard sport={sport} scheme={scheme} variant="reveal" />)
        )
          .flatMap((p) => [p.fill, p.stroke])
          .filter((c): c is string => typeof c === 'string')
          .map((c) => c.toLowerCase())
        expect(colours.length).toBeGreaterThan(20)
        expect([...new Set(colours)].filter((c) => !allowed.has(c))).toEqual([])
      }
    }
  )

  it('draws the ball from the sport mark, filled in the words colour', () => {
    const theme = sportTheme('soccer', 'chalkboard')
    const drawn = shapes(
      render(<SportBoard sport="soccer" scheme="chalkboard" variant="program" />)
    )
    const body = drawn.find((p) => p.d === SPORT_BALLS.soccer![0].d)
    expect(body).toMatchObject({ fill: theme.chalk.hex, stroke: theme.chalk.hex })
    const patches = drawn.find((p) => p.d === SPORT_BALLS.soccer![1].d)
    expect(patches).toMatchObject({ fill: theme.boardSurface.hex })
  })

  describe('picking training days', () => {
    const reanimated = jest.requireMock('react-native-reanimated') as {
      withTiming: (to: number, config?: { duration?: number }) => number
    }
    const crossOf = (dow: number) =>
      boardGeometry('basketball', 'stage3', { dayMarks: [dow] }).marks.find(
        (m) => m.id === `day-${dow}`
      )!.d
    const board = (dayMarks: number[]) => (
      <SportBoard sport="basketball" scheme="chalkboard" variant="stage3" dayMarks={dayMarks} />
    )
    let timing: jest.SpyInstance

    beforeEach(() => {
      timing = jest.spyOn(reanimated, 'withTiming')
    })
    afterEach(() => {
      timing.mockRestore()
    })

    const durations = () =>
      timing.mock.calls.map(([, config]) => (config as { duration?: number } | undefined)?.duration)

    it('keeps each weekday in the same place on the line whatever else is picked', () => {
      const alone = crossOf(3)
      const withOthers = boardGeometry('basketball', 'stage3', {
        dayMarks: [1, 2, 3, 5, 6],
      }).marks.find((m) => m.id === 'day-3')!.d
      expect(withOthers).toBe(alone)
    })

    it('does not redraw the line when a day is added, and marks only the new X', () => {
      const r = render(board([1, 3]))
      const total = boardGeometry('basketball', 'stage3', { dayMarks: [1, 3] }).totalMs
      expect(durations()).toEqual([total])
      timing.mockClear()

      r.rerender(board([1, 3, 5]))
      // The new X marks itself once. The board's clock only runs on to the
      // new end; it never starts the drawing again.
      const next = boardGeometry('basketball', 'stage3', { dayMarks: [1, 3, 5] }).totalMs
      expect(durations().filter((d) => d === MOTION.instrumentMs)).toHaveLength(1)
      expect(durations().filter((d) => d !== MOTION.instrumentMs)).toEqual(
        next > total ? [next - total] : []
      )
      expect(timing.mock.calls.map(([to]) => to)).not.toContain(0)
      const drawn = shapes(r).map((p) => p.d)
      expect([1, 3, 5].filter((dow) => !drawn.includes(crossOf(dow)))).toEqual([])
    })

    it('fades a dropped day out and leaves the other days alone', async () => {
      const r = render(board([1, 3, 5]))
      timing.mockClear()

      r.rerender(board([1, 5]))
      expect(durations()).toEqual([DAY_CROSS_OUT_MS])
      const leaving = shapes(r).find((p) => p.d === crossOf(3))
      expect(leaving).toMatchObject({ strokeOpacity: expect.any(Number) })
      await waitFor(() => expect(shapes(r).map((p) => p.d)).not.toContain(crossOf(3)))
      expect(
        [1, 5].filter(
          (dow) =>
            !shapes(r)
              .map((p) => p.d)
              .includes(crossOf(dow))
        )
      ).toEqual([])
    })

    it('marks a day again when it is dropped and then picked back', async () => {
      const r = render(board([1, 3]))
      r.rerender(board([1]))
      await waitFor(() => expect(shapes(r).map((p) => p.d)).not.toContain(crossOf(3)))
      timing.mockClear()
      r.rerender(board([1, 3]))
      expect(durations()).toEqual([MOTION.instrumentMs])
    })

    it('redraws the line when the sport changes', () => {
      const r = render(board([1, 3]))
      timing.mockClear()
      r.rerender(
        <SportBoard sport="soccer" scheme="chalkboard" variant="stage3" dayMarks={[1, 3]} />
      )
      expect(durations()).toEqual([boardGeometry('soccer', 'stage3', { dayMarks: [1, 3] }).totalMs])
    })

    it('adds and drops days with no motion under Reduce Motion', () => {
      mockReduced.value = true
      const r = render(board([1, 3]))
      timing.mockClear()
      r.rerender(board([1, 5]))
      expect(durations().filter((d) => d !== MOTION.reducedMotionMs)).toEqual([])
      const drawn = shapes(r).map((p) => p.d)
      expect([drawn.includes(crossOf(5)), drawn.includes(crossOf(3))]).toEqual([true, false])
    })
  })

  it('sizes the board to its frame', () => {
    const style = (variant: BoardVariant) => {
      const { getByTestId } = render(
        <SportBoard sport="soccer" scheme="chalkboard" variant={variant} testID="b" />
      )
      return Object.assign({}, ...[getByTestId('b').props.style].flat(Infinity))
    }
    expect(style('stage2').aspectRatio).toBeCloseTo(370 / 360)
    expect(style('paywallStill').aspectRatio).toBeCloseTo(192 / 187)
    expect(style('finishStrip').aspectRatio).toBeCloseTo(370 / 124)
    expect(style('nextLeg').aspectRatio).toBeCloseTo(370 / 240)
    expect(style('program').aspectRatio).toBeCloseTo(340 / 700)
    expect(style('program').backgroundColor).toBe(
      sportTheme('soccer', 'chalkboard').boardSurface.hex
    )
  })

  it('uses the variant crop as the viewBox', () => {
    const r = render(<SportBoard sport="swimming" scheme="chalkboard" variant="finishStrip" />)
    const g = boardGeometry('swimming', 'finishStrip')
    expect(r.UNSAFE_getByType(Svg as React.ComponentType).props.viewBox).toBe(g.viewBox)
    expect(g.crop.rotate).toBe(90)
  })

  it('shows the board already drawn under Reduce Motion', () => {
    mockReduced.value = true
    const props = shapes(
      render(<SportBoard sport="basketball" scheme="chalkboard" variant="reveal" />)
    )
    // Every drawn stroke sits at its end: no dash offset left, nothing faded out.
    const offsets = props.map((p) => p.strokeDashoffset).filter((v) => typeof v === 'number')
    expect(offsets.length).toBeGreaterThan(0)
    expect(offsets.every((v) => v === 0)).toBe(true)
    expect(props.filter((p) => p.strokeOpacity === 0)).toEqual([])
  })

  it('draws the Done X and word on the finish strip, with no ball', () => {
    const r = render(<SportBoard sport="basketball" scheme="chalkboard" variant="finishStrip" />)
    expect(words(r)).toEqual(['DONE'])
    const fills = shapes(r).map((p) => p.fill)
    expect(fills).not.toContain('#E8762D')
  })

  it('writes the phase words on Program', () => {
    const r = render(<SportBoard sport="track" scheme="whiteboard" variant="program" />)
    expect(words(r).sort()).toEqual(['BUILD', 'FINISH', 'FIRST MEET', 'SHARPEN', 'TRAIN'])
  })

  it('announces a marker move once on nextLeg transitions, including under Reduce Motion', () => {
    const spy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
    try {
      for (const reduced of [false, true]) {
        spy.mockClear()
        mockReduced.value = reduced
        const { rerender, getByTestId, queryByTestId, unmount } = render(
          <SportBoard
            sport="basketball"
            scheme="chalkboard"
            variant="nextLeg"
            nextLeg={1}
            testID="board"
          />
        )
        // Initial mount should not emit a spurious move announcement; native renders no web live region.
        expect(spy).not.toHaveBeenCalled()
        expect(queryByTestId('board-live-region')).toBeNull()
        expect(getByTestId('board').props.accessibilityLabel).toBe(
          'Basketball training play moved to Train, leg 2 of 3.'
        )

        rerender(
          <SportBoard
            sport="basketball"
            scheme="chalkboard"
            variant="nextLeg"
            nextLeg={2}
            testID="board"
          />
        )
        const expected = 'Basketball training play moved to Sharpen, leg 3 of 3.'
        expect(getByTestId('board').props.accessibilityLabel).toBe(expected)
        expect(spy).toHaveBeenCalledTimes(1)
        expect(spy).toHaveBeenCalledWith(expected)
        unmount()
      }
    } finally {
      spy.mockRestore()
    }
  })

  it('stays silent on static boards and sport switches when the marker does not move', () => {
    const spy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
    try {
      const { rerender, unmount } = render(
        <SportBoard
          sport="basketball"
          scheme="chalkboard"
          variant="program"
          nextLeg={1}
          testID="board"
        />
      )
      rerender(
        <SportBoard
          sport="basketball"
          scheme="chalkboard"
          variant="program"
          nextLeg={2}
          testID="board"
        />
      )
      rerender(
        <SportBoard
          sport="soccer"
          scheme="chalkboard"
          variant="program"
          nextLeg={2}
          testID="board"
        />
      )
      expect(spy).not.toHaveBeenCalled()
      unmount()
    } finally {
      spy.mockRestore()
    }
  })

  it('updates a web-only polite live region outside role="img" on Train → Sharpen', () => {
    const originalOS = Platform.OS
    const spy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    try {
      const { rerender, getByTestId, unmount } = render(
        <SportBoard
          sport="basketball"
          scheme="chalkboard"
          variant="nextLeg"
          nextLeg={1}
          testID="board"
        />
      )
      const board = getByTestId('board')
      const liveRegion = getByTestId('board-live-region')
      // Live region must be a sibling outside role="img", not a descendant.
      expect(board.findAllByProps({ testID: 'board-live-region' })).toHaveLength(0)
      expect(liveRegion.props.accessibilityLiveRegion).toBe('polite')
      expect(liveRegion.findByType(Text).props.children).toBe('')

      rerender(
        <SportBoard
          sport="basketball"
          scheme="chalkboard"
          variant="nextLeg"
          nextLeg={2}
          testID="board"
        />
      )
      expect(getByTestId('board-live-region').findByType(Text).props.children).toBe(
        'Basketball training play moved to Sharpen, leg 3 of 3.'
      )
      expect(spy).not.toHaveBeenCalled()
      unmount()
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true })
      spy.mockRestore()
    }
  })

  it('stays silent on Reveal → Finish Strip, clears stale text on silent transitions, and re-announces repeated moves on web', () => {
    const originalOS = Platform.OS
    const spy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    try {
      const { rerender, getByTestId, unmount } = render(
        <SportBoard sport="basketball" scheme="chalkboard" variant="program" testID="board" />
      )
      const textNode = () => getByTestId('board-live-region').findByType(Text)

      // Program → Reveal (move #1)
      rerender(
        <SportBoard sport="basketball" scheme="chalkboard" variant="reveal" testID="board" />
      )
      const firstText = textNode().props.children
      expect(firstText).toBe(
        'Basketball training play showing Build, Train, and Sharpen leading to your first game.'
      )

      // Reveal → Finish Strip (no athlete movement — stays silent and clears stale sentence)
      rerender(
        <SportBoard sport="basketball" scheme="chalkboard" variant="finishStrip" testID="board" />
      )
      expect(textNode().props.children).toBe('')

      // Finish Strip → Reveal (move #2 with repeated label — updates live region again)
      rerender(
        <SportBoard sport="basketball" scheme="chalkboard" variant="reveal" testID="board" />
      )
      expect(textNode().props.children).toBe(firstText)

      // Reveal → Program → Reveal (clears in between, then emits fresh announcement)
      rerender(
        <SportBoard sport="basketball" scheme="chalkboard" variant="program" testID="board" />
      )
      expect(textNode().props.children).toBe('')
      rerender(
        <SportBoard sport="basketball" scheme="chalkboard" variant="reveal" testID="board" />
      )
      expect(textNode().props.children).toBe(firstText)

      // Sport switch clears stale previous-sport sentence
      rerender(<SportBoard sport="soccer" scheme="chalkboard" variant="reveal" testID="board" />)
      expect(textNode().props.children).toBe('')
      expect(spy).not.toHaveBeenCalled()
      unmount()
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true })
      spy.mockRestore()
    }
  })
})
