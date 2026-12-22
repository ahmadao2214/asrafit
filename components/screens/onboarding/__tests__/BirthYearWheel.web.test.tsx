import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { BirthMonthWheel, BirthYearWheel, wheelRowHeight } from '../BirthMonthWheel'

jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

// React Native Web's own Pressable and ScrollView, driven by DOM events: a key
// going down and coming up, a click, a wheel. The native renderer has none of it.

const YEARS = Array.from({ length: 121 }, (_, i) => String(2027 - i))
const ROW = wheelRowHeight(1)

let host: HTMLElement
let root: Root
const onChange = jest.fn()
const onUnsettledChange = jest.fn()

function Held({ wheel: Wheel, first }: { wheel: typeof BirthYearWheel; first: string }) {
  const [value, setValue] = React.useState(first)
  return (
    <Wheel
      sport="basketball"
      scheme="chalkboard"
      years={YEARS}
      value={value}
      onChange={(next) => {
        onChange(next)
        setValue(next)
      }}
      onUnsettledChange={onUnsettledChange}
    />
  )
}
const show = (first = '', wheel: typeof BirthYearWheel = BirthYearWheel) =>
  act(() =>
    root.render(
      <TamaguiProvider config={config}>
        <Held wheel={wheel} first={first} />
      </TamaguiProvider>
    )
  )

const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
const picked = () =>
  [...host.querySelectorAll('[role="radio"][aria-checked="true"]')].map((node) => node.textContent)
const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms))

/** React Native Web's last scroll event, then the wheel's own idle wait. */
const settle = () => wait(400)

const send = (type: 'keydown' | 'keyup', key: string) =>
  act(
    () =>
      void document.activeElement!.dispatchEvent(
        new KeyboardEvent(type, { key, bubbles: true, cancelable: true })
      )
  )
/** Down, then up, on whatever has focus by then, as a keyboard does. */
const press = (key: string) => {
  send('keydown', key)
  send('keyup', key)
}
const scrollTo = (year: string) =>
  act(() => {
    const scroll = at('birth-year-input-scroll')
    // The blank row sits just above 2005.
    const row = YEARS.indexOf(year) + (Number(year) <= 2005 ? 1 : 0)
    scroll.scrollTop = row * ROW
    scroll.dispatchEvent(new Event('scroll'))
  })
const turnWheel = () =>
  act(
    () =>
      void at('birth-year-input-scroll').dispatchEvent(
        new WheelEvent('wheel', { deltaY: 10, bubbles: true })
      )
  )

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  jest.useRealTimers()
})

describe('the birth wheels in a browser', () => {
  it.each(['Enter', ' '])('picks nothing when %p goes down and up on half a year', (key) => {
    show()
    act(() => at('birth-year-2005').focus())
    for (const digit of '201') press(digit)
    press(key)
    expect(onChange).not.toHaveBeenCalled()
    expect(at('birth-year-input-entry').textContent).toBe('201–')
    expect(onUnsettledChange).toHaveBeenLastCalledWith(true)
    press('5')
    expect(onChange.mock.calls).toEqual([['2015']])
    expect(picked()).toEqual(['2015'])
  })

  it.each(['Enter', ' '])('picks no month when %p goes down and up on one letter', (key) => {
    show('', BirthMonthWheel)
    act(() => at('birth-month-1').focus())
    press('j')
    press(key)
    expect(onChange).not.toHaveBeenCalled()
    press('u')
    press('l')
    expect(onChange.mock.calls).toEqual([['7']])
  })

  it('picks nothing when the entry is dropped before Enter comes up', () => {
    show()
    act(() => at('birth-year-2005').focus())
    press('2')
    send('keydown', 'Enter')
    press('Escape')
    send('keyup', 'Enter')
    expect(onChange).not.toHaveBeenCalled()
  })

  it.each(['Enter', ' '])('picks the row in focus once with %p', (key) => {
    show()
    act(() => at('birth-year-2005').focus())
    press(key)
    expect(onChange.mock.calls).toEqual([['2005']])
  })

  it('takes a click over half a year', () => {
    show()
    act(() => at('birth-year-2005').focus())
    for (const digit of '20') press(digit)
    act(() => at('birth-year-1999').click())
    expect(onChange.mock.calls).toEqual([['1999']])
    expect(at('birth-year-input-entry')).toBeNull()
    expect(onUnsettledChange).toHaveBeenLastCalledWith(false)
  })

  it('takes a turn by hand once, and not the scroll after it that nobody made', () => {
    show('1999')
    turnWheel()
    scrollTo('2015')
    settle()
    expect(onChange.mock.calls).toEqual([['2015']])
    // A page coming back, or a new layout: long after, or right after.
    for (const gap of [0, 5000]) {
      wait(gap)
      scrollTo('2005')
      settle()
      expect(onChange.mock.calls).toEqual([['2015']])
      expect(picked()).toEqual(['2015'])
      expect(at('birth-year-input-scroll').scrollTop).toBe(YEARS.indexOf('2015') * ROW)
    }
    // The next turn by hand still counts.
    turnWheel()
    scrollTo('2003')
    settle()
    expect(onChange.mock.calls).toEqual([['2015'], ['2003']])
  })

  it('does not hold a turn that moved nothing against a later scroll', () => {
    show('2015')
    // At the end of the wheel, say.
    turnWheel()
    wait(1000)
    scrollTo('2005')
    settle()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('reads a long turn to its end', () => {
    show('2015')
    turnWheel()
    for (const year of ['2012', '2009', '2007', '2004', '2001']) {
      scrollTo(year)
      wait(100)
    }
    settle()
    expect(onChange.mock.calls).toEqual([['2001']])
  })
})
