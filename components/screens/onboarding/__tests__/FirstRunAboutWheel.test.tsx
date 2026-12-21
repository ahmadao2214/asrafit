import React from 'react'
import * as ReactNative from 'react-native'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { YEARS_CHOICES } from '../../../../lib/firstRun'
import {
  BIRTH_MONTHS,
  BirthMonthWheel,
  monthFromValue,
  wheelIndexAt,
  wheelRowHeight,
  wheelRowsAround,
} from '../BirthMonthWheel'
import { FirstRunAboutScreen, YEARS_CHOICE_COPY } from '../FirstRunAboutScreen'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
}))

jest.mock('lottie-react-native', () => {
  const ReactActual = require('react')
  const { View } = require('react-native')
  return {
    __esModule: true,
    default: () => ReactActual.createElement(View, { testID: 'lottie-mark' }),
  }
})

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function isChecked(node: { props: Record<string, unknown> }): unknown {
  const state = node.props.accessibilityState as
    | { checked?: unknown; selected?: unknown }
    | undefined
  return node.props['aria-checked'] ?? state?.checked ?? state?.selected
}

function isDisabled(node: { props: Record<string, unknown> }): unknown {
  const state = node.props.accessibilityState as { disabled?: unknown } | undefined
  return node.props['aria-disabled'] ?? state?.disabled
}

/** A window of this size for every `useWindowDimensions` caller. */
function useWindow(height: number, fontScale = 1) {
  // React Native's index reads this module's default on each access.
  const windowModule = require('react-native/Libraries/Utilities/useWindowDimensions')
  return jest
    .spyOn(windowModule, 'default')
    .mockReturnValue({ width: 390, height, fontScale, scale: 3 })
}

function scrollEvent(y: number) {
  return { nativeEvent: { contentOffset: { x: 0, y } } }
}

afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe('BirthMonthWheel helpers', () => {
  it('sizes rows from the allowed text size, never under 44pt', () => {
    expect(wheelRowHeight(1)).toBe(44)
    expect(wheelRowHeight(0.8)).toBe(44)
    expect(wheelRowHeight(1.5)).toBe(56)
    // Text stops growing at the running cap, so the rows do too.
    expect(wheelRowHeight(3)).toBe(wheelRowHeight(1.5))
  })

  it('shows fewer rows around the slot when compact', () => {
    expect(wheelRowsAround(false)).toBe(2)
    expect(wheelRowsAround(true)).toBe(1)
  })

  it('reads the resting row from the offset, the blank row as 0', () => {
    expect(wheelIndexAt(0, 44)).toBe(0)
    expect(wheelIndexAt(44 * 5 + 10, 44)).toBe(5)
    expect(wheelIndexAt(44 * 5 + 30, 44)).toBe(6)
    expect(wheelIndexAt(-30, 44)).toBe(0)
    expect(wheelIndexAt(44 * 40, 44)).toBe(12)
    expect(wheelIndexAt(100, 0)).toBe(0)
  })

  it('takes a month only from 1 to 12', () => {
    expect(monthFromValue('')).toBe(0)
    expect(monthFromValue('7')).toBe(7)
    expect(monthFromValue('07')).toBe(7)
    expect(monthFromValue('12')).toBe(12)
    expect(monthFromValue('13')).toBe(0)
    expect(monthFromValue('0')).toBe(0)
    expect(monthFromValue('ab')).toBe(0)
  })
})

