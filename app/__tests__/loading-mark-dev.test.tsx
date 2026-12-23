import React from 'react'
import { act, render } from '@testing-library/react-native'
import { LOADING_MARK_DELAY_MS } from '../../lib/loadingMark'
import LoadingMarkDevRoute from '../dev/loading-mark'

// The development-only comparison route: its query params, single or repeated.

let mockParams: Record<string, string | string[]> = {}
jest.mock('expo-router', () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}))
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => 'chalkboard' }))

const mockShown = jest.fn()
jest.mock('../../components/screens/onboarding', () => ({ SavePlanSheet: () => null }))
jest.mock('../../components/loading', () => ({
  LoadingScreen: (props: Record<string, unknown>) => {
    mockShown(props)
    return null
  },
}))
jest.mock('../../components/system', () => ({
  Body: () => null,
  SystemThemeProvider: () => null,
  useSystemRoles: () => ({}),
}))

beforeEach(() => {
  jest.useFakeTimers()
  mockShown.mockClear()
})
afterEach(() => jest.useRealTimers())

describe('dev loading-mark params', () => {
  it.each([
    ['comma lists', { sport: 'soccer,football', scheme: 'whiteboard,chalkboard' }],
    ['repeated params', { sport: ['soccer', 'football'], scheme: ['whiteboard', 'chalkboard'] }],
  ])('steps through %s one item per round', (_name, lists) => {
    mockParams = { ...lists, variant: 'hop', wait: '3000' }
    render(<LoadingMarkDevRoute />)
    expect(mockShown).toHaveBeenLastCalledWith(
      expect.objectContaining({ markSport: 'soccer', scheme: 'whiteboard', variant: 'hop' })
    )
    act(() => jest.advanceTimersByTime(3000))
    act(() => jest.advanceTimersByTime(1500))
    expect(mockShown).toHaveBeenLastCalledWith(
      expect.objectContaining({ markSport: 'football', scheme: 'chalkboard', variant: 'hop' })
    )
  })

  it('takes the first of a repeated variant and wait', () => {
    mockParams = { variant: ['lap', 'hop'], wait: ['3000', '9'] }
    render(<LoadingMarkDevRoute />)
    expect(mockShown).toHaveBeenLastCalledWith(
      expect.objectContaining({ variant: 'lap', markSport: null, delayMs: LOADING_MARK_DELAY_MS })
    )
  })
})
