import type { ComponentProps } from 'react'
import type { Tabs } from 'expo-router'
import { YStack } from 'tamagui'
import { useSportScheme } from '../hooks/useSportScheme'
import {
  ATHLETE_TAB_ROUTE_NAMES,
  ROUTES_WITH_LAYOUT_TAB_BAR,
  tabForRoute,
} from '../lib/athleteTabs'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../lib/sportTokens'
import { TabBar, systemRoles } from './system'

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]
export type AthleteTabBarProps = Pick<BottomTabBarProps, 'state' | 'navigateToTab'>

/** The tab bar the athlete layout draws under the routes that have none of their own. */
export function LayoutTabBar({
  state,
  navigateToTab,
  sport,
  scheme,
}: AthleteTabBarProps & { sport: Sport | string; scheme: Scheme }) {
  const routeName = state.routes[state.index]?.name ?? 'index'
  if (!ROUTES_WITH_LAYOUT_TAB_BAR.includes(routeName)) return null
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

/** The bar when the program, and so the sport, can't be read. Every sport has the same colours. */
export function FallbackTabBar(props: AthleteTabBarProps) {
  return <LayoutTabBar {...props} sport={DEFAULT_SPORT} scheme={useSportScheme()} />
}
