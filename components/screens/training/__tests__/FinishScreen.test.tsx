import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as Haptics from 'expo-haptics'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { OfflineLineContext } from '../../../../hooks/useOffline'
import {
  FINISH_FAILED,
  STILL_FINISHING,
  STILL_FINISHING_OFFLINE,
} from '../../../../lib/saveMessages'
import { SCHEMES, sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { systemRoles } from '../../../system'
import { FinishScreen, type FinishScreenProps } from '../FinishScreen'
import * as workout from './fixtures/workout'

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Heavy: 'heavy' },
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
// The pictures play, but nothing draws their hundreds of frames: FinishPicture's own tests do that
jest.mock('../../../finish/FinishCanvas', () => ({ FinishCanvas: () => null }))
// A full cloud, worked out for hundreds of frames a test, takes Jest over a minute
jest.mock('../../../../lib/finish', () => {
  const real = jest.requireActual('../../../../lib/finish')
  const withLittleChalk = (Play: new (...args: unknown[]) => object) =>
    class extends Play {
      constructor(room: unknown, _grains: number, events: unknown) {
        super(room, 60, events)
      }
    }
  return {
    ...real,
    BumpPlay: withLittleChalk(real.BumpPlay),
    DropPlay: withLittleChalk(real.DropPlay),
  }
})

const finish = (props: Partial<FinishScreenProps> = {}, offline = false) => (
  <TamaguiProvider config={config}>
    <OfflineLineContext.Provider value={offline}>
      <FinishScreen data={workout.FINISH} {...props} />
    </OfflineLineContext.Provider>
  </TamaguiProvider>
)
const HIDDEN = { includeHiddenElements: true }
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms))
/** How visible the words are: they fade in as one. The Reanimated mock shows it on the next render. */
const wordsOpacity = (props: Partial<FinishScreenProps> = {}) => {
  screen.rerender(finish(props))
  let node = screen.getByTestId('finish-title', HIDDEN).parent
  while (node && node.props.pointerEvents !== 'none') node = node.parent
  return Object.assign({}, ...[node?.props.style].flat(3)).opacity
}
const layOut = () => {
  fireEvent(screen.getByTestId('finish-picture'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 760 } },
  })
  // Both of the words' boxes: the full-width one says how high, the one inside it how far in
  for (let node = screen.getByTestId('finish-line').parent; node; node = node.parent) {
    if (typeof node.type === 'string' && node.props.onLayout) {
      fireEvent(node, 'layout', {
        nativeEvent: { layout: { x: 16, y: 0, width: 358, height: 150 } },
      })
    }
  }
}

