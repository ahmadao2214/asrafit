import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { workoutsIn } from '../../../../lib/historyProgress'
import { HistoryScreen } from '../HistoryScreen'
import { sessionAccessibilityLabel, sessionMeta } from '../SessionRow'
import { historyData } from './fixtures/history'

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

const [done, quit] = workoutsIn(historyData().week!)

describe('History rows', () => {
  it('are buttons that say where they go, and pass the tapped session', () => {
    const onOpenSession = jest.fn()
    const { getByRole, getByTestId } = renderIt({ onOpenSession })
    fireEvent.press(
      getByRole('button', {
        name: 'Power & Conditioning, Mon, Nov 23. Not finished. Open workout.',
      })
    )
    expect(onOpenSession).toHaveBeenLastCalledWith(quit)
    fireEvent.press(
      getByRole('button', { name: 'Lower Body Foundation, Wed, Nov 25. Done. Open review.' })
    )
    expect(onOpenSession).toHaveBeenLastCalledWith(done)
    // The chevron is decoration, hidden from VoiceOver
    expect(getByTestId('history-session-done-trail', { includeHiddenElements: true })).toBeTruthy()
  })

  it('say their day and length, not their phase, and leave Done to the drawn cross', () => {
    const { getByTestId, queryByText } = renderIt()
    expect(getByTestId('history-session-quit-meta')).toHaveTextContent('Not finished · Mon, Nov 23')
    expect(getByTestId('history-session-done-meta')).toHaveTextContent('Wed, Nov 25 · 45 min')
    expect(queryByText('Done')).toBeNull()
  })

  it('leave out a length that was never saved', () => {
    expect(sessionMeta({ ...done, minutes: null })).toBe('Wed, Nov 25')
  })

  it('leave out the day under a heading that says it', () => {
    const quit = { ...done, minutes: null, status: 'not-finished' as const }
    expect([
      sessionMeta(done, false),
      sessionMeta({ ...done, minutes: null }, false),
      sessionMeta(quit, false),
      sessionAccessibilityLabel(done, false),
      sessionAccessibilityLabel(quit, false),
    ]).toEqual([
      '45 min',
      '',
      'Not finished',
      `${done.name}, 45 min. Done. Open review.`,
      `${done.name}. Not finished. Open workout.`,
    ])
  })
})
