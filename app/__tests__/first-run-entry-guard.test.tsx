import { renderHook } from '@testing-library/react-native'

const mockAuth = {
  isLoading: false,
  isAuthenticated: false,
  user: null as null | { intakeCompletedAt?: number },
}
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => mockAuth }))

// The program state; undefined while loading. Older servers omit hasLinkedIntake.
let mockProgramState: undefined | null | { hasLinkedIntake?: boolean } = {}
const mockAnswer = (_q: unknown, args: unknown) => (args === 'skip' ? undefined : mockProgramState)
const mockUseQuery = jest.fn(mockAnswer)
jest.mock('convex/react', () => ({ useQuery: (q: unknown, a: unknown) => mockUseQuery(q, a) }))

let mockSegments: string[] = ['(first-run)']
jest.mock('expo-router', () => ({ useSegments: () => mockSegments, useRouter: () => ({}) }))
// Another account's draft: `first-run-account-change.test.tsx`.
jest.mock('../../hooks/useFirstRunDraft', () => ({
  useFirstRunDraft: () => ({ anothers: false }),
}))

// eslint-disable-next-line import/first
import { useFirstRunEntryGuard } from '../../hooks/useFirstRunEntryGuard'

const signedOut = () => {
  mockAuth.isLoading = false
  mockAuth.isAuthenticated = false
  mockAuth.user = null
}
const withProgram = () => {
  mockAuth.isLoading = false
  mockAuth.isAuthenticated = true
  mockAuth.user = { intakeCompletedAt: 1 }
}

beforeEach(() => {
  signedOut()
  mockSegments = ['(first-run)']
  mockProgramState = {}
  mockUseQuery.mockImplementation(mockAnswer)
})

describe('useFirstRunEntryGuard', () => {
  it('keeps a signed-out athlete in the First Run', () => {
    const { result } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('stay')
  })

  it('sends an athlete who arrives signed in with a program to the tabs', () => {
    withProgram()
    const { result } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('leave')
  })

  it('keeps an account without a program in the First Run, so it can resume and save', () => {
    mockAuth.isAuthenticated = true
    mockAuth.user = { intakeCompletedAt: undefined }
    const { result } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('stay')
  })

  it('waits for auth, then decides', () => {
    mockAuth.isLoading = true
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('wait')
    withProgram()
    rerender({})
    expect(result.current).toBe('leave')
  })

  it('does not bounce a save that finishes on the reveal', () => {
    mockSegments = ['(first-run)', 'reveal']
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('stay')
    // The account gets its program while the reveal is still up
    withProgram()
    rerender({})
    expect(result.current).toBe('stay')
  })

  it('decides again when history brings a First Run screen back', () => {
    mockSegments = ['(first-run)', 'about']
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('stay')
    // Signed in, then Today (both `/` on web), then browser Back
    withProgram()
    mockSegments = ['(athlete)']
    rerender({})
    expect(result.current).toBe('stay')
    mockSegments = ['(first-run)', 'about']
    rerender({})
    expect(result.current).toBe('leave')
  })

  it('leaves the program unread while it is mounted under the tabs', () => {
    withProgram()
    mockSegments = ['(athlete)']
    // Every time: React renders again after a throw, and one that throws once would then pass
    mockUseQuery.mockImplementation((_q, args) => {
      if (args !== 'skip') throw new Error('Server Error')
      return undefined
    })
    const { result } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('stay')
  })

  it('treats a different First Run screen as a new entry', () => {
    mockSegments = ['(first-run)']
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('stay')
    withProgram()
    mockSegments = ['(first-run)', 'sport']
    rerender({})
    expect(result.current).toBe('leave')
  })

  it('keeps an account whose program lost its intake, so the First Run can rebuild it', () => {
    withProgram()
    mockProgramState = { hasLinkedIntake: false }
    const { result } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('stay')
  })

  it('keeps an account marked done with no program at all', () => {
    withProgram()
    mockProgramState = null
    const { result } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('stay')
  })

  it('sends an athlete with a linked program to the tabs', () => {
    withProgram()
    mockProgramState = { hasLinkedIntake: true }
    const { result } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('leave')
  })

  it('waits for the program state before deciding', () => {
    withProgram()
    mockProgramState = undefined
    const { result, rerender } = renderHook(() => useFirstRunEntryGuard())
    expect(result.current).toBe('wait')
    mockProgramState = { hasLinkedIntake: true }
    rerender({})
    expect(result.current).toBe('leave')
  })

  it('does not ask for the program state without a finished intake', () => {
    renderHook(() => useFirstRunEntryGuard())
    expect(mockUseQuery).toHaveBeenLastCalledWith(expect.anything(), 'skip')
  })
})
