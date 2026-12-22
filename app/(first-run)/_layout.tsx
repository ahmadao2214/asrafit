import { Platform } from 'react-native'
import { Redirect, Stack, type Href } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { Theme } from 'tamagui'
import { FirstRunLoading } from '../../components/screens/onboarding/FirstRunLoading'
import { FirstRunStageProvider } from '../../components/screens/onboarding/FirstRunStage'
import { FlowErrorBoundary } from '../../components/FlowErrorBoundary'
import { ReplayExcludedSurface } from '../../components/ReplayExcludedSurface'
import { useAgeFollowsAccount } from '../../hooks/useAgeFollowsAccount'
import { useFirstRunEntryGuard } from '../../hooks/useFirstRunEntryGuard'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useSportScheme } from '../../hooks/useSportScheme'
import { ATHLETE_HOME } from '../../lib/firstRunRoutes'
import { DEFAULT_SPORT, sportTheme } from '../../lib/sportTokens'

/** Between questions: a slide on iOS, a crossfade on web, nothing with Reduce Motion. */
export function pageTurn(
  platform: string,
  reduced: boolean | null
): 'slide_from_right' | 'fade' | 'none' {
  if (reduced !== false) return 'none'
  return platform === 'web' ? 'fade' : 'slide_from_right'
}

/**
 * The First Run: the opening screen, five question screens with no account, the
 * reveal, then "Save your plan". Public. The root index keeps signed-in
 * athletes with a program out. The layout also sends one to the tabs when a
 * First Run screen is entered while they are signed in with a program (web
 * Back/Forward restoring a stale entry), but decides once per entry, because
 * the program is saved from inside the reveal and the athlete then lands on
 * the Program tab.
 *
 * Follows the phone's light/dark theme (`whiteboard` / `chalkboard`) so there
 * is no abrupt theme jump after saving the plan. Each screen paints its own
 * ground; the stack's ground only shows between pages.
 */
export default function FirstRunLayout() {
  const reduced = useReducedMotion()
  const scheme = useSportScheme()
  const isDark = scheme === 'chalkboard'
  const ground = sportTheme(DEFAULT_SPORT, scheme).boardSurface.hex
  const entry = useFirstRunEntryGuard()
  useAgeFollowsAccount()

  if (entry === 'wait') return <FirstRunLoading scheme={scheme} />
  if (entry === 'leave') return <Redirect href={ATHLETE_HOME as Href} />

  // Never in a session replay: the answers are about the athlete
  return (
    <ReplayExcludedSurface>
      <Theme name={isDark ? 'dark' : 'light'}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <FlowErrorBoundary
          flowName="first-run"
          fallbackRoute="/(first-run)"
          errorMessage="Something went wrong building your plan. Your answers are saved, so let's pick up again."
        >
          <FirstRunStageProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                animation: pageTurn(Platform.OS, reduced),
                contentStyle: { backgroundColor: ground },
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="sport" />
              <Stack.Screen name="season" />
              <Stack.Screen name="days" />
              <Stack.Screen name="equipment" />
              <Stack.Screen name="about" />
              <Stack.Screen name="reveal" />
            </Stack>
          </FirstRunStageProvider>
        </FlowErrorBoundary>
      </Theme>
    </ReplayExcludedSurface>
  )
}
