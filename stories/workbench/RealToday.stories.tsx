import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { useMutation, useQuery } from 'convex/react'
import { getFunctionName } from 'convex/server'
import { useIsFocused, useRouter } from 'expo-router'
import { expect, fn, mocked, waitFor, within } from 'storybook/test'
import AthleteDashboard from '../../app/(athlete)/index'
import { SignOutButton } from '../../components/SignOutButton'
import { useAuth } from '../../hooks/useAuth'
import { useSportScheme } from '../../hooks/useSportScheme'
import { figmaDesign } from './frame/design'
import { FIXTURE_TODAY } from './fixtures/todayProgram'
import { DEFAULT_SCHEME, isScheme } from './frame/sports'

// The real Today screen (app/(athlete)/index.tsx) under module mocks, the way
// app/__tests__/today-card.test.tsx renders it. The mocks are declared in
// .storybook/preview.tsx with sb.mock; this story gives them data, and the
// toolbar's scheme picks the sport theme the screen wraps itself in.
const QUERY_DATA: Record<string, unknown> = {
  'userPrograms:getCurrentProgramState': {
    phase: 'GPP',
    week: 2,
    day: 1,
    weeksPerPhase: 4,
    sportName: 'Basketball',
    categoryShortName: 'Power',
  },
  'userPrograms:getProgressSummary': { daysCompleted: 5, weeksOnPlan: 2 },
  'scheduleOverrides:getTodayWorkout': {
    _id: 'template_1',
    name: 'Upper Push/Pull',
    phase: 'GPP',
    week: 2,
    day: 1,
    estimatedDurationMinutes: 35,
    exercises: [{ section: 'main' }, { section: 'main' }, { section: 'main' }],
  },
  'userPrograms:getReassessmentStatus': null,
  'gppWorkoutSessions:getCurrentSession': null,
  'gppWorkoutSessions:getSessionForTemplate': null,
}

/**
 * Pins the screen's clock (useCurrentDate reads `new Date()`) to the fixtures'
 * today, Wed Nov 25, 2026. Time still runs from there, so timers and
 * animations behave. Returns the undo.
 */
function pinClock(to: Date): () => void {
  const RealDate = Date
  const offset = to.getTime() - RealDate.now()
  class PinnedDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(RealDate.now() + offset)
      else super(...(args as [number]))
    }
    static override now() {
      return RealDate.now() + offset
    }
  }
  globalThis.Date = PinnedDate as DateConstructor
  return () => {
    globalThis.Date = RealDate
  }
}

const meta = {
  title: 'Workbench/Today (real screen)',
  component: AthleteDashboard,
  parameters: figmaDesign('45-1812'),
  beforeEach: ({ globals }) => {
    mocked(useQuery).mockImplementation(((
      query: Parameters<typeof getFunctionName>[0],
      args?: unknown
    ) => (args === 'skip' ? undefined : QUERY_DATA[getFunctionName(query)])) as typeof useQuery)
    mocked(useMutation).mockImplementation((() => fn()) as unknown as typeof useMutation)
    mocked(useRouter).mockReturnValue({
      push: fn(),
      replace: fn(),
      back: fn(),
    } as unknown as ReturnType<typeof useRouter>)
    mocked(useIsFocused).mockReturnValue(true)
    mocked(useAuth).mockReturnValue({
      user: { _id: 'user_1', name: 'Test Athlete' },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuth>)
    mocked(useSportScheme).mockReturnValue(
      isScheme(globals.scheme) ? globals.scheme : DEFAULT_SCHEME
    )
    mocked(SignOutButton).mockReturnValue(<></>)
    return pinClock(FIXTURE_TODAY)
  },
} satisfies Meta<typeof AthleteDashboard>

export default meta

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The scoreboard rises in (under 600 ms); let it land before checking what shows.
    await canvas.findByTestId('today-workout-card')
    await new Promise((resolve) => setTimeout(resolve, 900))
    await waitFor(() => expect(canvas.getByTestId('today-workout-card')).toBeVisible(), {
      timeout: 3000,
    })
    await expect(canvas.getByText('Upper Push/Pull')).toBeVisible()
    // The plan week sits on the date row; the card no longer names the week in the phase.
    await expect(canvas.getByText('Wednesday, Nov 25')).toBeVisible()
    await expect(canvas.getByTestId('today-week')).toHaveTextContent(/^Week \d+$/)
    await expect(canvas.queryByText('Week 2 of 4')).toBeNull()
  },
}
