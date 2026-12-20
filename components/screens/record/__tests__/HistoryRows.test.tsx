import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { HistoryScreen, SAMPLE_HISTORY_EDGE_WEEKS } from '../HistoryScreen'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const renderIt = (ui: React.ReactElement) => render(ui, { wrapper: AllTheProviders })

describe('History rows', () => {
  it('are buttons with a chevron when the screen can open them, and pass the tapped session', () => {
    const onOpenSession = jest.fn()
    const { getByTestId, getByRole } = renderIt(
      <HistoryScreen
        sport="basketball"
        scheme="chalkboard"
        weeks={SAMPLE_HISTORY_EDGE_WEEKS}
        onOpenSession={onOpenSession}
      />
    )
    const unfinished = getByRole('button', {
      name: 'Power & Conditioning, Mon, Nov 23. Not finished. Open workout.',
    })
    fireEvent.press(unfinished)
    expect(onOpenSession).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'e1', status: 'not-finished' })
    )

    fireEvent.press(getByTestId('history-session-e0'))
    expect(onOpenSession).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'e0' }))
    expect(getByTestId('history-session-e0-trail', { includeHiddenElements: true })).toBeTruthy()
  })

  it('stay plain text with no chevron when nothing opens them', () => {
    const { queryAllByRole, queryByTestId, getByTestId } = renderIt(
      <HistoryScreen sport="basketball" scheme="chalkboard" weeks={SAMPLE_HISTORY_EDGE_WEEKS} />
    )
    expect(queryAllByRole('button', { name: /Open (review|workout)/ })).toEqual([])
    expect(queryByTestId('history-session-e0-trail', { includeHiddenElements: true })).toBeNull()
    // The row keeps its test id either way
    expect(getByTestId('history-session-e0')).toBeTruthy()
  })
})
