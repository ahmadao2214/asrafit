import type { ComponentProps } from 'react'
import { Tabs } from 'expo-router'
import { YStack } from 'tamagui'
import { AppTourProvider } from '../../components/tour/AppTourProvider'
import { AthleteOnlyRoute } from '../../components/AuthGuard'
import { TabBar, systemRoles } from '../../components/system'
import { useAthleteTheme } from '../../hooks/useAthleteTheme'
import {
  ATHLETE_TAB_ROUTE_NAMES,
  ROUTES_WITH_LAYOUT_TAB_BAR,
  tabForRoute,
} from '../../lib/athleteTabs'

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

/**
 * The system tab bar for tab routes that don't draw their own (`history`,
 * `profile`). Today and Program draw it inside the screen on their own ground
 * (DESIGN.md: the tab bar has no fill and sits on the screen's ground), and
 * non-tab routes (`workout`, `training-science`, `settings`) never show a tab bar.
 * The active tab wears the athlete's sport, like the screen above it; while
 * that sport is still unknown the bar waits rather than show the default's (#264).
 */
export function AthleteTabBar({
  state,
  navigateToTab,
}: Pick<BottomTabBarProps, 'state' | 'navigateToTab'>) {
  const { sport, scheme, sportPending } = useAthleteTheme()
  const routeName = state.routes[state.index]?.name ?? 'index'
  if (!ROUTES_WITH_LAYOUT_TAB_BAR.includes(routeName) || sportPending) return null
  const roles = systemRoles(sport, scheme)
  return (
    <YStack bg={roles.instrumentBackground} testID="athlete-tab-bar">
      <TabBar
        activeTab={tabForRoute(routeName)}
        onSelect={(tab) => {
          const route = state.routes.find((r) => r.name === ATHLETE_TAB_ROUTE_NAMES[tab])
          if (route) navigateToTab(route.key)
        }}
        sport={sport}
        scheme={scheme}
      />
    </YStack>
  )
}

/**
 * Athlete Tab Layout
 *
 * The main navigation for authenticated athletes who have completed intake.
 *
 * Tabs: Today, Program, History, Profile (the system TabBar,
 * components/system/TabBar). Workout, Training Science, and Settings are routes
 * in the navigator with no tab of their own; Workout detail screens are a Stack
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
      <AppTourProvider>
        <Tabs
          tabBar={(props) => <AthleteTabBar {...props} />}
          screenOptions={{ headerShown: false }}
          backBehavior="none"
        >
          <Tabs.Screen name="index" options={{ title: 'Today' }} />
          <Tabs.Screen name="program" options={{ title: 'Program' }} />
          <Tabs.Screen name="history" options={{ title: 'History' }} />
          <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
          {/* Workout stack is nested - has its own _layout.tsx */}
          <Tabs.Screen name="workout" options={{ title: 'Workout', popToTopOnBlur: true }} />
          {/* Training Science Stack - accessed via Profile, not a tab */}
          <Tabs.Screen name="training-science" options={{ title: 'Training Science' }} />
          {/* App Settings - opened from Profile, not a tab. */}
          <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
        </Tabs>
      </AppTourProvider>
    </AthleteOnlyRoute>
  )
}
