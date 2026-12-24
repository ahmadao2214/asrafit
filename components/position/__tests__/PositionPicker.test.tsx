import React from 'react'
import { StyleSheet } from 'react-native'
import { fireEvent, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { FILL_DONE } from '../../../lib/markerFill'
import { positionField } from '../../../lib/positionFields'
import { positionMoves } from '../../../lib/positionMoves'
import { POSITION_SPORTS, positionQuestion } from '../../../lib/positions'
import { SystemThemeProvider, TextScalePreview } from '../../system'
import { PositionPicker, type PositionPickerProps } from '../PositionPicker'

const mockTiming = jest.fn()
const mockReduced = { current: true }
/** Where a fill is caught, in ms: the mock has no frames. */
let mockFilled: number | null = null
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../../jest/reanimatedMock'),
  withTiming: (to: number, how: { duration: number }) => {
    mockTiming(how.duration)
    return to > 1 ? (mockFilled ?? to) : to
  },
  interpolateColor: (at: number, _: number[], [from, to]: string[]) => (at < 1 ? from : to),
}))
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.current,
}))

const onChange = jest.fn()
// The test phone's own text size is double, so each test says its size
const show = (props: Partial<PositionPickerProps> = {}, fontScale = 1) =>
  render(
    <TamaguiProvider config={config}>
      <SystemThemeProvider sport="soccer" scheme="chalkboard">
        <TextScalePreview scale={fontScale}>
          <PositionPicker
            sport="soccer"
            value={undefined}
            onChange={onChange}
            width={358}
            height={600}
            {...props}
          />
        </TextScalePreview>
      </SystemThemeProvider>
    </TamaguiProvider>
  )
const HIDDEN = { includeHiddenElements: true }
const spoken = () => screen.getAllByRole('radio').map((radio) => radio.props.accessibilityLabel)
/** The field with Striker picked, laid out, and answering as the screens do. */
function showAnswering() {
  mockReduced.current = false
  function Answering() {
    const [value, setValue] = React.useState<string | null | undefined>('striker')
    return (
      <PositionPicker sport="soccer" value={value} onChange={setValue} width={358} height={600} />
    )
  }
  render(
    <TamaguiProvider config={config}>
      <SystemThemeProvider sport="soccer" scheme="chalkboard">
        <TextScalePreview scale={1}>
          <Answering />
        </TextScalePreview>
      </SystemThemeProvider>
    </TamaguiProvider>
  )
  layOut(90)
}
const layOut = (width: number) => {
  for (const name of ['Striker', 'Goalkeeper']) {
    fireEvent(screen.getByText(name, HIDDEN), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 30 } },
    })
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  mockReduced.current = true
  mockFilled = null
})

describe('PositionPicker', () => {
  it.each(POSITION_SPORTS)('%s: every choice is a radio that answers with its own id', (sport) => {
    show({ sport })
    const { choices, unsure } = positionQuestion(sport)!
    expect(spoken().map((label) => label.split('.')[0])).toEqual([
      ...choices.map(({ name }) => name),
      unsure,
    ])
    for (const { id } of choices) fireEvent.press(screen.getByTestId(`position-picker-${id}`))
    fireEvent.press(screen.getByTestId('position-picker-unsure'))
    expect(onChange.mock.calls.flat()).toEqual([...choices.map(({ id }) => id), null])
  })

  it('reads out what a position covers, and shows it only once picked', () => {
    const { rerender } = show()
    expect(spoken()[0]).toBe('Striker. Center forward, winger')
    expect(screen.queryByText('Center forward, winger', HIDDEN)).toBeNull()
    rerender(<></>)
    show({ value: 'striker' })
    expect(screen.getByText('Center forward, winger', HIDDEN)).toBeTruthy()
    expect(screen.queryByText('Center back, fullback, sweeper', HIDDEN)).toBeNull()
  })

  it('takes a tap anywhere on the field for the part it landed in', () => {
    show()
    const field = positionField('soccer', false)!
    const [x, y, w, h] = field.crop
    const k = Math.min(358 / w, (600 - 48) / h)
    const tap = (bx: number, by: number) => {
      const [target] = screen
        .getByTestId('position-picker-field')
        .findAll((node) => node.props.focusable === false && node.props.onPress)
      fireEvent.press(target, {
        nativeEvent: { locationX: (bx - x) * k, locationY: (by - y) * k },
      })
    }
    // Inside the goal area, and beside it
    tap(170, 540)
    tap(40, 540)
    expect(onChange.mock.calls.flat()).toEqual(['goalkeeper', 'defender'])
  })

  it('leaves the picked one alone when it is tapped again', () => {
    show({ value: 'striker' })
    fireEvent.press(screen.getByTestId('position-picker-striker'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it.each([
    ['a touch', { locationX: 20, locationY: 10 }, true],
    ['a key', undefined, false],
  ] as const)('after %s on another name, sends the ball there: %s', (_, nativeEvent, moves) => {
    showAnswering()
    mockTiming.mockClear()
    fireEvent.press(screen.getByTestId('position-picker-goalkeeper'), { nativeEvent })
    expect(screen.getByTestId('position-picker-goalkeeper').props.accessibilityState).toEqual({
      checked: true,
    })
    const { ms } = positionMoves('soccer').goalkeeper
    expect(mockTiming.mock.calls.flat().includes(ms)).toBe(moves)
  })

  it('turns a tapped name dark as the marker reaches it, not before', () => {
    const colorAt = (ms: number, cutShort = false) => {
      mockFilled = ms
      showAnswering()
      fireEvent.press(screen.getByTestId('position-picker-goalkeeper'), {
        nativeEvent: { locationX: 20, locationY: 10 },
      })
      // The mock works styles out as it renders, so the fill needs one more.
      layOut(91)
      if (cutShort) {
        mockReduced.current = true
        layOut(92)
        layOut(93)
      }
      const { color } = StyleSheet.flatten(screen.getByText('Goalkeeper', HIDDEN).props.style)
      screen.unmount()
      return color
    }
    const [start, done] = [colorAt(1), colorAt(FILL_DONE)]
    expect(start).toBeTruthy()
    expect(start).not.toBe(done)
    // Reduce Motion, turned on as it fills, doesn't wait for the marker.
    expect(colorAt(1, true)).toBe(done)
  })

  it('gives way to words at a large text size, with nothing cut', () => {
    show({ value: 'striker' }, 2)
    expect(screen.queryByTestId('position-picker-field')).toBeNull()
    expect(screen.getByText('GOALKEEPER')).toBeTruthy()
    expect(spoken()).toHaveLength(5)
  })
  it('stops growing at the running-text cap', () => {
    show({ sport: 'swimming', value: 'sprint' }, 3.5)
    const size = (scale: number) => {
      screen.unmount()
      show({ sport: 'swimming', value: 'sprint' }, scale)
      return StyleSheet.flatten(screen.getByText('50m, 100m', HIDDEN).props.style).fontSize
    }
    expect(size(3.5)).toBe(size(1.5))
  })
})
