import React, { useState } from 'react'
import { Text } from 'react-native'
import { act, fireEvent, screen } from '@testing-library/react-native'
import { router } from 'expo-router'
import { renderRouter } from 'expo-router/testing-library'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { mockAndroidBack } from '../../jest/androidBack'
import * as entry from '../index'
import * as athleteLayout from '../(athlete)/_layout'
import * as workoutLayout from '../(athlete)/workout/_layout'

/** Stands in for Convex: the queries that fail now, and who is asking for them. */
const mockFailing = new Set<string>()
const mockError = (name: string) =>
  new Error(`[CONVEX Q(${name})] [Request ID: req_${name}] Server Error`)
function mockUseQuery(name: string) {
  if (mockFailing.has(name)) throw mockError(name)
}

const mockReport = jest.fn()
jest.mock('../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockReport(...args),
}))
jest.mock('../../components/AuthGuard', () => ({
  AthleteOnlyRoute: ({ children }: { children: React.ReactNode }) => children,
}))
// The real tour, which reads the program and the session on App settings
const mockTourAsks = jest.fn()
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { _id: 'a1', intakeCompletedAt: 1, appTour: 'done' } }),
}))
jest.mock('convex/react', () => ({
  useMutation: () => jest.fn(),
  useQueries: ({ answer }: { answer?: unknown }) => {
    if (!answer) return {}
    mockTourAsks()
    return { answer: mockFailing.has('tour') ? mockError('tour') : null }
  },
}))
jest.mock('../../hooks/useSendKeptSets', () => ({
  useSendKeptSets: () => mockUseQuery('kept-sets'),
}))
jest.mock('../../hooks/useAthleteTheme', () => ({
  useAthleteTheme: () => {
    mockUseQuery('program')
    return { sport: 'basketball', scheme: 'whiteboard', sportPending: false }
  },
}))
// "Try again" mends the drawing first, unless motion is off: FailedScreen's own test
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
jest.mock('../../hooks/useSportScheme', () => ({
  useSportScheme: () => 'whiteboard',
}))

jest.mock('../../hooks/useFirstRunEntryGuard', () => ({
  useFirstRunAccount: () => {
    mockUseQuery('getCurrentProgramState')
    return { isLoading: false, isAuthenticated: true, hasProgram: true }
  },
}))
jest.mock('../../hooks/useFirstRunDraft', () => ({
  useFirstRunDraft: () => ({ draft: { lastStep: 'promise' } }),
}))

const route = (name: string) =>
  function Screen() {
    mockUseQuery(name)
    const [taps, setTaps] = useState(0)
    return <Text onPress={() => setTaps(taps + 1)}>{`${name} content ${taps}`}</Text>
  }

async function open(initialUrl: string) {
  await renderRouter(
    {
      _layout: {
        unstable_settings: { initialRouteName: 'index' },
        default: () => {
          const { Stack } = jest.requireActual('expo-router')
          return (
            <TamaguiProvider config={config}>
              <Stack screenOptions={{ headerShown: false }} />
            </TamaguiProvider>
          )
        },
      },
      index: entry as never,
      '(athlete)/_layout': athleteLayout as never,
      '(athlete)/index': route('today'),
      '(athlete)/program': route('program'),
      '(athlete)/history': route('history'),
      '(athlete)/profile': route('profile'),
      '(athlete)/settings': route('settings'),
      '(athlete)/training-science/index': route('science'),
      '(athlete)/whats-new': route('news'),
      '(athlete)/workout/_layout': workoutLayout as never,
      '(athlete)/workout/[id]': route('workout'),
      '(athlete)/workout/execute/[id]': route('execute'),
    },
    { initialUrl }
  )
}