describe('BirthMonthWheel', () => {
  const props = { sport: 'basketball', scheme: 'whiteboard' as const }

  // Standard text size: 44pt rows.
  beforeEach(() => useWindow(844))

  it('is a labelled group of twelve month radios with none picked', () => {
    const onChange = jest.fn()
    render(<BirthMonthWheel {...props} value="" onChange={onChange} />, {
      wrapper: AllTheProviders,
    })
    const wheel = screen.getByTestId('birth-month-input')
    expect(wheel.props.role).toBe('radiogroup')
    expect(wheel.props.accessibilityLabel).toBe('Birth month')
    BIRTH_MONTHS.forEach((name, i) => {
      const row = screen.getByTestId(`birth-month-${i + 1}`)
      expect(row.props.accessibilityLabel).toBe(name)
      expect(row.props.role).toBe('radio')
      expect(isChecked(row)).toBe(false)
    })
    expect(screen.queryByTestId('birth-month-0')).toBeNull()
    expect(screen.queryByTestId('birth-month-13')).toBeNull()
    // The blank row's hint is for sighted athletes; screen readers get the radios.
    expect(screen.getByText('Scroll or tap a month', { includeHiddenElements: true })).toBeTruthy()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('picks a month on tap', () => {
    const onChange = jest.fn()
    render(<BirthMonthWheel {...props} value="" onChange={onChange} />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(screen.getByTestId('birth-month-5'))
    expect(onChange).toHaveBeenCalledWith('5')
  })

  it('marks the month it holds, and does not report it again on a repeat tap', () => {
    const onChange = jest.fn()
    render(<BirthMonthWheel {...props} value="3" onChange={onChange} />, {
      wrapper: AllTheProviders,
    })
    expect(isChecked(screen.getByTestId('birth-month-3'))).toBe(true)
    expect(isChecked(screen.getByTestId('birth-month-4'))).toBe(false)
    fireEvent.press(screen.getByTestId('birth-month-3'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('picks the month a drag comes to rest on', () => {
    const onChange = jest.fn()
    render(<BirthMonthWheel {...props} value="" onChange={onChange} />, {
      wrapper: AllTheProviders,
    })
    const scroll = screen.getByTestId('birth-month-input-scroll')
    fireEvent(scroll, 'scrollBeginDrag', scrollEvent(0))
    fireEvent(scroll, 'scroll', scrollEvent(44 * 7 - 6))
    fireEvent(scroll, 'momentumScrollEnd', scrollEvent(44 * 7))
    expect(onChange).toHaveBeenCalledWith('7')
  })

  it('settles a release with no fling', () => {
    jest.useFakeTimers()
    const onChange = jest.fn()
    render(<BirthMonthWheel {...props} value="" onChange={onChange} />, {
      wrapper: AllTheProviders,
    })
    const scroll = screen.getByTestId('birth-month-input-scroll')
    fireEvent(scroll, 'scrollBeginDrag', scrollEvent(0))
    fireEvent(scroll, 'scrollEndDrag', scrollEvent(44 * 2))
    expect(onChange).not.toHaveBeenCalled()
    act(() => {
      jest.advanceTimersByTime(200)
    })
    expect(onChange).toHaveBeenCalledWith('2')
  })

  it('clears the month when turned back to the blank row', () => {
    const onChange = jest.fn()
    render(<BirthMonthWheel {...props} value="4" onChange={onChange} />, {
      wrapper: AllTheProviders,
    })
    const scroll = screen.getByTestId('birth-month-input-scroll')
    fireEvent(scroll, 'scrollBeginDrag', scrollEvent(44 * 4))
    fireEvent(scroll, 'momentumScrollEnd', scrollEvent(0))
    expect(onChange).toHaveBeenCalledWith('')
  })

  it('ignores scrolls it made itself', () => {
    const onChange = jest.fn()
    render(<BirthMonthWheel {...props} value="" onChange={onChange} />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(screen.getByTestId('birth-month-9'))
    expect(onChange).toHaveBeenCalledTimes(1)
    // The animated scroll to September ends without a drag: not a second pick.
    fireEvent(
      screen.getByTestId('birth-month-input-scroll'),
      'momentumScrollEnd',
      scrollEvent(44 * 9)
    )
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('grows rows with large text', () => {
    jest.restoreAllMocks()
    useWindow(844, 1.5)
    render(<BirthMonthWheel {...props} value="" onChange={jest.fn()} />, {
      wrapper: AllTheProviders,
    })
    const style = ReactNative.StyleSheet.flatten(
      screen.getByTestId('birth-month-input').props.style
    )
    expect(style.height).toBe(56 * 5)
  })

  it('on web, moves the pick with the arrow keys, Home and End', () => {
    const os = jest.replaceProperty(ReactNative.Platform, 'OS', 'web')
    const onChange = jest.fn()
    render(<BirthMonthWheel {...props} value="" onChange={onChange} />, {
      wrapper: AllTheProviders,
    })
    // One tab stop: January until a month is picked.
    expect(screen.getByTestId('birth-month-1').props.tabIndex).toBe(0)
    expect(screen.getByTestId('birth-month-2').props.tabIndex).toBe(-1)
    const key = (month: number, name: string) => {
      const preventDefault = jest.fn()
      fireEvent(screen.getByTestId(`birth-month-${month}`), 'keyDown', {
        key: name,
        preventDefault,
      })
      return preventDefault
    }
    expect(key(1, 'ArrowDown')).toHaveBeenCalled()
    expect(onChange).toHaveBeenLastCalledWith('2')
    key(6, 'ArrowUp')
    expect(onChange).toHaveBeenLastCalledWith('5')
    key(12, 'ArrowDown')
    expect(onChange).toHaveBeenLastCalledWith('12')
    key(5, 'End')
    expect(onChange).toHaveBeenLastCalledWith('12')
    key(5, 'Home')
    expect(onChange).toHaveBeenLastCalledWith('1')
    key(8, ' ')
    expect(onChange).toHaveBeenLastCalledWith('8')
    expect(key(8, 'Tab')).not.toHaveBeenCalled()
    os.restore()
  })
})

describe('FirstRunAboutScreen with the month wheel', () => {
  const base = {
    sport: 'basketball',
    scheme: 'chalkboard' as const,
    birthMonth: '',
    birthYear: '',
    ageAnswered: false,
    onChangeBirthMonth: jest.fn(),
    onChangeBirthYear: jest.fn(),
    onContactSupport: jest.fn(),
    onSelectYears: jest.fn(),
    onContinue: jest.fn(),
  }

  beforeEach(() => jest.clearAllMocks())

  it('cannot submit a previous month while the wheel is moving', () => {
    render(<FirstRunAboutScreen {...base} years="3+" birthMonth="1" birthYear="1990" />, {
      wrapper: AllTheProviders,
    })
    const scroll = screen.getByTestId('birth-month-input-scroll')
    const row = scroll.props.snapToInterval
    fireEvent(scroll, 'scrollBeginDrag', scrollEvent(row))
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(true)
    fireEvent(scroll, 'momentumScrollEnd', scrollEvent(row * 5))
    expect(base.onChangeBirthMonth).toHaveBeenCalledWith('5')
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(false)
  })

  it('asks for the month on a wheel and the year as a number', () => {
    render(<FirstRunAboutScreen {...base} />, { wrapper: AllTheProviders })
    expect(screen.getByTestId('birth-month-input').props.role).toBe('radiogroup')
    expect(screen.getByTestId('birth-month-12')).toBeTruthy()
    const year = screen.getByTestId('birth-year-input')
    expect(year.props.maxLength).toBe(4)
    expect(year.props.keyboardType).toBe('number-pad')
    expect(year.props.accessibilityLabel).toBe('Birth year')
    // Neutral: nothing hints at a minimum age.
    expect(screen.queryByText(/14|minimum|old enough|at least/i)).toBeNull()
  })

  it('reports wheel picks and typed years, and waits for both before Continue', () => {
    const { rerender } = render(<FirstRunAboutScreen {...base} years="3+" />, {
      wrapper: AllTheProviders,
    })
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(true)
    fireEvent.press(screen.getByTestId('birth-month-5'))
    expect(base.onChangeBirthMonth).toHaveBeenCalledWith('5')
    fireEvent.changeText(screen.getByTestId('birth-year-input'), '2001')
    expect(base.onChangeBirthYear).toHaveBeenCalledWith('2001')

    rerender(<FirstRunAboutScreen {...base} years="3+" birthMonth="5" birthYear="20" />)
    expect(isChecked(screen.getByTestId('birth-month-5'))).toBe(true)
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(true)

    rerender(<FirstRunAboutScreen {...base} years="3+" birthMonth="5" birthYear="2001" />)
    expect(isDisabled(screen.getByTestId('first-run-primary-cta'))).toBe(false)
  })

  it('describes each experience choice and keeps its value', () => {
    render(<FirstRunAboutScreen {...base} years="1-2" />, { wrapper: AllTheProviders })
    expect(screen.getByText('How long have you trained for your sport?')).toBeTruthy()
    expect(YEARS_CHOICES.map((c) => c.value)).toEqual(['new', '1-2', '3+'])
    for (const choice of YEARS_CHOICES) {
      const row = screen.getByTestId(`years-choice-${choice.value}`)
      expect(row).toHaveTextContent(new RegExp(YEARS_CHOICE_COPY[choice.value].label))
      expect(row).toHaveTextContent(new RegExp(YEARS_CHOICE_COPY[choice.value].supporting))
      expect(isChecked(row)).toBe(choice.value === '1-2')
    }
    fireEvent.press(screen.getByTestId('years-choice-new'))
    expect(base.onSelectYears).toHaveBeenCalledWith('new')
  })

  it('keeps the question on screen: the board gives way on a short screen', () => {
    useWindow(667)
    render(<FirstRunAboutScreen {...base} />, { wrapper: AllTheProviders })
    expect(screen.queryByTestId('first-run-board')).toBeNull()
    // A compact wheel: one row either side of the slot.
    const style = ReactNative.StyleSheet.flatten(
      screen.getByTestId('birth-month-input').props.style
    )
    expect(style.height).toBe(44 * 3)
  })

  it('shows the board on a roomy screen until the year field is in use', () => {
    useWindow(844)
    render(<FirstRunAboutScreen {...base} />, { wrapper: AllTheProviders })
    expect(screen.getByTestId('first-run-board')).toBeTruthy()
    fireEvent(screen.getByTestId('birth-year-input'), 'focus')
    expect(screen.queryByTestId('first-run-board')).toBeNull()
  })

  it('when restricted, shows no wheel', () => {
    render(<FirstRunAboutScreen {...base} restrictedUntil={new Date(2027, 0, 15).getTime()} />, {
      wrapper: AllTheProviders,
    })
    expect(screen.queryByTestId('birth-month-input')).toBeNull()
    expect(screen.queryByTestId('birth-month-1')).toBeNull()
  })
})
