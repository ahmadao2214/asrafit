import React from 'react'
import { Text } from 'react-native'
import { act, render, renderHook } from '@testing-library/react-native'
import { rememberAthleteSport, rememberedAthleteSport } from '../../lib/loadingMark'

// The loading mark remembers the athlete's sport (#238). It must be forgotten
// when the session ends, even though the athlete's screens (whose hooks also
// forget it) unmount in the same commit.

let mockAuth = { isAuthenticated: true, isLoading: false, user: { intakeCompletedAt: 1 } }
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => mockAuth }))

const mockReplace = jest.fn()
jest.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => ({ replace: mockReplace }),
}))

jest.mock('../launch/LoadingGround', () => ({ LoadingGround: () => null }))

const mockSignOut = jest.fn(async () => {})
jest.mock('@clerk/clerk-expo', () => ({ useClerk: () => ({ signOut: mockSignOut }) }))

import { AthleteOnlyRoute } from '../AuthGuard'
import { useSignOut } from '../SignOutButton'

afterEach(() => {
  rememberAthleteSport(null)
  mockAuth = { isAuthenticated: true, isLoading: false, user: { intakeCompletedAt: 1 } }
})

describe('remembered loading sport on sign-out', () => {
  it('is forgotten when the athlete route sees the session end', () => {
    rememberAthleteSport('soccer')
    const tree = () => (
      <AthleteOnlyRoute>
        <Text>Today</Text>
      </AthleteOnlyRoute>
    )
    const { rerender, queryByText } = render(tree())
    expect(queryByText('Today')).toBeTruthy()
    expect(rememberedAthleteSport()).toBe('soccer')

    mockAuth = { isAuthenticated: false, isLoading: false, user: null as never }
    rerender(tree())
    expect(queryByText('Today')).toBeNull()
    expect(rememberedAthleteSport()).toBeNull()
  })

  it('is kept while the session is still loading', () => {
    rememberAthleteSport('soccer')
    mockAuth = { isAuthenticated: false, isLoading: true, user: null as never }
    render(
      <AthleteOnlyRoute>
        <Text>Today</Text>
      </AthleteOnlyRoute>
    )
    expect(rememberedAthleteSport()).toBe('soccer')
  })

  it('is forgotten by sign-out before the First Run opens', async () => {
    rememberAthleteSport('soccer')
    let atReplace: string | null | undefined
    mockReplace.mockImplementation(() => {
      atReplace = rememberedAthleteSport()
    })
    const { result } = renderHook(() => useSignOut())
    await act(async () => {
      await result.current()
    })
    expect(mockSignOut).toHaveBeenCalledTimes(1)
    expect(mockReplace).toHaveBeenCalledWith('/(first-run)')
    expect(atReplace).toBeNull()
  })
})
