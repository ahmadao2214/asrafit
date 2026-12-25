import { Redirect, Stack, useLocalSearchParams } from 'expo-router'
import { HistoryEmptyScreen } from '../../components/screens/record/HistoryEmptyScreen'
import { useSportScheme } from '../../hooks/useSportScheme'

/**
 * Development only: History before the first workout, for any sport.
 * `?sport=soccer&scheme=whiteboard`. It sits outside the route groups, so no
 * auth guard applies; release builds send it to the root.
 */
export default function HistoryToysDevRoute() {
  if (!__DEV__) return <Redirect href="/" />
  return <HistoryToysDevScreen />
}

function HistoryToysDevScreen() {
  const { sport = 'general-fitness', scheme } = useLocalSearchParams<{
    sport?: string
    scheme?: string
  }>()
  const deviceScheme = useSportScheme()
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <HistoryEmptyScreen
        sport={sport}
        scheme={scheme === 'whiteboard' || scheme === 'chalkboard' ? scheme : deviceScheme}
      />
    </>
  )
}
