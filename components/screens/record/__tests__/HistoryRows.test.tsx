import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { HistoryScreen } from '../HistoryScreen'
import { HISTORY_SESSIONS, historyData } from './fixtures/history'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const renderIt = (props: Parameters<typeof historyData>[0] = {}) =>
  render(<HistoryScreen sport="basketball" scheme="chalkboard" {...historyData(props)} />, {
    wrapper: AllTheProviders,
  })

describe('History rows', () => {
  it('are buttons that say where they go, and pass the tapped session', () => {
    const onOpenSession = jest.fn()
    const { getByRole, getByTestId } = renderIt({ onOpenSession })
    fireEvent.press(
      getByRole('button', {
        name: 'Power & Conditioning, Mon, Nov 23. Not finished. Open workout.',
      })
    )
    expect(onOpenSession).toHaveBeenLastCalledWith(HISTORY_SESSIONS[1])
    fireEvent.press(
      getByRole('button', { name: 'Lower Body Foundation, Wed, Nov 25. Done. Open review.' })
    )
    expect(onOpenSession).toHaveBeenLastCalledWith(HISTORY_SESSIONS[0])
    // The chevron is decoration, hidden from VoiceOver
    expect(getByTestId('history-session-done-trail', { includeHiddenElements: true })).toBeTruthy()
  })

  it('say Not finished in words, and leave Done to the drawn cross', () => {
    const { getByTestId, queryByText } = renderIt()
    expect(getByTestId('history-session-quit-meta')).toHaveTextContent(
      'Not finished · Mon, Nov 23 · Build'
    )
    expect(getByTestId('history-session-done-meta')).toHaveTextContent(
      'Wed, Nov 25 · 45 min · Build'
    )
    expect(queryByText('Done')).toBeNull()
  })

  it("drop the date under one day's own title", () => {
    const { getByTestId } = renderIt({
      list: {
        title: 'Wednesday, November 25',
        sessions: [HISTORY_SESSIONS[0]],
        empty: '',
        dated: false,
      },
    })
    expect(getByTestId('history-list-title')).toHaveTextContent('Wednesday, November 25')
    expect(getByTestId('history-session-done-meta')).toHaveTextContent('45 min · Build')
  })

  it('says what an empty list means, and that a month did not load', () => {
    const empty = renderIt({
      list: {
        title: 'This week',
        sessions: [],
        empty: 'Your next workout goes here.',
        dated: true,
      },
    })
    expect(empty.getByText('Your next workout goes here.')).toBeTruthy()
    empty.unmount()
    const missing = renderIt({
      list: { title: 'October', sessions: undefined, empty: 'None', dated: true },
    })
    expect(missing.getByText("These workouts didn't load.")).toBeTruthy()
    expect(missing.queryByText('None')).toBeNull()
  })
})
