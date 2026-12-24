import { act, renderHook } from '@testing-library/react-native'

let mockAuth: { sessionId: string | null; getToken: jest.Mock; isSignedIn: boolean }
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => mockAuth }))

import { useSessionAuth } from '../../hooks/useSessionAuth'
import { TOKEN_RETRY_FIRST_MS } from '../../lib/sessionToken'

beforeEach(() => {
  jest.useFakeTimers()
  mockAuth = { sessionId: 'sess_1', getToken: jest.fn(async () => null), isSignedIn: true }
})
afterEach(() => {
  jest.useRealTimers()
})

/** Asks for a token with the network away: Clerk gives null on a phone. */
async function askOffline() {
  const hook = renderHook(() => useSessionAuth())
  const settled = jest.fn()
  void hook.result.current.getToken({ template: 'convex' }).then(settled)
  await act(async () => {})
  expect(settled).not.toHaveBeenCalled()
  const nextTry = () => act(async () => jest.advanceTimersByTime(TOKEN_RETRY_FIRST_MS))
  return { ...hook, settled, nextTry }
}

describe('useSessionAuth', () => {
  it('gives Convex the token once the network is back, with the options it asked for', async () => {
    const { rerender, settled, nextTry } = await askOffline()
    const getToken = jest.fn(async () => 'token')
    mockAuth = { ...mockAuth, getToken }
    rerender({})
    await nextTry()
    expect(settled).toHaveBeenCalledWith('token')
    expect(getToken).toHaveBeenCalledWith({ template: 'convex' })
  })

  it.each([null, 'sess_2'])(
    'never hands over a token of another session (%s)',
    async (sessionId) => {
      const { rerender, settled, nextTry } = await askOffline()
      const getToken = jest.fn(async () => 'theirs')
      mockAuth = { ...mockAuth, sessionId, getToken }
      rerender({})
      await nextTry()
      expect(settled).toHaveBeenCalledWith(null)
      expect(getToken).not.toHaveBeenCalled()
    }
  )

  it('keeps getToken the same between renders, or Convex would sign in again', () => {
    const { result, rerender } = renderHook(() => useSessionAuth())
    const { getToken } = result.current
    mockAuth = { ...mockAuth, getToken: jest.fn() }
    rerender({})
    expect(result.current.getToken).toBe(getToken)
  })
})
