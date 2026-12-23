import { Component, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Redirect,
  useIsFocused,
  useRouter,
  useSegments,
  type ErrorBoundaryProps,
} from 'expo-router'
import { YStack } from 'tamagui'
import { useAndroidBack } from '../hooks/useAndroidBack'
import { useSportScheme } from '../hooks/useSportScheme'
import { normalizeRouteSegments } from '../lib/analyticsRoutes'
import {
  ATHLETE_TAB_ROUTES,
  SCREENS_WITH_OWN_TAB_BAR,
  ROUTES_WITH_LAYOUT_TAB_BAR,
  tabForRoute,
} from '../lib/athleteTabs'
import { ATHLETE_HOME } from '../lib/firstRunRoutes'
import { captureBoundaryError } from '../lib/sentry'
import { DEFAULT_SPORT } from '../lib/sportTokens'
import { BugAction } from './feedback/BugAction'
import { LaunchContext } from './launch/LaunchContext'
import {
  ActionButton,
  Display,
  Supporting,
  SystemThemeProvider,
  TabBar,
  TextAction,
  useSystemRoles,
} from './system'

const NAMES: Record<string, string> = {
  index: 'Today',
  program: 'Program',
  history: 'History',
  profile: 'Profile',
  settings: 'App settings',
  'training-science': 'Training Science',
  workout: 'This workout',
}

const SAVED = 'Nothing you’ve saved is lost. Try again, or come back in a minute.'
/** A set logged moments ago may still be on its way, so this speaks only for the saved ones. */
const SAVED_WORKOUT = 'Your saved sets are safe. Try again, or go to Today and resume from there.'

/** Coming back to a screen that failed is trying it again. */
function useRetryOnReturn(retry: ErrorBoundaryProps['retry']) {
  const focused = useIsFocused()
  const wasHidden = useRef(false)
  useEffect(() => {
    if (!focused) wasHidden.current = true
    else if (wasHidden.current) void retry()
  }, [focused, retry])
}

/** Android's Back does what the screen's way out does. The screen's own went with it. */
function BackLeaves({ onLeave }: { onLeave: () => void }) {
  useAndroidBack(onLeave)
  return null
}

function ScreenErrorBody({ retry }: Pick<ErrorBoundaryProps, 'retry'>) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const roles = useSystemRoles()
  // A screen that fails while it is hidden reads the visible one's route. It
  // tries again on its own once it is shown, below.
  const segments: readonly string[] = useSegments()
  const route = segments[1] ?? 'index'
  const tab = tabForRoute(route)
  const ownTabBar = SCREENS_WITH_OWN_TAB_BAR.includes(route)
  const hasTabBar = ownTabBar || ROUTES_WITH_LAYOUT_TAB_BAR.includes(route)

  const leave = () => router.navigate(ATHLETE_TAB_ROUTES[tab] as never)

  useRetryOnReturn(retry)

  // Today hands the launch art over once it has loaded, which it now can't
  const finishLaunch = useContext(LaunchContext)
  useLayoutEffect(() => finishLaunch?.(), [finishLaunch])

  return (
    <YStack flex={1} bg={roles.instrumentBackground} testID="screen-error">
      <YStack
        flex={1}
        justify="center"
        gap="$5"
        px="$4"
        pt={insets.top + 16}
        pb={hasTabBar ? '$4' : insets.bottom + 16}
      >
        <YStack gap="$2" role="alert">
          <Display>{`${NAMES[route] ?? 'This screen'} didn’t load`}</Display>
          <Supporting>{segments[2] === 'execute' ? SAVED_WORKOUT : SAVED}</Supporting>
        </YStack>
        <YStack gap="$1">
          <ActionButton
            label="Try again"
            onPress={() => void retry()}
            testID="screen-error-retry"
          />
          {hasTabBar ? null : (
            <>
              <TextAction
                label={`Go to ${NAMES[tab === 'today' ? 'index' : tab]}`}
                onPress={leave}
                testID="screen-error-leave"
              />
              <BackLeaves onLeave={leave} />
            </>
          )}
          {/* Its 44-point target is wider than the bug: pull the bug itself to the text's edge */}
          <YStack self="flex-start" ml={-13}>
            <BugAction control="error" testID="screen-error-report-bug" />
          </YStack>
        </YStack>
      </YStack>
      {ownTabBar ? (
        <TabBar
          activeTab={tab}
          onSelect={(next) => router.navigate(ATHLETE_TAB_ROUTES[next] as never)}
          sport={DEFAULT_SPORT}
          scheme={roles.scheme}
        />
      ) : null}
    </YStack>
  )
}

/**
 * What an athlete screen shows in its place when it throws, such as when one
 * of its queries fails. The layout gives it to every screen under it
 * (`screenErrorBoundary` in app/(athlete)/_layout.tsx), so the other tabs keep
 * working. It asks for no data of its own: that could be what failed. Convex
 * runs a failed query again once every screen that asked for it has let go,
 * which each does by showing this.
 */
export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const scheme = useSportScheme()
  const route = normalizeRouteSegments(useSegments())
  useEffect(() => {
    captureBoundaryError(error, { boundary: 'screen', route })
    // Where it was caught, not wherever the athlete goes next
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])
  return (
    <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
      <ScreenErrorBody retry={retry} />
    </SystemThemeProvider>
  )
}

/**
 * For the route the app opens on (app/index.tsx), which asks for the program
 * to pick between the tabs and the First Run. Only an athlete past the intake
 * is asked about, so when that fails it opens the tabs: Today says what
 * happened, with the other tabs in reach. The route also stays mounted under
 * the tabs after a direct link; showing nothing there lets go of the failed
 * query, so a screen's "Try again" can run it. Any other error is for the
 * whole-app error screen.
 */
export function EntryErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useRetryOnReturn(retry)
  const aboutProgram = error.message.includes('getCurrentProgramState')
  useEffect(() => {
    if (aboutProgram) captureBoundaryError(error, { boundary: 'entry' })
  }, [error, aboutProgram])
  if (!aboutProgram) throw error
  return <Redirect href={ATHLETE_HOME} />
}

/**
 * For what sits around the screens and the athlete can do without: it swaps in
 * `fallback` with no message, since the screens say what went wrong.
 */
export class QuietErrorBoundary extends Component<
  { name: string; fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, { componentStack }: React.ErrorInfo) {
    captureBoundaryError(error, { boundary: this.props.name, componentStack })
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
