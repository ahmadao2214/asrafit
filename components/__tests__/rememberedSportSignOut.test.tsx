import React from 'react'
import { Text } from 'react-native'
import { act, render, renderHook } from '@testing-library/react-native'
import { rememberAthleteSport, rememberedAthleteSport } from '../../lib/loadingMark'
import { SIGN_OUT_FAILED, SIGN_OUT_FAILED_TITLE } from '../../lib/saveMessages'
import { SIGN_OUT_CHECK_MS } from '../../lib/signOut'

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
const mockGetToken = jest.fn(async (): Promise<string | null> => 'token')
jest.mock('@clerk/clerk-expo', () => ({
  useClerk: () => ({ signOut: mockSignOut, session: { getToken: mockGetToken } }),
}))
const mockTell = jest.fn()
jest.mock('../../lib/tellAthlete', () => ({
  tellAthlete: (...args: string[]) => mockTell(...args),
}))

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

describe('signing out without a connection', () => {
  const signOut = async () => {
    mockSignOut.mockClear()
    mockReplace.mockClear()
    mockTell.mockClear()
    const { result } = renderHook(() => useSignOut())
    await act(async () => {
      await result.current()
    })
  }

  // Clerk would clear the phone and not the session: the next launch signs back in
  it('on a phone, stays signed in and says so', async () => {
    mockGetToken.mockResolvedValueOnce(null)
    await signOut()
    expect(mockSignOut).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockTell).toHaveBeenCalledWith(SIGN_OUT_FAILED_TITLE, SIGN_OUT_FAILED)
  })

  it('says so when no answer comes in time, and a late one signs nobody out', async () => {
    jest.useFakeTimers()
    try {
      let answer!: (token: string) => void
      mockGetToken.mockClear()
      mockGetToken.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      mockSignOut.mockClear()
      mockTell.mockClear()
      const { result } = renderHook(() => useSignOut())
      const taps = [result.current(), result.current()]
      await act(async () => {
        jest.advanceTimersByTime(SIGN_OUT_CHECK_MS)
        await Promise.all(taps)
      })
      expect(mockGetToken).toHaveBeenCalledTimes(1)
      expect(mockTell).toHaveBeenCalledTimes(1)
      await act(async () => answer('token'))
      expect(mockSignOut).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('on the web, where Clerk refuses it, says so too', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockGetToken.mockRejectedValueOnce(new Error('network'))
      mockSignOut.mockRejectedValueOnce(new Error('network'))
      await signOut()
      expect(mockReplace).not.toHaveBeenCalled()
      expect(mockTell).toHaveBeenCalledWith(SIGN_OUT_FAILED_TITLE, SIGN_OUT_FAILED)
    } finally {
      error.mockRestore()
    }
  })

  it('still signs out of a session Clerk has already ended', async () => {
    mockGetToken.mockRejectedValueOnce({ status: 401 })
    await signOut()
    expect(mockSignOut).toHaveBeenCalledTimes(1)
    expect(mockTell).not.toHaveBeenCalled()
  })
})