describe('FinishScreen', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it.each(SCHEMES)('shows the workout, one line and Done over the picture on the %s', (scheme) => {
    const onDone = jest.fn()
    render(finish({ scheme, onDone }))
    expect(screen.getByRole('header')).toHaveTextContent('Lower Body Foundation')
    expect(screen.getByTestId('finish-line')).toHaveTextContent('45 min · 16 sets · 185 lb top set')
    expect(screen.getByRole('image', { name: 'Workout complete' })).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByTestId('finish')).toHaveStyle({
      backgroundColor: sportTheme('basketball', scheme).instrumentBackground.hex,
    })
    // Done works from the first moment, before the fists have met
    fireEvent.press(screen.getByTestId('finish-primary'))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('brings the words in when the fists meet, and by itself if they never do', () => {
    const view = render(finish())
    layOut()
    expect(wordsOpacity()).toBe(0)
    wait(2300)
    expect(wordsOpacity()).toBe(1)
    view.unmount()
    // Never laid out, so the picture never starts
    render(finish())
    wait(2300)
    expect(wordsOpacity()).toBe(0)
    wait(400)
    expect(wordsOpacity()).toBe(1)
  })

  it.each(SCHEMES)(
    'turns the words and Done over once the drink is behind them on the %s',
    (scheme) => {
      const other = scheme === 'chalkboard' ? 'whiteboard' : 'chalkboard'
      const ink = (board: Scheme) => systemRoles('basketball', board).words
      const title = () => screen.getByTestId('finish-title', HIDDEN)
      const props = { scheme, data: workout.FINISH_POUR }
      const view = render(finish(props))
      layOut()
      expect(title()).toHaveStyle({ color: ink(scheme) })
      wait(2500)
      expect(title()).toHaveStyle({ color: ink(other) })
      expect(screen.getByTestId('finish-line')).toHaveTextContent(
        'Week 3 complete · Back Squat 155 lb, up from 145'
      )
      view.unmount()
      // Nothing rises behind them in the other pictures
      render(finish({ scheme, data: workout.FINISH_DROP }))
      layOut()
      wait(2500)
      expect(title()).toHaveStyle({ color: ink(scheme) })
    }
  )

  it.each([
    [false, STILL_FINISHING],
    [true, STILL_FINISHING_OFFLINE],
  ])('says so in one line when the save is slow (offline: %s)', (offline, words) => {
    const view = render(finish({ saveState: 'saving' }, offline))
    expect(screen.queryByTestId('finish-note')).toBeNull()
    view.rerender(finish({ saveState: 'saving', slow: true }, offline))
    expect(screen.getByTestId('finish-note')).toHaveTextContent(words)
    expect(screen.getByTestId('finish-line')).toBeTruthy()
    expect(wordsOpacity({ saveState: 'saving', slow: true })).toBe(1)
    view.rerender(finish({ saveState: 'saved', slow: true }, offline))
    expect(screen.queryByTestId('finish-note')).toBeNull()
  })

  it('says a failed save plainly at once, celebrates nothing aloud and offers both ways on', () => {
    const [onDone, onFinishLater] = [jest.fn(), jest.fn()]
    const failed = { saveState: 'failed', onDone, onFinishLater } as const
    const view = render(finish(failed))
    expect(screen.getByTestId('finish-title')).toHaveTextContent('Session not saved')
    expect(screen.getByTestId('finish-note')).toHaveTextContent(FINISH_FAILED)
    expect(wordsOpacity(failed)).toBe(1)
    expect(screen.queryByTestId('finish-line')).toBeNull()
    expect(screen.queryByLabelText('Workout complete')).toBeNull()
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }))
    fireEvent.press(screen.getByRole('button', { name: 'Finish later' }))
    expect([onDone.mock.calls.length, onFinishLater.mock.calls.length]).toEqual([1, 1])
    // The way out it isn't taking does nothing
    view.rerender(finish({ ...failed, leaving: true }))
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('does not bump over a save that failed first, or under the check-in', () => {
    const knocks = Haptics.impactAsync as jest.Mock
    knocks.mockClear()
    const prompt = {
      ...workout.FINISH_CHECK_IN_PROMPT,
      onPrimary: jest.fn(),
      onSecondary: jest.fn(),
    }
    const view = render(finish())
    layOut()
    for (const props of [{ saveState: 'failed' } as const, { prompt }]) {
      view.rerender(finish(props))
      wait(4000)
      expect(knocks).not.toHaveBeenCalled()
    }
    view.rerender(finish())
    wait(2500)
    expect(knocks).toHaveBeenCalledTimes(1)
  })

  it('shows no picture for a workout already finished on another device', () => {
    render(finish({ saveState: 'alreadyCompleted' }))
    expect(screen.getByTestId('finish-title')).toHaveTextContent('Workout already complete')
    expect(screen.queryByTestId('finish-picture')).toBeNull()
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy()
  })

  it('asks for the check-in over a hidden finish', () => {
    const [onPrimary, onSecondary] = [jest.fn(), jest.fn()]
    render(
      finish({
        data: workout.FINISH_PARTIAL,
        prompt: { ...workout.FINISH_CHECK_IN_PROMPT, onPrimary, onSecondary },
      })
    )
    expect(screen.getByText('Your Build phase is over')).toBeTruthy()
    expect(screen.queryByTestId('finish-title')).toBeNull()
    expect(screen.getByTestId('finish-line', HIDDEN)).toHaveTextContent(
      '31 min · 4 sets · 50 lb top set'
    )
    fireEvent.press(screen.getByTestId('finish-prompt-primary'))
    fireEvent.press(screen.getByTestId('finish-prompt-keep-going'))
    expect([onPrimary.mock.calls.length, onSecondary.mock.calls.length]).toEqual([1, 1])
  })
})
