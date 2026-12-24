import React from 'react'
import { AccessibilityInfo, Animated, Modal, StyleSheet, type HostInstance } from 'react-native'
import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { ProgramWeekScheduleScreen } from '../../screens/training/ProgramWeekScheduleScreen'
import { TodayScreen } from '../../screens/training/TodayScreen'
import {
  WEEK_SCHEDULE,
  TODAY,
  TODAY_REST_DAY,
} from '../../screens/training/__tests__/fixtures/todayProgram'
import { UNFINISHED_WEEK, historyData } from '../../screens/record/__tests__/fixtures/history'
import { HistoryEmptyScreen } from '../../screens/record/HistoryEmptyScreen'
import { HistoryScreen } from '../../screens/record/HistoryScreen'
import { ProfileScreen } from '../../screens/record/ProfileScreen'
import { SettingsScreen } from '../../screens/record/SettingsScreen'
import { TextScalePreview } from '../../system'
import { FeedbackOpener } from '../../feedback/opener'
import { OfflineLineSpaceContext } from '../../../hooks/useWindowInsets'
import { AppTourProvider, TOUR_OPEN_DELAY_MS } from '../AppTourProvider'
import { IGNORE_OUTSIDE_TAP_MS } from '../TourOverlay'
import { CATCH_TAPS_MS } from '../TapCatcher'
import { useAppTour } from '../targets'
import * as placement from '../placement'
const { locate } = placement

