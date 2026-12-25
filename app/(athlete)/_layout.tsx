import { Tabs } from 'expo-router'
import {
  FallbackTabBar,
  LayoutTabBar,
  type AthleteTabBarProps,
} from '../../components/LayoutTabBar'
import { AppTourProvider } from '../../components/tour/AppTourProvider'
import { KeptSetsSender } from '../../components/KeptSetsSender'
import { AthleteOnlyRoute } from '../../components/AuthGuard'
import { QuietErrorBoundary, ScreenErrorBoundary } from '../../components/ScreenErrorBoundary'
import { useAthleteTheme } from '../../hooks/useAthleteTheme'
import { athleteRouteShown } from '../../lib/programReturn'
// Reads the device at launch, so an athlete who hasn't been to App settings still gets the next dot
import '../../lib/whatsNewStorage'

/** A screen that throws is replaced on its own; the other tabs keep working. */
export const unstable_settings = { screenErrorBoundary: ScreenErrorBoundary }

/**
 * The system tab bar for tab routes that don't draw their own (`history`,
 * `profile`). Today and Program draw it inside the screen on their own ground
 * (DESIGN.md: the tab bar has no fill and sits on the screen's ground), and
 * non-tab routes (`workout`, `training-science`, `settings`, `whats-new`) never show a tab bar.
 * It is there while the screen above it loads: every sport paints it the same.
 */
export function AthleteTabBar(props: AthleteTabBarProps) {
  const { sport, scheme } = useAthleteTheme()
  return <LayoutTabBar {...props} sport={sport} scheme={scheme} />
}

/**
 * Athlete Tab Layout
 *
 * The main navigation for authenticated athletes who have completed intake.
 *
 * Tabs: Today, Program, History, Profile (the system TabBar,
 * components/system/TabBar). Workout, Training Science, Settings and What's new are routes
 * in the navigator with no tab of their own; workout screens are a Stack
 * in app/(athlete)/workout/_layout.tsx, following Expo Router's pattern for
 * stacks inside tabs.
 *
 * Tabs keep no back history (`backBehavior="none"`): switching tabs never
 * leaves Today under Program. A screen opened from a tab goes back to it by
 * name (the workout's `from` param), also from Android's Back button
 * (hooks/useAndroidBack), and the workout stack pops to its top
 * when the athlete leaves it, so no finished session's screen stays under
 * the next one.
 */
export default function AthleteLayout() {
  return (
    <AthleteOnlyRoute>
      <QuietErrorBoundary name="kept-sets" fallback={null}>
        <KeptSetsSender />
      </QuietErrorBoundary>
      <AppTourProvider>
        <Tabs
          tabBar={(props) => (
            <QuietErrorBoundary name="tab-bar" fallback={<FallbackTabBar {...props} />}>
              <AthleteTabBar {...props} />
            </QuietErrorBoundary>
          )}
          screenOptions={{ headerShown: false }}
          // Another tab ends a trip out of Program, so its next visit opens on this week
          screenListeners={({ route }) => ({ focus: () => athleteRouteShown(route.name) })}
          backBehavior="none"
        >
          <Tabs.Screen name="index" options={{ title: 'Today' }} />
          <Tabs.Screen name="program" options={{ title: 'Program' }} />
          <Tabs.Screen name="history" options={{ title: 'History' }} />
          <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
          {/* Workout stack is nested - has its own _layout.tsx */}
          <Tabs.Screen name="workout" options={{ title: 'Workout', popToTopOnBlur: true }} />
          {/* Training Science Stack - opened from App settings or Profile, not a tab */}
          <Tabs.Screen name="training-science" options={{ title: 'Training Science' }} />
          {/* App Settings - opened from Profile, not a tab. */}
          <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
          {/* What's new - opened from App settings, not a tab. */}
          <Tabs.Screen name="whats-new" options={{ title: 'What’s new' }} />
        </Tabs>
      </AppTourProvider>
    </AthleteOnlyRoute>
  )
}