describe('a screen that throws inside the athlete tabs', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockFailing.clear()
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => jest.restoreAllMocks())

  it('replaces only that tab, reports once, and recovers on Try again', async () => {
    mockFailing.add('history')
    await open('/history')
    expect(screen.getByText('History didn’t load')).toBeTruthy()
    expect(mockReport).toHaveBeenCalledTimes(1)
    expect(mockReport).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('history') }),
      { boundary: 'screen', route: '/(athlete)/history' }
    )

    // Still failing: the same screen, not a crash
    fireEvent.press(screen.getByTestId('screen-error-retry'))
    expect(screen.getByText('History didn’t load')).toBeTruthy()

    mockFailing.clear()
    fireEvent.press(screen.getByTestId('screen-error-retry'))
    expect(screen.getByText('history content 0')).toBeTruthy()
    expect(screen.queryByTestId('screen-error')).toBeNull()
  })

  it('keeps every screen when the sets kept on the phone can’t be sent', async () => {
    mockFailing.add('kept-sets')
    await open('/history')
    expect(screen.getByText('history content 0')).toBeTruthy()
    expect(mockReport).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('kept-sets') }),
      expect.objectContaining({ boundary: 'kept-sets' })
    )
  })

  it('keeps the other tabs reachable, and tries again when the athlete comes back', async () => {
    mockFailing.add('history')
    await open('/history')
    fireEvent.press(screen.getByTestId('tab-profile'))
    expect(screen.getByText('profile content 0')).toBeTruthy()

    mockFailing.clear()
    fireEvent.press(screen.getByTestId('tab-history'))
    expect(screen.getByText('history content 0')).toBeTruthy()
  })

  it.each([
    ['/', 'today', 'Today didn’t load'],
    ['/program', 'program', 'Program didn’t load'],
  ])(
    'draws the tab bar itself on %s, which has none of the layout’s',
    async (url, query, title) => {
      mockFailing.add(query)
      await open(url)
      expect(screen.getByText(title)).toBeTruthy()
      fireEvent.press(screen.getByTestId('tab-history'))
      expect(screen.getByText('history content 0')).toBeTruthy()
    }
  )

  it('leaves the screens alone when only the tour can’t load', async () => {
    await open('/history')
    fireEvent.press(screen.getByText('history content 0'))
    mockFailing.add('tour')
    act(() => router.navigate('/settings'))
    expect(screen.getByText('settings content 0')).toBeTruthy()
    expect(mockTourAsks).toHaveBeenCalled()
    expect(mockReport).toHaveBeenCalledWith(expect.anything(), { boundary: 'app-tour' })
    // What the athlete had open is still there: the tabs were not built again
    act(() => router.navigate('/history'))
    expect(screen.getByText('history content 1')).toBeTruthy()
  })

  describe('on Android', () => {
    let back: ReturnType<typeof mockAndroidBack>
    beforeEach(() => {
      back = mockAndroidBack()
    })
    afterEach(() => back.restore())

    /** As an athlete gets there: a link would leave the entry route underneath to go back to. */
    async function fromToday(url: string, query: string) {
      await open('/')
      expect(await screen.findByText('today content 0')).toBeTruthy()
      mockFailing.add(query)
      act(() => router.navigate(url as never))
    }

    it.each([
      ['/workout/w1', 'workout', 'today content 0'],
      ['/workout/execute/s1', 'execute', 'today content 0'],
      ['/settings', 'settings', 'profile content 0'],
      ['/training-science', 'science', 'profile content 0'],
      ['/training-science?from=settings', 'science', 'settings content 0'],
      ['/whats-new', 'news', 'settings content 0'],
    ])('Back leaves a failed %s instead of closing the app', async (url, query, content) => {
      await fromToday(url, query)
      expect(screen.getByTestId('screen-error-leave')).toBeTruthy()
      expect(back.press()).toBe(true)
      expect(screen.getByText(content)).toBeTruthy()
    })

    it('Back on a failed tab does what it does on any tab', async () => {
      await fromToday('/history', 'history')
      expect(screen.getByTestId('screen-error')).toBeTruthy()
      expect(back.press()).toBe(false)
    })
  })

  it('gives a workout a way back to Today, and says its saved sets stand', async () => {
    mockFailing.add('workout')
    await open('/workout/w1')
    expect(screen.getByText('This workout didn’t load')).toBeTruthy()
    fireEvent.press(screen.getByText('Go to Today'))
    expect(screen.getByText('today content 0')).toBeTruthy()
  })

  it('says on Execute that the saved sets are safe', async () => {
    mockFailing.add('execute')
    await open('/workout/execute/s1')
    expect(screen.getByText(/Your saved sets are safe/)).toBeTruthy()
    expect(screen.getByText('Go to Today')).toBeTruthy()
  })

  it('sends App settings back to Profile', async () => {
    mockFailing.add('settings')
    await open('/settings')
    fireEvent.press(screen.getByText('Go to Profile'))
    expect(screen.getByText('profile content 0')).toBeTruthy()
  })

  it('keeps the tabs when the query behind the tab bar and the tour fails too', async () => {
    mockFailing.add('program').add('tour').add('profile')
    await open('/profile')
    expect(screen.getByText('Profile didn’t load')).toBeTruthy()
    fireEvent.press(screen.getByTestId('tab-history'))
    expect(screen.getByText('history content 0')).toBeTruthy()
    mockFailing.clear()
    fireEvent.press(screen.getByTestId('tab-profile'))
    expect(screen.getByText('profile content 0')).toBeTruthy()
  })

  it.each([
    ['/', 'Today didn’t load', 'today content 0'],
    ['/profile', 'Profile didn’t load', 'profile content 0'],
  ])(
    'opens the tabs from %s when the route the app starts on fails on the program',
    async (url, title, content) => {
      mockFailing.add('getCurrentProgramState').add('today').add('profile')
      await open(url)
      expect(await screen.findByText(title)).toBeTruthy()
      // lib/sentry sends one event for a failed request, however many places report it
      expect(mockReport).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('getCurrentProgramState') }),
        { boundary: 'entry' }
      )
      mockFailing.clear()
      fireEvent.press(screen.getByTestId('screen-error-retry'))
      expect(screen.getByText(content)).toBeTruthy()
    }
  )
})