let mockSegments: string[]
let mockFocused: boolean
let mockUser: { _id: string; intakeCompletedAt?: number; appTour?: string }
let mockSession: unknown
let mockProgram: unknown
const mockClaim = jest.fn()
const mockFinish = jest.fn()
const mockNavigate = jest.fn((path: string) => {
  mockSegments = path.slice(1).split('/')
})
const mockAction = jest.fn()
jest.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser }) }))
jest.mock('../../../convex/_generated/api', () => ({
  api: {
    streak: { setHold: 'setHold', answerAway: 'answerAway' },
    userPrograms: { getCurrentProgramState: 'program' },
    gppWorkoutSessions: { getCurrentSession: 'session' },
    onboarding: { claimAppTour: 'claim', finishAppTour: 'finish' },
  },
}))
jest.mock('convex/react', () => ({
  useQueries: ({ answer }: { answer?: { query: string } }) =>
    answer ? { answer: answer.query === 'program' ? mockProgram : mockSession } : {},
  useMutation: (key: string) => (key === 'claim' ? mockClaim : mockFinish),
}))
jest.mock('expo-router', () => ({
  useSegments: () => mockSegments,
  useIsFocused: () => mockFocused,
  useRouter: () => ({ navigate: mockNavigate }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
const mockMotion = { reduced: true as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockMotion.reduced }))
jest.mock('../../../hooks/useSportScheme', () => ({ useSportScheme: () => 'whiteboard' }))

function Tabs({
  rest,
  empty,
  loading,
  fallback,
}: {
  fallback?: boolean
  rest?: boolean
  empty?: boolean
  loading?: boolean
}) {
  const tour = useAppTour()
  const theme = { sport: 'basketball', scheme: 'whiteboard' } as const
  if (loading) return null
  switch (mockSegments[1]) {
    case 'program':
      return (
        <ProgramWeekScheduleScreen
          {...WEEK_SCHEDULE}
          {...(fallback
            ? { days: WEEK_SCHEDULE.days.map((day) => ({ ...day, kind: 'rest' as const })) }
            : {})}
          onNextWeek={mockAction}
          onOpenWorkout={mockAction}
        />
      )
    case 'history':
      return empty ? (
        <HistoryEmptyScreen {...theme} onStartWorkout={mockAction} />
      ) : (
        <HistoryScreen
          {...theme}
          {...historyData(fallback ? { week: UNFINISHED_WEEK } : {})}
          onOpenSession={mockAction}
        />
      )
    case 'profile':
      return <ProfileScreen {...theme} onOpenSettings={mockAction} />
    case 'settings':
      return (
        <SettingsScreen
          {...theme}
          onReplayTour={tour.replay}
          replayTourDisabled={!tour.canReplay}
          onSendFeedback={mockAction}
        />
      )
    default:
      return (
        <TodayScreen
          {...(rest ? TODAY_REST_DAY : TODAY)}
          {...(fallback ? { upcoming: [], upNext: undefined } : {})}
          onOpenUpNext={mockAction}
          onStartWorkout={mockAction}
          onOpenWorkout={mockAction}
        />
      )
  }
}

function app(props: React.ComponentProps<typeof Tabs> = {}) {
  return (
    <TamaguiProvider config={config}>
      <TextScalePreview scale={2}>
        <AppTourProvider>
          <Tabs {...props} />
        </AppTourProvider>
      </TextScalePreview>
    </TamaguiProvider>
  )
}

const rect = (top: number, height: number) => ({
  top,
  bottom: top + height,
  height,
  left: 16,
  right: 300,
  width: 284,
})
let box = rect(130, 64)
const node = { getBoundingClientRect: () => box, isConnected: true }

function tap(id: string) {
  fireEvent.press(screen.getByTestId(id))
}
function next(from: string) {
  expect(screen.getByTestId('tour-hint-' + from)).toBeTruthy()
  expect(screen.getByTestId('tour-skip')).toBeTruthy()
  tap('tour-next')
}
function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}
/** A whole tap, down and up, on whatever takes touches at that element. */
async function touch(id: string) {
  await userEvent
    .setup({ advanceTimers: advance })
    .press(screen.getByTestId(id, { includeHiddenElements: true }))
}
/** The plan has been on screen long enough, and the claim has settled. */
async function opens() {
  await act(async () => {})
  advance(TOUR_OPEN_DELAY_MS)
  await act(async () => {})
}

describe('app tour', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    // The RN Jest preset supplies class-based View refs without Fabric geometry.
    jest.spyOn(placement, 'locate').mockImplementation((host, screen, reveal) => {
      Object.assign(host, node)
      return locate(host, screen, reveal)
    })
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {})
    jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {})
    mockUser = { _id: 'athlete', intakeCompletedAt: 1, appTour: 'pending' }
    mockSession = null
    mockProgram = { hasLinkedIntake: true }
    mockFocused = true
    mockSegments = ['(athlete)', 'program']
    box = rect(130, 64)
    mockClaim.mockResolvedValue(true)
    mockFinish.mockResolvedValue(null)
  })
  afterEach(() => {
    jest.restoreAllMocks()
    mockMotion.reduced = true
    jest.useRealTimers()
  })

  it.each([null, true, false])(
    'settles the outline only once when motion preference is %s',
    async (reduced) => {
      mockMotion.reduced = reduced
      const timing = jest.spyOn(Animated, 'timing')
      render(app())
      await opens()
      expect(screen.getByTestId('tour-outline', { includeHiddenElements: true })).toBeTruthy()
      expect(screen.queryByText('Your training week')).toBeNull()
      box = rect(140, 64)
      advance(400)
      box = rect(0, 64)
      advance(400)
      expect(screen.queryByTestId('tour-hint-week')).toBeNull()
      box = rect(140, 64)
      advance(400)
      expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
      expect(timing.mock.calls.filter(([, config]) => config.duration === 280)).toHaveLength(
        reduced === false ? 1 : 0
      )
    }
  )

  it('keeps Skip under the status bar while the offline line has taken its room', async () => {
    const insets = { top: 59, bottom: 34, left: 0, right: 0 }
    render(
      <OfflineLineSpaceContext.Provider value={{ height: 90, insets }}>
        {app()}
      </OfflineLineSpaceContext.Provider>
    )
    await opens()
    box = rect(0, 64)
    next('week')
    const above: unknown[] = []
    for (let node = screen.getByTestId('tour-skip').parent; node; node = node.parent) {
      above.push((StyleSheet.flatten(node.props.style) as { top?: number } | undefined)?.top)
    }
    expect(above).toContain(67)
  })

  it('lets the athlete skip while the next tab has no measured target', async () => {
    render(app())
    await opens()
    box = rect(0, 64)
    next('week')
    expect(screen.queryByTestId('tour-hint-workout')).toBeNull()
    expect(screen.getByRole('button', { name: 'Skip' })).toBeTruthy()
    tap('tour-skip')
    advance(3500)
    expect(mockFinish).toHaveBeenCalledWith({ outcome: 'skipped' })
    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('tour-skip')).toBeNull()
  })

  it.each([
    ['the shade', 'tour-outside'],
    ['the highlighted workout', 'tour-highlight-week'],
  ])('closes the whole tour like Skip with a tap on %s', async (_, id) => {
    render(app())
    await opens()
    advance(IGNORE_OUTSIDE_TAP_MS)
    await touch(id)
    expect(screen.queryByTestId('tour-hint-week')).toBeNull()
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    expect(mockFinish.mock.calls).toEqual([[{ outcome: 'skipped' }]])
    // Still on Program, with no workout opened by the same tap
    expect(mockAction).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
    advance(600)
    expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledWith(
      expect.objectContaining(node),
      'focus'
    )
  })

  const catcher = () => screen.queryByTestId('tour-tap-catcher', { includeHiddenElements: true })

  it('catches the second tap of a double tap outside, then gets out of the way', async () => {
    render(app())
    await opens()
    advance(IGNORE_OUTSIDE_TAP_MS)
    expect(catcher()).toBeNull()
    await touch('tour-highlight-week')
    expect(catcher()?.props).toMatchObject({
      accessible: false,
      style: StyleSheet.absoluteFill,
    })
    expect(catcher()?.props.focusable).toBeUndefined()
    // Nothing for a screen reader to find
    expect(screen.queryByTestId('tour-tap-catcher')).toBeNull()
    advance(80)
    await touch('tour-tap-catcher')
    expect(mockAction).not.toHaveBeenCalled()
    expect(mockFinish).toHaveBeenCalledTimes(1)
    advance(CATCH_TAPS_MS)
    expect(catcher()).toBeNull()
  })

  it('leaves on time, but never under a finger', async () => {
    render(app())
    await opens()
    advance(IGNORE_OUTSIDE_TAP_MS)
    await touch('tour-outside')
    advance(CATCH_TAPS_MS - 1)
    expect(catcher()).toBeTruthy()
    fireEvent(catcher()!, 'responderGrant')
    advance(1000)
    expect(catcher()).toBeTruthy()
    fireEvent(catcher()!, 'responderRelease')
    advance(49)
    expect(catcher()).toBeTruthy()
    advance(1)
    expect(catcher()).toBeNull()
  })

  it('catches nothing after Skip or the last stop, and goes with its athlete', async () => {
    mockSegments = ['(athlete)', 'settings']
    mockUser.appTour = 'done'
    const replay = () => {
      mockSegments = ['(athlete)', 'settings']
      screen.rerender(app())
      tap('settings-replay-tour')
      screen.rerender(app())
    }
    render(app())
    replay()
    tap('tour-skip')
    expect(catcher()).toBeNull()
    replay()
    next('week')
    next('workout')
    next('history')
    tap('tour-done')
    expect(catcher()).toBeNull()
    replay()
    advance(IGNORE_OUTSIDE_TAP_MS)
    await touch('tour-outside')
    expect(catcher()).toBeTruthy()
    mockUser = { _id: 'another', intakeCompletedAt: 1 }
    screen.rerender(app())
    expect(catcher()).toBeNull()
  })

  it('stays open for a tap on the card, its text or its padding', async () => {
    render(app())
    await opens()
    advance(IGNORE_OUTSIDE_TAP_MS)
    await touch('tour-hint-week')
    await touch('tour-card')
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    expect(mockFinish).not.toHaveBeenCalled()
  })

  it('ignores a tap outside that began just after a card appeared', async () => {
    render(app())
    await opens()
    // Down too early and up in time is still too early
    advance(IGNORE_OUTSIDE_TAP_MS - 10)
    await touch('tour-outside')
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    // The second tap of a double tap on Next
    next('week')
    await touch('tour-outside')
    expect(screen.getByTestId('tour-hint-workout')).toBeTruthy()
    expect(mockFinish).not.toHaveBeenCalled()
    advance(IGNORE_OUTSIDE_TAP_MS)
    await touch('tour-outside')
    expect(screen.queryByTestId('tour-hint-workout')).toBeNull()
    expect(mockFinish).toHaveBeenCalledWith({ outcome: 'skipped' })
    // It closes where the athlete is
    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(mockAction).not.toHaveBeenCalled()
  })

  it('has nothing to tap outside while the next tab is loading', async () => {
    render(app())
    await opens()
    advance(IGNORE_OUTSIDE_TAP_MS)
    box = rect(0, 64)
    next('week')
    advance(IGNORE_OUTSIDE_TAP_MS)
    expect(screen.queryByTestId('tour-outside', { includeHiddenElements: true })).toBeNull()
    // Late to load: the wait starts when its card appears
    box = rect(130, 64)
    advance(400)
    expect(screen.getByTestId('tour-hint-workout')).toBeTruthy()
    expect(mockFinish).not.toHaveBeenCalled()
  })

  it('saves nothing when a tap outside closes a replay', async () => {
    mockUser.appTour = 'done'
    mockSegments = ['(athlete)', 'settings']
    render(app())
    tap('settings-replay-tour')
    screen.rerender(app())
    advance(IGNORE_OUTSIDE_TAP_MS)
    await touch('tour-outside')
    expect(screen.queryByTestId('tour-hint-week')).toBeNull()
    expect(mockClaim).not.toHaveBeenCalled()
    expect(mockFinish).not.toHaveBeenCalled()
  })

  it('keeps the tap layer from screen readers and the keyboard, under a card that covers it', async () => {
    render(app())
    await opens()
    expect(screen.queryByTestId('tour-outside')).toBeNull()
    const layer = screen.getByTestId('tour-outside', { includeHiddenElements: true })
    expect(layer.props).toMatchObject({ accessible: false, focusable: false })
    // Both sit over the layer, and would swallow taps meant for it
    const outline = screen.getByTestId('tour-outline', { includeHiddenElements: true })
    expect(outline.props.pointerEvents).toBe('none')
    expect(screen.getByTestId('tour-card-row').props.pointerEvents).toBe('box-none')
  })

  it('waits for intake, focus, the saved week, a real row and a resolved idle session', async () => {
    mockUser.intakeCompletedAt = undefined
    render(app())
    mockUser.intakeCompletedAt = 1
    mockFocused = false
    screen.rerender(app())
    mockFocused = true
    mockSession = undefined
    screen.rerender(app())
    mockSession = null
    mockProgram = { hasLinkedIntake: false }
    screen.rerender(app())
    mockProgram = { hasLinkedIntake: true }
    screen.rerender(app({ loading: true }))
    expect(mockClaim).not.toHaveBeenCalled()
    screen.rerender(app())
    // The plan is on its own first, and nothing scrolls under the athlete.
    advance(TOUR_OPEN_DELAY_MS - 1)
    expect(mockClaim).not.toHaveBeenCalled()
    expect(screen.queryByTestId('tour-hint-week')).toBeNull()
    expect(placement.locate).not.toHaveBeenCalled()
    await opens()
    expect(mockClaim).toHaveBeenCalledTimes(1)
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    advance(40)
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      expect.stringContaining('1 of 4. Your training week')
    )
    expect(screen.queryByTestId('tour-back')).toBeNull()
    tap('tour-skip')
    expect(screen.queryByTestId('tour-hint-week')).toBeNull()
    expect(mockFinish).toHaveBeenCalledWith({ outcome: 'skipped' })
    // Not until the overlay has faded out
    advance(490)
    expect(AccessibilityInfo.sendAccessibilityEvent).not.toHaveBeenCalled()
    advance(20)
    expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledWith(
      expect.objectContaining(node),
      'focus'
    )
    expect(mockClaim).toHaveBeenCalledTimes(1)
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it.each([undefined, 'offered', 'skipped', 'done'])(
    'never auto-opens for %s, and allows replay from App settings',
    (appTour) => {
      mockUser.appTour = appTour
      render(app())
      expect(mockClaim).not.toHaveBeenCalled()
      mockSegments = ['(athlete)', 'settings']
      screen.rerender(app())
      tap('settings-replay-tour')
      expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
      tap('tour-skip')
      expect(mockClaim).not.toHaveBeenCalled()
      expect(mockFinish).not.toHaveBeenCalled()
    }
  )

  it.each([{ status: 'in_progress' }, { status: 'in_progress', pausedAt: 12 }])(
    'leaves Resume clear for %j',
    (session) => {
      mockSession = session
      render(app())
      expect(mockClaim).not.toHaveBeenCalled()
      mockSegments = ['(athlete)', 'settings']
      screen.rerender(app())
      expect(screen.getByTestId('settings-replay-tour').props.accessibilityState.disabled).toBe(
        true
      )
      tap('settings-replay-tour')
      expect(mockNavigate).not.toHaveBeenCalled()
      expect(screen.queryByTestId('tour-skip')).toBeNull()
    }
  )

  it('does not move a pending returning athlete off Today and waits until Program is clear', async () => {
    mockSegments = ['(athlete)']
    render(app())
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(mockClaim).not.toHaveBeenCalled()
    mockSegments = ['(athlete)', 'program']
    mockSession = { status: 'in_progress', pausedAt: 5 }
    screen.rerender(app())
    expect(mockClaim).not.toHaveBeenCalled()
    mockSession = null
    screen.rerender(app())
    await opens()
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    expect(mockClaim).toHaveBeenCalledTimes(1)
  })

  it('waits behind a report and keeps the tour free of report controls', async () => {
    const open = jest.fn()
    const view = (reporting: boolean) => (
      <FeedbackOpener.Provider value={{ current: 'program', isOpen: reporting, open }}>
        {app()}
      </FeedbackOpener.Provider>
    )
    let complete!: (won: boolean) => void
    mockClaim.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        complete = resolve
      })
    )
    render(view(true))
    await opens()
    expect(mockClaim).not.toHaveBeenCalled()
    screen.rerender(view(false))
    await opens()
    expect(mockClaim).toHaveBeenCalledTimes(1)
    screen.rerender(view(true))
    await act(async () => {
      complete(true)
    })
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    screen.rerender(view(false))
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    expect(screen.queryByTestId('tour-report-bug')).toBeNull()
    expect(open).not.toHaveBeenCalled()
  })

  it('isolates an outstanding claim from a different athlete on the same device', async () => {
    let complete!: (won: boolean) => void
    mockClaim.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        complete = resolve
      })
    )
    render(app())
    await opens()
    expect(mockClaim).toHaveBeenCalledTimes(1)
    mockUser = { _id: 'another', intakeCompletedAt: 1 }
    screen.rerender(app())
    await act(async () => {
      complete(true)
    })
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    expect(mockFinish).not.toHaveBeenCalled()
  })

  it('spends nothing on a glance: leaving before the tour opens keeps it for the next visit', async () => {
    render(app())
    advance(TOUR_OPEN_DELAY_MS - 1)
    mockSegments = ['(athlete)']
    screen.rerender(app())
    advance(5000)
    expect(mockClaim).not.toHaveBeenCalled()
    mockSegments = ['(athlete)', 'program']
    screen.rerender(app())
    await opens()
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
  })

  it('opens on the way back to Program when the athlete left as the claim was won', async () => {
    let complete!: (won: boolean) => void
    mockClaim.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        complete = resolve
      })
    )
    render(app())
    await opens()
    mockSegments = ['(athlete)']
    screen.rerender(app())
    mockUser.appTour = 'offered'
    await act(async () => {
      complete(true)
    })
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    mockSegments = ['(athlete)', 'program']
    screen.rerender(app())
    await act(async () => {})
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    expect(mockClaim).toHaveBeenCalledTimes(1)
  })

  it('keeps a won claim for the next visit when the plan fails to load meanwhile', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    let complete!: (won: boolean) => void
    mockClaim.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        complete = resolve
      })
    )
    render(app())
    await opens()
    mockProgram = new Error('failed')
    screen.rerender(app())
    mockUser.appTour = 'offered'
    await act(async () => {
      complete(true)
    })
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    mockSegments = ['(athlete)']
    mockProgram = { hasLinkedIntake: true }
    screen.rerender(app())
    mockSegments = ['(athlete)', 'program']
    screen.rerender(app())
    await opens()
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    expect(mockClaim).toHaveBeenCalledTimes(1)
  })

  it('closes when the plan fails to load, and does not come back by itself', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    render(app())
    await opens()
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    mockUser.appTour = 'offered'
    mockProgram = new Error('failed')
    screen.rerender(app())
    await act(async () => {})
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    mockSegments = ['(athlete)']
    mockProgram = { hasLinkedIntake: true }
    screen.rerender(app())
    mockSegments = ['(athlete)', 'program']
    screen.rerender(app())
    await opens()
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    expect(mockClaim).toHaveBeenCalledTimes(1)
  })

  it('stays closed when another device won the claim', async () => {
    mockClaim.mockResolvedValue(false)
    render(app())
    await opens()
    advance(5000)
    expect(mockClaim).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('tour-skip')).toBeNull()
  })

  it('tries again on the next visit to Program when the claim failed', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    mockClaim.mockRejectedValueOnce(new Error('offline'))
    render(app())
    await opens()
    advance(5000)
    expect(mockClaim).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    mockSegments = ['(athlete)']
    screen.rerender(app())
    mockSegments = ['(athlete)', 'program']
    screen.rerender(app())
    await opens()
    expect(mockClaim).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
  })

  it('can be replayed after it opened by itself, but not while its claim is out', async () => {
    let complete!: (won: boolean) => void
    mockClaim.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        complete = resolve
      })
    )
    render(app())
    await opens()
    mockSegments = ['(athlete)', 'settings']
    screen.rerender(app())
    tap('settings-replay-tour')
    expect(mockNavigate).not.toHaveBeenCalled()
    mockUser.appTour = 'offered'
    await act(async () => {
      complete(true)
    })
    // Won while on Profile, then replayed there: one tour, and its outcome is saved
    tap('settings-replay-tour')
    screen.rerender(app())
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    tap('tour-skip')
    expect(mockFinish).toHaveBeenCalledTimes(1)
    await opens()
    advance(5000)
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    expect(mockClaim).toHaveBeenCalledTimes(1)
    mockSegments = ['(athlete)', 'settings']
    screen.rerender(app())
    tap('settings-replay-tour')
    screen.rerender(app())
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
  })

  it('never opens again by itself after a replay, even when that claim failed', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    mockClaim.mockRejectedValue(new Error('server'))
    mockSegments = ['(athlete)', 'settings']
    render(app())
    tap('settings-replay-tour')
    screen.rerender(app())
    await act(async () => {})
    tap('tour-skip')
    await opens()
    mockSegments = ['(athlete)']
    screen.rerender(app())
    mockSegments = ['(athlete)', 'program']
    screen.rerender(app())
    await opens()
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    expect(mockClaim).toHaveBeenCalledTimes(1)
  })

  it.each([
    [false, 'fade'],
    [true, 'none'],
    [null, 'none'],
  ])('with Reduce Motion %s the overlay opens with %s', async (reduced, animation) => {
    mockMotion.reduced = reduced
    render(app())
    await opens()
    expect(screen.UNSAFE_getByType(Modal).props.animationType).toBe(animation)
  })

  it('counts a replay from App settings as the automatic tour when it has not opened yet', async () => {
    mockSegments = ['(athlete)', 'settings']
    render(app())
    tap('settings-replay-tour')
    expect(mockClaim).toHaveBeenCalledTimes(1)
    mockUser.appTour = 'offered'
    screen.rerender(app())
    tap('tour-skip')
    expect(mockFinish).toHaveBeenCalledWith({ outcome: 'skipped' })
    await opens()
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    expect(mockClaim).toHaveBeenCalledTimes(1)
  })

  it('keeps the winning claim across the live user update, then gets out of the way of a new session', async () => {
    let complete!: (won: boolean) => void
    mockClaim.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        complete = resolve
      })
    )
    render(app())
    await opens()
    mockUser.appTour = 'offered'
    screen.rerender(app())
    await act(async () => {
      complete(true)
    })
    expect(screen.getByTestId('tour-skip')).toBeTruthy()
    mockSession = { status: 'in_progress', pausedAt: 1 }
    screen.rerender(app())
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    expect(mockFinish).not.toHaveBeenCalled()
  })

  it('defers feedback on the return from replay until the athlete leaves Today', () => {
    const observe = jest.fn()
    function Probe() {
      const tour = useAppTour()
      observe(tour.quietToday)
      return null
    }
    const tree = () => (
      <TamaguiProvider config={config}>
        <AppTourProvider>
          <Probe />
          <Tabs />
        </AppTourProvider>
      </TamaguiProvider>
    )
    mockSegments = ['(athlete)', 'settings']
    render(tree())
    tap('settings-replay-tour')
    next('week')
    next('workout')
    next('history')
    tap('tour-done')
    expect(screen.getByTestId('today-primary')).toBeTruthy()
    expect(observe).toHaveBeenLastCalledWith(true)
    mockSegments = ['(athlete)', 'history']
    screen.rerender(tree())
    mockSegments = ['(athlete)']
    screen.rerender(tree())
    expect(observe).toHaveBeenLastCalledWith(false)
  })

  it('walks only the tabs and ends on the App settings row', async () => {
    render(app())
    await opens()
    next('week')
    next('workout')
    next('history')
    expect(screen.getAllByTestId('profile-app-settings')).toHaveLength(1)
    expect(screen.getByTestId('tour-hint-settings')).toHaveTextContent(
      'Find Training Science and send feedback here.'
    )
    tap('tour-done')
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    expect(mockFinish).toHaveBeenCalledWith({ outcome: 'done' })
    expect(mockNavigate.mock.calls).toEqual([
      ['/(athlete)'],
      ['/(athlete)/history'],
      ['/(athlete)/profile'],
      ['/(athlete)'],
    ])
    expect(mockAction).not.toHaveBeenCalled()
    expect(screen.getByTestId('today-primary')).toBeTruthy()
  })

  it('keeps all four stops with no upcoming or finished sessions and can stay on Profile', async () => {
    render(app({ rest: true, fallback: true }))
    await opens()
    expect(screen.getByTestId('tour-hint-week')).toHaveTextContent(/Go to next week/)
    next('week')
    expect(screen.getByTestId('tour-hint-workout')).toHaveTextContent(/Check Program/)
    next('workout')
    expect(screen.getByTestId('tour-hint-history')).toHaveTextContent(/unfinished/)
    next('history')
    expect(screen.getByTestId('tour-done')).toBeTruthy()
    tap('tour-skip')
    expect(mockNavigate).toHaveBeenLastCalledWith('/(athlete)/profile')
    expect(screen.getByTestId('profile-app-settings')).toBeTruthy()
    expect(mockAction).not.toHaveBeenCalled()
  })

  it('ends a replay when the athlete goes back to App settings, and lets them start another', () => {
    mockSegments = ['(athlete)', 'settings']
    render(app())
    tap('settings-replay-tour')
    screen.rerender(app())
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
    mockSegments = ['(athlete)', 'settings']
    screen.rerender(app())
    expect(screen.queryByTestId('tour-skip')).toBeNull()
    tap('settings-replay-tour')
    screen.rerender(app())
    expect(screen.getByTestId('tour-hint-week')).toBeTruthy()
  })

  it('shows the next session on a rest day and skips the absent Start in both directions', async () => {
    render(app({ rest: true, empty: true }))
    await opens()
    next('week')
    expect(screen.getByTestId('tour-hint-workout').props.children).toMatch(/next scheduled/)
    next('workout')
    advance(1)
    expect(screen.getByTestId('tour-hint-history').props.children).toMatch(/sets and loads go here/)
    tap('tour-back')
    advance(1)
    expect(screen.getByTestId('tour-hint-workout')).toBeTruthy()
    expect(mockAction).not.toHaveBeenCalled()
  })
})

describe('tour placement', () => {
  const screen = { height: 568, width: 320, insets: { top: 44, bottom: 34, left: 0, right: 0 } }
  it('fits the hint above or below the highlighted row inside the safe area', () => {
    const row = (y: number) => ({ getBoundingClientRect: () => rect(y, 80) }) as HostInstance
    expect(locate(row(60), screen, true)?.position).toEqual({ top: 152, maxHeight: 370 })
    expect(locate(row(440), screen, true)?.position).toEqual({ bottom: 140, maxHeight: 372 })
    expect(locate(row(490), screen, true)).toBeNull()
    expect(locate(row(6), screen, true)).toBeNull()
  })

  it('scrolls within the actual clipped viewport without animation and waits to remeasure', () => {
    const parentElement = {
      getScrollResponder: jest.fn(),
      scrollTo: jest.fn(),
      scrollTop: 40,
      getBoundingClientRect: () => rect(0, 400),
    }
    const row = {
      parentElement,
      getBoundingClientRect: () => rect(378, 60),
    } as unknown as HostInstance
    expect(locate(row, screen, true)).toBeNull()
    expect(parentElement.scrollTo).toHaveBeenCalledWith({ y: 362, animated: false })
  })
})
