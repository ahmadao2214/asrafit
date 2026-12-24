import React from 'react'
import { StyleSheet } from 'react-native'
import { LaunchContext } from '../../components/launch/LaunchContext'
import GoogleSaveCallback from '../(auth)/google-save-callback'
import { act, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { createDraftStore, type DraftStorage } from '../../lib/firstRunDraft'
import { LOADING_MARK_DELAY_MS, resetLoadingMarkHandover } from '../../lib/loadingMark'
import { sportTheme } from '../../lib/sportTokens'

const mockAuth = {
  isLoading: false,
  isAuthenticated: false,
  user: null as null | { intakeCompletedAt?: number },
}
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../hooks/useAuth', () => ({ useAuth: () => mockAuth }))
jest.mock('@clerk/clerk-expo', () => ({
  useUser: () => ({ isLoaded: true, user: mockAuth.isAuthenticated ? { id: 'user_1' } : null }),
}))

let mockProgramState: { hasLinkedIntake?: boolean } | null | undefined
jest.mock('convex/react', () => ({ useQuery: () => mockProgramState }))

const memory = new Map<string, string>()
const storage: DraftStorage = {
  getItem: async (k) => memory.get(k) ?? null,
  setItem: async (k, v) => {
    memory.set(k, v)
  },
  removeItem: async (k) => {
    memory.delete(k)
  },
}
let mockStore = createDraftStore(storage, () => 1000)
jest.mock('../../lib/firstRunStorage', () => ({
  get firstRunDraft() {
    return mockStore
  },
}))

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native')
  return { Redirect: ({ href }: { href: string }) => <Text testID="redirect">{href}</Text> }
})

// eslint-disable-next-line import/first
import IndexPage from '../index'

it('retires the old Google callback without asking Clerk to create or transfer an account', () => {
  render(<GoogleSaveCallback />)
  expect(screen.getByTestId('redirect')).toHaveTextContent(/^\/$/)
})

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

async function renderRoot() {
  render(<IndexPage />, { wrapper })
  await act(async () => {})
}

const HIDDEN = { includeHiddenElements: true }
const launchGround = sportTheme('basketball', 'chalkboard').instrumentBackground.hex
/** Past the loading mark's delay. */
const waitForMark = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, LOADING_MARK_DELAY_MS + 50))
  })

beforeEach(() => {
  resetLoadingMarkHandover()
  memory.clear()
  mockProgramState = {}
  mockStore = createDraftStore(storage, () => 1000)
  Object.assign(mockAuth, { isLoading: false, isAuthenticated: false, user: null })
})

describe('root routing', () => {
  it('opens a fresh install on the First Run promise', async () => {
    await renderRoot()
    expect(screen.getByTestId('redirect').props.children).toBe('/(first-run)')
  })

  it('reopens a draft on the step it reached', async () => {
    await createDraftStore(storage, () => 1000).save({
      answers: { sportId: 's1' },
      lastStep: 'about',
    })
    await renderRoot()
    expect(screen.getByTestId('redirect').props.children).toBe('/(first-run)/about')
  })

  it('sends a signed-in athlete with a program to the tabs, never the First Run', async () => {
    await createDraftStore(storage, () => 1000).save({ lastStep: 'days' })
    Object.assign(mockAuth, { isAuthenticated: true, user: { intakeCompletedAt: 1 } })
    await renderRoot()
    expect(screen.getByTestId('redirect').props.children).toBe('/(athlete)')
  })

  it('waits for a completed account’s program and allows intake repair', async () => {
    Object.assign(mockAuth, { isAuthenticated: true, user: { intakeCompletedAt: 1 } })
    mockProgramState = undefined
    await renderRoot()
    expect(screen.getByTestId('root-loading')).toBeTruthy()
    mockProgramState = { hasLinkedIntake: false }
    screen.rerender(<IndexPage />)
    expect(screen.getByTestId('redirect').props.children).toBe('/(first-run)')
  })

  it('shows the loading mark on the launch ground while auth is loading', async () => {
    Object.assign(mockAuth, { isLoading: true })
    await renderRoot()
    expect(screen.queryByTestId('redirect')).toBeNull()
    expect(screen.getByTestId('root-loading')).toBeTruthy()
    const ground = screen.getByTestId('root-loading')
    expect(StyleSheet.flatten(ground.props.style).backgroundColor).toBe(launchGround)
    await waitForMark()
    expect(screen.getByTestId('loading-mark', HIDDEN)).toBeTruthy()
    expect(screen.getByText('Loading…')).toBeTruthy()
  })

  it('keeps the redirect free of a second loading cue under the drawing', async () => {
    Object.assign(mockAuth, { isLoading: true })
    render(
      <LaunchContext.Provider value={jest.fn()}>
        <IndexPage />
      </LaunchContext.Provider>,
      { wrapper }
    )
    await act(async () => {})
    const ground = screen.getByTestId('root-loading')
    expect(StyleSheet.flatten(ground.props.style).backgroundColor).toBe(launchGround)
    await waitForMark()
    expect(screen.queryByTestId('loading-mark', HIDDEN)).toBeNull()
    expect(screen.queryByText('Loading…', HIDDEN)).toBeNull()
  })
})
