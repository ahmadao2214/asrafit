import { Redirect } from 'expo-router'
import { Spinner, YStack } from 'tamagui'
import { SystemThemeProvider, useSystemRoles } from '../../components/system'
import { TodayLab } from '../../components/screens/training/todayLab'
import { useSportScheme } from '../../hooks/useSportScheme'
import { useTodayLab } from '../../hooks/useTodayLab'
import { DEFAULT_SPORT } from '../../lib/sportTokens'

function Loading() {
  const roles = useSystemRoles()
  return (
    <YStack flex={1} bg={roles.instrumentBackground} items="center" justify="center">
      <Spinner size="large" color={roles.words} />
    </YStack>
  )
}

function Lab() {
  const scheme = useSportScheme()
  const lab = useTodayLab()
  if (lab.status === 'loading') {
    return (
      <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
        <Loading />
      </SystemThemeProvider>
    )
  }
  return (
    <TodayLab
      real={lab.model}
      realSport={lab.sport}
      appScheme={scheme}
      starting={lab.starting}
      actions={lab.actions}
    />
  )
}

/**
 * Today lab (design exploration, dev only): the three Today directions on the
 * athlete's real data, behind a picker. Open it by long-pressing the date on
 * Today in a dev build. A production build redirects to Today, so there is no
 * way in. Write-up: docs/design/today-directions.md.
 */
export default function TodayLabRoute() {
  if (!__DEV__) return <Redirect href="/(athlete)" />
  return <Lab />
}
